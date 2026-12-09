import { describe, expect, it } from 'vitest';
import { ASSUMED_MEMORY_GB, BrowserCapabilitiesDetector, TAB_MEMORY_LIMIT_GB } from '../../src/utils/BrowserCapabilitiesDetector.js';

function scope(navigator: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
    return { navigator, WebAssembly, SharedArrayBuffer, crossOriginIsolated: true, ...extra };
}
/** The detector's Memory64 probe: a module declaring a 64-bit memory. */
const MEMORY64_MODULE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 4, 1]);
const detect = (s: any, opts = {}) => new BrowserCapabilitiesDetector({ scope: s, ...opts }).getProfile();

const webgl = (renderer: string | null) => ({
    document: {
        createElement: () => ({
            getContext: () => renderer === null ? null : ({
                getExtension: (name: string) => name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 37446 } : { loseContext: () => undefined },
                getParameter: (p: number) => (p === 37446 ? renderer : 'WebKit WebGL'),
                RENDERER: 7937,
            }),
        }),
    },
});

describe('BrowserCapabilitiesDetector (core)', () => {
    it('assumes memory when deviceMemory is hidden and records it', async () => {
        const profile = await detect(scope({ hardwareConcurrency: 8 }));
        expect(profile.memoryGB).toBe(ASSUMED_MEMORY_GB);
        expect(profile.browser!.memoryReported).toBe(false);
        // Memory64 depends on the runtime running the tests (Node 20's V8 has none), so compare with it.
        expect(profile.capabilities).toMatchObject({ hasWebGPU: false, hasWasmSIMD: true, hasWasmThreads: true, hasWasmMemory64: WebAssembly.validate(MEMORY64_MODULE), hasWebNN: false });
        expect(profile.browserTabMemoryLimitGB).toBe(TAB_MEMORY_LIMIT_GB.desktop);
    });

    it('reports Memory64 from what the engine validates, and false when validation throws', async () => {
        const supported = await detect(scope({}, { WebAssembly: { validate: (bytes: Uint8Array) => bytes.length === MEMORY64_MODULE.length } }));
        expect(supported.capabilities.hasWasmMemory64).toBe(true);
        const unsupported = await detect(scope({}, { WebAssembly: { validate: () => false } }));
        expect(unsupported.capabilities.hasWasmMemory64).toBe(false);
        const broken = await detect(scope({}, { WebAssembly: { validate: () => { throw new Error('no'); } } }));
        expect(broken.capabilities.hasWasmMemory64).toBe(false);
    });

    it('needs cross-origin isolation for WASM threads', async () => {
        const profile = await detect(scope({ deviceMemory: 8 }, { crossOriginIsolated: false }));
        expect(profile.capabilities.hasWasmThreads).toBe(false);
        expect(profile.browser!.crossOriginIsolated).toBe(false);
    });

    it.each([
        ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 'safari', 18, 'ios', true],
        ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15', 'safari', 18, 'macos', false],
        ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0', 'firefox', 133, 'windows', false],
        ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'chrome', 131, 'linux', false],
        ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'edge', 131, 'windows', false],
        ['Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36', 'samsung', 26, 'android', true],
        ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0', 'opera', 115, 'chromeos', false],
        ['SomethingElse/1.0', 'other', undefined, 'other', false],
    ])('parses UA %#', async (userAgent, name, version, os, mobile) => {
        const info = await new BrowserCapabilitiesDetector({ scope: scope({ userAgent }) }).detectBrowser();
        expect(info).toMatchObject({ name, os, mobile });
        expect(info.majorVersion).toBe(version);
    });

    it('detects iPadOS posing as macOS', async () => {
        const info = await new BrowserCapabilitiesDetector({ scope: scope({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5 }) }).detectBrowser();
        expect(info).toMatchObject({ os: 'ios', mobile: true });
        const profile = await detect(scope({ userAgent: 'iPad', platform: 'MacIntel', maxTouchPoints: 5 }));
        expect(profile.browserTabMemoryLimitGB).toBe(TAB_MEMORY_LIMIT_GB.ios);
    });

    it('prefers User-Agent Client Hints, including high-entropy values', async () => {
        const info = await new BrowserCapabilitiesDetector({
            scope: scope({
                userAgent: 'ignored Firefox/1',
                userAgentData: {
                    brands: [{ brand: 'Not A Brand', version: '99' }, { brand: 'Microsoft Edge', version: '131' }],
                    mobile: false,
                    platform: 'Windows',
                    getHighEntropyValues: async () => ({ architecture: 'arm', bitness: '64' }),
                },
            }),
        }).detectBrowser();
        expect(info).toMatchObject({ name: 'edge', majorVersion: 131, os: 'windows', mobile: false, architecture: 'arm', bitness: '64' });

        const android = await new BrowserCapabilitiesDetector({
            scope: scope({ userAgentData: { brands: [{ brand: 'Google Chrome', version: '131' }], mobile: true, platform: 'Android' } }),
        }).detectBrowser();
        expect(android).toMatchObject({ name: 'chrome', os: 'android', mobile: true });
        for (const [brand, name] of [['Opera', 'opera'], ['Samsung Internet', 'samsung'], ['Chromium', 'chrome']]) {
            const info = await new BrowserCapabilitiesDetector({ scope: scope({ userAgentData: { brands: [{ brand, version: '1' }], mobile: false, platform: 'Chrome OS' } }) }).detectBrowser();
            expect(info.name).toBe(name);
            expect(info.os).toBe('chromeos');
        }
    });

    it('times out slow browser APIs instead of hanging', async () => {
        const never = () => new Promise(() => undefined);
        const profile = await detect(scope({
            userAgentData: { brands: [], mobile: false, platform: 'Linux', getHighEntropyValues: never },
            gpu: { requestAdapter: never },
            storage: { estimate: never },
            getBattery: never,
        }), { timeoutMs: 10 });
        expect(profile.capabilities.hasWebGPU).toBe(false);
        expect(profile.storage).toBeUndefined();
        expect(profile.power).toBeUndefined();
    });

    it('identifies the GPU from adapter info, falling back to the WebGL renderer', async () => {
        const adapter = (info: object | undefined, extra = {}) => ({
            requestAdapter: async (opts: any) => {
                expect(opts).toEqual({ powerPreference: 'high-performance' });
                return { features: new Set(['shader-f16']), limits: { maxStorageBufferBindingSize: 2 ** 30, maxBufferSize: 2 ** 31 }, info, ...extra };
            },
        });
        const fromInfo = await detect(scope({ deviceMemory: 8, gpu: adapter({ description: 'NVIDIA GeForce RTX 4090', vendor: 'nvidia' }) }));
        expect(fromInfo.gpu).toMatchObject({ description: 'NVIDIA GeForce RTX 4090', vendor: 'nvidia', hasF16: true, isFallbackAdapter: false, integrated: undefined });
        expect(fromInfo.gpuMemoryBandwidthGBs).toBe(1008);
        expect(fromInfo.vramGB).toBe(24);
        expect(fromInfo.capabilities.maxBufferSize).toBe(2 ** 31);

        const fromWebGL = await detect(scope({ deviceMemory: 8, gpu: adapter({ vendor: 'apple', description: '' }) }, webgl('ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)')));
        expect(fromWebGL.gpu).toMatchObject({ renderer: expect.stringContaining('M3 Max'), integrated: true });
        expect(fromWebGL.gpuMemoryBandwidthGBs).toBe(400);

        const legacy = await detect(scope({ deviceMemory: 8, gpu: adapter(undefined, { requestAdapterInfo: async () => ({ device: 'AMD Radeon RX 7600' }) }) }), { probeWebGL: false });
        expect(legacy.gpuMemoryBandwidthGBs).toBe(288);

        const unknown = await detect(scope({ deviceMemory: 8, gpu: adapter({}) }, webgl(null)));
        expect(unknown.gpuMemoryBandwidthGBs).toBe(200);
    });

    it('ignores software adapters, but not a software-only WebGL', async () => {
        const gpu = (info: object) => ({ requestAdapter: async () => ({ features: [], limits: {}, info }) });
        const swift = await detect(scope({ deviceMemory: 8, gpu: gpu({ description: 'SwiftShader Device' }) }));
        expect(swift.capabilities.hasWebGPU).toBe(false);
        expect(swift.gpu!.isFallbackAdapter).toBe(true);
        expect(swift.gpuMemoryBandwidthGBs).toBeUndefined();

        const flagged = await detect(scope({ deviceMemory: 8, gpu: gpu({ isFallbackAdapter: true }) }));
        expect(flagged.capabilities.hasWebGPU).toBe(false);

        const realGpuSoftwareWebGL = await detect(scope({ deviceMemory: 8, gpu: gpu({ description: 'NVIDIA GeForce RTX 3060' }) }, webgl('SwiftShader')));
        expect(realGpuSoftwareWebGL.capabilities.hasWebGPU).toBe(true);
        expect(realGpuSoftwareWebGL.gpu!.hasF16).toBe(false);

        const onlyWebGL = await detect(scope({ deviceMemory: 8, gpu: gpu({}) }, webgl('Google SwiftShader')));
        expect(onlyWebGL.capabilities.hasWebGPU).toBe(false);
    });

    it('handles adapters that are missing or throw', async () => {
        expect((await detect(scope({ gpu: { requestAdapter: async () => null } }))).capabilities.hasWebGPU).toBe(false);
        expect((await detect(scope({ gpu: { requestAdapter: async () => { throw new Error('x'); } } }))).capabilities.hasWebGPU).toBe(false);
        expect((await detect(scope({}, { document: { createElement: () => { throw new Error('no canvas'); } } }))).gpu).toBeUndefined();
    });

    it('reads storage, network, power and WebNN', async () => {
        const profile = await detect(scope({
            deviceMemory: 8,
            ml: {},
            storage: { estimate: async () => ({ quota: 10 * 1024 ** 3, usage: 1024 ** 3 }), persisted: async () => true },
            connection: { effectiveType: '3g', saveData: true, downlink: 1.5 },
            getBattery: async () => ({ charging: false, level: 0.42 }),
        }));
        expect(profile.storage).toEqual({ quotaGB: 10, usageGB: 1, persisted: true });
        expect(profile.storageQuotaGB).toBe(10);
        expect(profile.network).toEqual({ effectiveType: '3g', saveData: true, downlinkMbps: 1.5 });
        expect(profile.power).toEqual({ charging: false, level: 0.42 });
        expect(profile.capabilities.hasWebNN).toBe(true);

        const partial = await detect(scope({ storage: { estimate: async () => ({}) }, connection: {}, getBattery: async () => { throw new Error('denied'); } }));
        expect(partial.storage).toEqual({ quotaGB: undefined, usageGB: undefined, persisted: undefined });
        expect(partial.network).toEqual({ effectiveType: undefined, saveData: false, downlinkMbps: undefined });
        expect(partial.power).toBeUndefined();
        expect((await detect(scope({ storage: { estimate: () => { throw new Error('x'); } } }))).storage).toBeUndefined();
    });

    it('exposes helpers', async () => {
        const detector = new BrowserCapabilitiesDetector({ scope: scope({ deviceMemory: 2, hardwareConcurrency: 4 }) });
        expect(detector.getRecommendedThreadCount()).toBe(3);
        await expect(detector.hasSufficientMemory(4)).resolves.toBe(false);
        await expect(detector.canRunWebGPU()).resolves.toBe(false);
        expect(new BrowserCapabilitiesDetector({ scope: { navigator: {} } }).getRecommendedThreadCount()).toBe(1);
    });

    it('survives a scope without WebAssembly or navigator', async () => {
        const profile = await detect({});
        expect(profile.capabilities).toMatchObject({ hasWasmSIMD: false, hasWasmMemory64: false, hasSharedArrayBuffer: false });
        expect(profile.logicalCores).toBe(2);
    });
});
