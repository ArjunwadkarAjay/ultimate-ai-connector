import { afterEach, describe, expect, it } from 'vitest';
import { HttpApiEngine } from '@ultimate-ai-connector/core';
import { BrowserEngine, createBrowserEngine, loadBrowserTransformers } from '../src/BrowserEngine.js';
import { WebGPUEngine } from '../src/engines/WebGPUEngine.js';
import { WASMEngine, DEFAULT_WLLAMA_WASM_PATHS, WLLAMA_VERSION } from '../src/engines/WASMEngine.js';
import { NativeEngine } from '../src/engines/NativeEngine.js';
import { AcpBridgeEngine } from '../src/engines/AcpBridgeEngine.js';
import { BrowserCapabilitiesDetector } from '../src/utils/BrowserCapabilitiesDetector.js';
import { applyDeviceStubs, BROWSER_DEVICES, BrowserDeviceCase } from '../../../tests/fixtures/device-matrix.js';
import browserPackage from '../package.json' with { type: 'json' };

const STUBBED = ['deviceMemory', 'hardwareConcurrency', 'userAgent', 'userAgentData', 'gpu', 'connection', 'storage', 'getBattery'];

function emulate(device: BrowserDeviceCase) {
    applyDeviceStubs(device, navigator);
}

afterEach(() => {
    for (const key of STUBBED) delete (navigator as any)[key];
});

describe('createBrowserEngine', () => {
    it('maps engine types to implementations', () => {
        expect(createBrowserEngine('webgpu')).toBeInstanceOf(WebGPUEngine);
        expect(createBrowserEngine('wasm')).toBeInstanceOf(WASMEngine);
        expect(createBrowserEngine('native')).toBeInstanceOf(NativeEngine);
        expect(createBrowserEngine('http-api')).toBeInstanceOf(HttpApiEngine);
        expect(createBrowserEngine('acp')).toBeInstanceOf(AcpBridgeEngine);
        expect(() => createBrowserEngine('node-native')).toThrow(/not available through BrowserEngine/);
    });

    it('pins the default wasm CDN URLs to the installed wllama version', () => {
        expect(browserPackage.dependencies['@wllama/wllama']).toBe(WLLAMA_VERSION);
        expect(DEFAULT_WLLAMA_WASM_PATHS.singleThread).toBe(`https://cdn.jsdelivr.net/npm/@wllama/wllama@${WLLAMA_VERSION}/esm/single-thread/wllama.wasm`);
        expect(DEFAULT_WLLAMA_WASM_PATHS.multiThread).toContain('/multi-thread/wllama.wasm');
    });
});

describe('BrowserEngine device matrix (real detector, stubbed navigator)', () => {
    it.each(BROWSER_DEVICES)('$name → tier $expect.tier, $expect.modelId on $expect.engine', async device => {
        emulate(device);
        const engine = new BrowserEngine({ logger: false });
        await engine.initialize({ dryRun: true });
        const config = engine.getResolvedConfig()!;

        expect(config.platform).toBe('browser');
        expect(config.tier).toBe(device.expect.tier);
        expect(config.model.id).toBe(device.expect.modelId);
        expect(config.engine).toBe(device.expect.engine);
        expect(config.device.totalMemoryGB).toBe(device.deviceMemory ?? 4);
        expect(config.device.hasWebGPU).toBe(device.gpu !== null && !device.gpu.isFallbackAdapter);
        expect(config.performance.compatibilityPassed).toBe(true);
        if (device.expect.mlcModelId) expect(config.resolvedModelUrl).toBe(device.expect.mlcModelId);
        expect(config.routing.candidates.find(c => c.accepted)?.id).toBe(device.expect.modelId);
        expect(config.routing.reasons.length).toBeGreaterThan(0);
    });

    it('uses the browser detector by default', () => {
        expect((new BrowserEngine() as any).options.capabilitiesDetector).toBeInstanceOf(BrowserCapabilitiesDetector);
    });
});

describe('BrowserEngine runs every task with one object', () => {
    it('provides transformers.js lazily, unless the app passes its own', () => {
        expect((new BrowserEngine() as any).options.transformers).toBe(loadBrowserTransformers);
        const own = async () => ({ pipeline: () => undefined });
        expect((new BrowserEngine({ transformers: own }) as any).options.transformers).toBe(own);
    });

    it('plans task models for the device without downloading them', async () => {
        emulate(BROWSER_DEVICES.find(d => d.name.startsWith('gaming PC'))!);
        const engine = new BrowserEngine({ logger: false, tasks: { 'speech-to-text': { family: 'moonshine' } } });
        expect(await engine.prepare('image-upscale', { dryRun: true })).toMatchObject({ platform: 'browser', model: { id: 'swin2sr-realworld-x4' }, device: 'webgpu' });
        expect((await engine.prepare('speech-to-text', { dryRun: true })).model.id).toBe('moonshine-base');
        const support = await engine.getTaskSupport();
        expect(support['text-to-image']).toMatchObject({ supported: true, modelId: 'janus-pro-1b' });
    });

    it('reports text-to-image as unsupported on a phone', async () => {
        emulate(BROWSER_DEVICES[0]);
        const support = await new BrowserEngine({ logger: false }).getTaskSupport();
        expect(support['text-to-image'].supported).toBe(false);
        expect(support['speech-to-text']).toMatchObject({ supported: true, modelId: 'whisper-tiny' });
    });
});

describe('BrowserEngine with the user\'s local agent (bridge)', () => {
    it('explains how to start the bridge when it is not running, then falls back', async () => {
        emulate(BROWSER_DEVICES[3]);
        const engine = new BrowserEngine({ logger: false, forceEngine: 'acp', agent: { name: 'opencode', pairingCode: 'ABCD-EFGH', bridgeUrl: 'ws://127.0.0.1:1' } });
        await expect(engine.initialize()).rejects.toThrow(/npx github:ArjunwadkarAjay\/ultimate-ai-connector#pkg\/bridge --allow-origin/);
        // Not running → the user's own API key (bring your own key), same engine object and API.
        const withFallback = new BrowserEngine({
            logger: false, forceEngine: 'acp', agent: { name: 'opencode', pairingCode: 'ABCD-EFGH', bridgeUrl: 'ws://127.0.0.1:1' },
            apiConfig: { provider: 'anthropic', apiKey: 'user-key', modelName: 'claude-x' }, fallback: ['http-api'],
        });
        await withFallback.initialize();
        expect(withFallback.getResolvedConfig()).toMatchObject({ engine: 'http-api', model: { id: 'anthropic:claude-x' } });
        expect(withFallback.getResolvedConfig()!.warnings[0]).toMatch(/^Fell back to http-api \(acp: .*bridge/);
    });
});
