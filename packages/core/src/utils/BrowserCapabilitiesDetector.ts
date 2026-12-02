import {
    AbstractCapabilitiesDetector,
    BrowserInfo,
    BrowserName,
    DeviceProfile,
    GpuInfo,
    NetworkInfo,
    OperatingSystem,
    PowerInfo,
    StorageInfo,
} from './AbstractCapabilitiesDetector.js';
import { PerformanceEstimator } from './PerformanceEstimator.js';
import { isSoftwareRenderer, lookupGpu } from './GpuDatabase.js';

const GiB = 1024 ** 3;

/** Memory assumed when `navigator.deviceMemory` is hidden (Safari, Firefox). Conservative on purpose. */
export const ASSUMED_MEMORY_GB = 4;

/** Per-tab memory a page can realistically use before the browser kills it. */
export const TAB_MEMORY_LIMIT_GB: Record<'desktop' | 'android' | 'ios', number> = {
    desktop: 4, // 32-bit WASM address space
    android: 2.5,
    ios: 1.5, // iOS Safari terminates heavy tabs early
};

export interface BrowserDetectorOptions {
    /** The global scope to read from (window, a worker scope, or a stub in tests). Default: globalThis. */
    scope?: any;
    /** Also request WebGL renderer info to identify the GPU precisely. Default true. */
    probeWebGL?: boolean;
    /** Max time to wait for each async browser API. Default 1500ms. */
    timeoutMs?: number;
}

/**
 * Collects every hardware signal a browser exposes, so the router can choose a model that will
 * actually load and run well. Works in windows and workers; every probe fails soft.
 */
export class BrowserCapabilitiesDetector extends AbstractCapabilitiesDetector {
    private readonly scope: any;
    private readonly probeWebGL: boolean;
    private readonly timeoutMs: number;

    constructor(options: BrowserDetectorOptions = {}) {
        super();
        this.scope = options.scope ?? globalThis;
        this.probeWebGL = options.probeWebGL ?? true;
        this.timeoutMs = options.timeoutMs ?? 1500;
    }

    private get nav(): any {
        return this.scope.navigator ?? {};
    }

    async getProfile(): Promise<DeviceProfile> {
        const browser = await this.detectBrowser();
        const reportedMemory = Number(this.nav.deviceMemory);
        const memoryGB = Number.isFinite(reportedMemory) && reportedMemory > 0 ? reportedMemory : ASSUMED_MEMORY_GB;
        browser.memoryReported = Number.isFinite(reportedMemory) && reportedMemory > 0;
        const logicalCores = Number(this.nav.hardwareConcurrency) || 2;

        const hasSharedArrayBuffer = typeof this.scope.SharedArrayBuffer !== 'undefined';
        const hasWasmThreads = hasSharedArrayBuffer && browser.crossOriginIsolated;

        const [webgpu, storage, power] = await Promise.all([
            this.detectWebGPU(),
            this.detectStorage(),
            this.detectPower(),
        ]);
        const renderer = this.probeWebGL ? this.detectWebGLRenderer() : undefined;

        let gpu: GpuInfo | undefined;
        let gpuSpec = undefined as ReturnType<typeof lookupGpu>;
        if (webgpu.adapter) {
            const info = webgpu.info ?? {};
            const description = [info.description, info.device].find((s: unknown) => typeof s === 'string' && s.trim()) as string | undefined;
            gpuSpec = lookupGpu(description) ?? (isSoftwareRenderer(renderer) ? undefined : lookupGpu(renderer));
            // The WebGPU adapter's own info wins; WebGL may be software-rendered (blocklisted GPU,
            // headless browser) even when WebGPU runs on real hardware, so only use it as a fallback.
            const isFallbackAdapter = Boolean(info.isFallbackAdapter ?? webgpu.adapter.isFallbackAdapter) ||
                isSoftwareRenderer(description) || (!description && isSoftwareRenderer(renderer));
            gpu = {
                vendor: info.vendor || undefined,
                architecture: info.architecture || undefined,
                description: description ?? renderer,
                renderer,
                isFallbackAdapter,
                hasF16: webgpu.features.includes('shader-f16'),
                integrated: gpuSpec?.integrated ?? (browser.mobile || browser.os === 'ios' || info.vendor === 'apple' ? true : undefined),
            };
        }

        const usableWebGPU = Boolean(webgpu.adapter) && !gpu?.isFallbackAdapter;
        const tabLimit = browser.os === 'ios' ? TAB_MEMORY_LIMIT_GB.ios : browser.os === 'android' ? TAB_MEMORY_LIMIT_GB.android : TAB_MEMORY_LIMIT_GB.desktop;

        return {
            memoryGB,
            usableMemoryGB: memoryGB * 0.75,
            logicalCores,
            storageQuotaGB: storage?.quotaGB,
            capabilities: {
                hasWebGPU: usableWebGPU,
                hasWasmSIMD: this.checkWasmSIMD(),
                hasSharedArrayBuffer,
                hasWasmThreads,
                hasWasmMemory64: this.checkWasmMemory64(),
                hasWebNN: Boolean(this.nav.ml),
                webgpuFeatures: webgpu.adapter ? webgpu.features : undefined,
                maxStorageBufferBindingSize: webgpu.adapter?.limits?.maxStorageBufferBindingSize,
                maxBufferSize: webgpu.adapter?.limits?.maxBufferSize,
                maxComputeInvocationsPerWorkgroup: webgpu.adapter?.limits?.maxComputeInvocationsPerWorkgroup,
            },
            gpuMemoryBandwidthGBs: usableWebGPU ? gpuSpec?.bandwidthGBs ?? PerformanceEstimator.estimateGpuBandwidth(undefined) : undefined,
            vramGB: gpuSpec?.vramGB,
            ramBandwidthGBs: PerformanceEstimator.estimateRamBandwidth(memoryGB),
            browserTabMemoryLimitGB: tabLimit,
            browser,
            gpu,
            network: this.detectNetwork(),
            storage,
            power,
        };
    }

    async detectBrowser(): Promise<BrowserInfo> {
        const nav = this.nav;
        const ua: string = String(nav.userAgent ?? '');
        const hints = nav.userAgentData;
        let high: any = {};
        if (hints?.getHighEntropyValues) {
            high = await this.withTimeout(hints.getHighEntropyValues(['architecture', 'bitness', 'platformVersion', 'fullVersionList']), {}) ?? {};
        }

        const brands: Array<{ brand: string; version: string }> = hints?.brands ?? [];
        const brand = (pattern: RegExp) => brands.find(b => pattern.test(b.brand));
        let name: BrowserName = 'other';
        let majorVersion: number | undefined;
        const fromBrand = brand(/Edge/) ? ['edge', brand(/Edge/)] : brand(/Opera/) ? ['opera', brand(/Opera/)] : brand(/Samsung/) ? ['samsung', brand(/Samsung/)] : brand(/Google Chrome|Chromium/) ? ['chrome', brand(/Google Chrome|Chromium/)] : undefined;
        if (fromBrand) {
            name = fromBrand[0] as BrowserName;
            majorVersion = Number.parseInt((fromBrand[1] as any).version, 10);
        } else {
            const match =
                ua.match(/Edg(?:e|A|iOS)?\/(\d+)/) ? ['edge', ua.match(/Edg(?:e|A|iOS)?\/(\d+)/)] :
                ua.match(/OPR\/(\d+)/) ? ['opera', ua.match(/OPR\/(\d+)/)] :
                ua.match(/SamsungBrowser\/(\d+)/) ? ['samsung', ua.match(/SamsungBrowser\/(\d+)/)] :
                ua.match(/(?:Firefox|FxiOS)\/(\d+)/) ? ['firefox', ua.match(/(?:Firefox|FxiOS)\/(\d+)/)] :
                ua.match(/(?:Chrome|CriOS)\/(\d+)/) ? ['chrome', ua.match(/(?:Chrome|CriOS)\/(\d+)/)] :
                ua.match(/Version\/(\d+).*Safari/) ? ['safari', ua.match(/Version\/(\d+).*Safari/)] : undefined;
            if (match) {
                name = match[0] as BrowserName;
                majorVersion = Number.parseInt((match[1] as RegExpMatchArray)[1], 10);
            }
        }

        const platform = String(hints?.platform ?? nav.platform ?? '').toLowerCase();
        // iPadOS reports itself as macOS; touch points give it away.
        const iPadAsMac = /mac/.test(platform) && Number(nav.maxTouchPoints) > 1;
        const os: OperatingSystem =
            /iphone|ipad|ipod/i.test(ua) || platform === 'ios' || iPadAsMac ? 'ios' :
            /android/i.test(ua) || platform === 'android' ? 'android' :
            /cros/i.test(ua) || platform === 'chrome os' || platform === 'chromeos' ? 'chromeos' :
            /win/.test(platform) || /windows/i.test(ua) ? 'windows' :
            /mac/.test(platform) || /mac os x/i.test(ua) ? 'macos' :
            /linux/.test(platform) || /linux/i.test(ua) ? 'linux' : 'other';
        const mobile = typeof hints?.mobile === 'boolean' ? hints.mobile || os === 'ios' : /mobi|iphone|ipad|android/i.test(ua) || iPadAsMac;

        return {
            name,
            majorVersion: Number.isFinite(majorVersion) ? majorVersion : undefined,
            os,
            mobile,
            crossOriginIsolated: Boolean(this.scope.crossOriginIsolated),
            memoryReported: true,
            architecture: high.architecture || undefined,
            bitness: high.bitness || undefined,
        };
    }

    private async detectWebGPU(): Promise<{ adapter: any; info: any; features: string[] }> {
        const gpu = this.nav.gpu;
        if (!gpu?.requestAdapter) return { adapter: null, info: null, features: [] };
        try {
            // Prefer the discrete GPU on dual-GPU laptops.
            const adapter = await this.withTimeout(gpu.requestAdapter({ powerPreference: 'high-performance' }), null);
            if (!adapter) return { adapter: null, info: null, features: [] };
            let info = adapter.info;
            if (!info && typeof adapter.requestAdapterInfo === 'function') {
                info = await this.withTimeout(adapter.requestAdapterInfo(), null);
            }
            return { adapter, info: info ?? null, features: Array.from(adapter.features ?? []) as string[] };
        } catch {
            return { adapter: null, info: null, features: [] };
        }
    }

    /** WebGL's unmasked renderer usually names the exact GPU even when WebGPU adapter info is blank. */
    private detectWebGLRenderer(): string | undefined {
        try {
            const canvas = typeof this.scope.OffscreenCanvas === 'function'
                ? new this.scope.OffscreenCanvas(1, 1)
                : this.scope.document?.createElement?.('canvas');
            const gl = canvas?.getContext?.('webgl2') ?? canvas?.getContext?.('webgl');
            if (!gl) return undefined;
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
            gl.getExtension('WEBGL_lose_context')?.loseContext?.();
            return typeof renderer === 'string' && renderer ? renderer : undefined;
        } catch {
            return undefined;
        }
    }

    private async detectStorage(): Promise<StorageInfo | undefined> {
        const storage = this.nav.storage;
        if (!storage?.estimate) return undefined;
        try {
            const [estimate, persisted] = await Promise.all([
                this.withTimeout(storage.estimate(), null),
                storage.persisted ? this.withTimeout(storage.persisted(), undefined) : Promise.resolve(undefined),
            ]);
            if (!estimate) return undefined;
            return {
                quotaGB: estimate.quota ? estimate.quota / GiB : undefined,
                usageGB: estimate.usage !== undefined ? estimate.usage / GiB : undefined,
                persisted: typeof persisted === 'boolean' ? persisted : undefined,
            };
        } catch {
            return undefined;
        }
    }

    private detectNetwork(): NetworkInfo | undefined {
        const connection = this.nav.connection;
        if (!connection) return undefined;
        return {
            effectiveType: connection.effectiveType,
            saveData: Boolean(connection.saveData),
            downlinkMbps: typeof connection.downlink === 'number' ? connection.downlink : undefined,
        };
    }

    private async detectPower(): Promise<PowerInfo | undefined> {
        if (typeof this.nav.getBattery !== 'function') return undefined;
        try {
            const battery = await this.withTimeout(this.nav.getBattery(), null);
            return battery ? { charging: Boolean(battery.charging), level: Number(battery.level) } : undefined;
        } catch {
            return undefined;
        }
    }

    async canRunWebGPU(): Promise<boolean> {
        const profile = await this.getProfile();
        return profile.capabilities.hasWebGPU;
    }

    getRecommendedThreadCount(): number {
        const cores = Number(this.nav.hardwareConcurrency) || 2;
        return Math.max(1, cores - 1); // keep one core for the UI thread
    }

    async hasSufficientMemory(requiredGB: number): Promise<boolean> {
        const profile = await this.getProfile();
        return profile.memoryGB >= requiredGB;
    }

    private checkWasmSIMD(): boolean {
        // Minimal module using v128 SIMD ops (i8x16.splat + i8x16.popcnt); same probe as wasm-feature-detect.
        return this.validateWasm([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
    }

    private checkWasmMemory64(): boolean {
        // Module declaring a 64-bit memory (limits flag 0x04).
        return this.validateWasm([0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 4, 1]);
    }

    private validateWasm(bytes: number[]): boolean {
        try {
            return Boolean(this.scope.WebAssembly?.validate(new Uint8Array(bytes)));
        } catch {
            return false;
        }
    }

    private withTimeout(promise: Promise<any>, fallback: any): Promise<any> {
        return new Promise<any>(resolve => {
            const timer = setTimeout(() => resolve(fallback), this.timeoutMs);
            Promise.resolve(promise).then(
                value => {
                    clearTimeout(timer);
                    resolve(value);
                },
                () => {
                    clearTimeout(timer);
                    resolve(fallback);
                },
            );
        });
    }
}
