import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    AbstractCapabilitiesDetector,
    AbstractInferenceEngine,
    DEFAULT_MODEL_CATALOG,
    DeviceProfile,
    getCatalogModel,
    Engine,
    GenerateOptions,
    GenerateResponse,
    ModelCatalog,
    ResolvedWebGPUModel,
    GpuResetError,
    isGpuFailure,
} from '../../src/index.js';
import { SmartEngineOptions, SmartModeEngine } from '../../src/utils/SmartModeEngine.js';

const cpu8: DeviceProfile = {
    memoryGB: 8,
    logicalCores: 8,
    capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true },
};
const gpu8: DeviceProfile = {
    ...cpu8,
    capabilities: { ...cpu8.capabilities, hasWebGPU: true, maxStorageBufferBindingSize: 2 ** 31, webgpuFeatures: ['shader-f16'] },
};

class FakeEngine extends AbstractInferenceEngine {
    initialize = vi.fn(async () => {
        if (this.failInit) throw new Error(this.failInit);
        this.initialized = true;
    });
    dispose = vi.fn(async () => {
        if (this.failDispose) throw new Error('dispose boom');
    });
    clearCache = vi.fn(async () => undefined);
    generate = vi.fn(async (text: string, _options: GenerateOptions): Promise<GenerateResponse> => {
        await new Promise(resolve => setTimeout(resolve, 5));
        return { content: `echo:${text}`, latency: 1, engine: this.type };
    });
    resolvedModel?: ResolvedWebGPUModel;
    getResolvedModel = () => this.resolvedModel;

    constructor(public type: Engine, public failInit?: string, public failDispose = false) {
        super();
    }
}

class FakeStreamingEngine extends FakeEngine {
    async * generateStream(text: string): AsyncGenerator<string, void, unknown> {
        yield 'a';
        yield text;
    }
}

interface HarnessOptions extends Partial<Omit<SmartEngineOptions, 'capabilitiesDetector' | 'engineFactory'>> {
    profile?: DeviceProfile;
    failFor?: Partial<Record<Engine, string>>;
    streaming?: boolean;
    resolvedModel?: ResolvedWebGPUModel;
}

function harness({ profile = cpu8, failFor = {}, streaming = true, resolvedModel, ...options }: HarnessOptions = {}) {
    const engines: FakeEngine[] = [];
    const engineFactory = vi.fn((type: Engine) => {
        const Cls = streaming ? FakeStreamingEngine : FakeEngine;
        const engine = new Cls(type, failFor[type]);
        engine.resolvedModel = resolvedModel;
        engines.push(engine);
        return engine;
    });
    const capabilitiesDetector = { getProfile: vi.fn().mockResolvedValue(profile) } as unknown as AbstractCapabilitiesDetector;
    const logger = { info: vi.fn(), warn: vi.fn() };
    const engine = new SmartModeEngine({ logger, ...options, capabilitiesDetector, engineFactory });
    return { engine, engines, engineFactory, logger, capabilitiesDetector };
}

const pinnedCatalog = (): ModelCatalog => {
    const catalog: ModelCatalog = JSON.parse(JSON.stringify(DEFAULT_MODEL_CATALOG));
    for (const model of catalog.models) {
        model.gguf!.revision = 'c'.repeat(40);
        model.gguf!.sha256 = 'd'.repeat(64);
    }
    return catalog;
};

afterEach(() => vi.unstubAllGlobals());

describe('SmartModeEngine — catalog routing', () => {
    it('loads the catalog GGUF for a CPU device and reports a full config', async () => {
        const { engine, engines, engineFactory, logger } = harness();
        await engine.initialize();

        expect(engineFactory).toHaveBeenCalledWith('wasm');
        const init = engines[0].initialize.mock.calls[0][0] as any;
        const qwen = getCatalogModel(DEFAULT_MODEL_CATALOG, 'qwen2.5-1.5b-instruct')!.gguf!;
        expect(init.modelUrl).toBe(`https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/${qwen.revision}/qwen2.5-1.5b-instruct-q4_k_m.gguf?download=true`);
        expect(init.contextWindow).toBe(4096);
        expect(init.modelSha256).toBe(qwen.sha256); // the shipped catalog is pinned: downloads are verified
        expect(init).not.toHaveProperty('capabilitiesDetector');
        expect(init).not.toHaveProperty('engineFactory');

        const config = engine.getResolvedConfig()!;
        expect(config).toMatchObject({
            tier: 2, tierName: 'Tier 2 (Standard)', engine: 'wasm', urlSource: 'catalog', platform: 'browser',
            catalogVersion: DEFAULT_MODEL_CATALOG.version, isCloudFallback: false, warnings: [],
            state: { isInitialized: true, isGenerating: false },
        });
        expect(config.model).toMatchObject({ id: 'qwen2.5-1.5b-instruct', license: 'apache-2.0', size: '~1.1GB' });
        expect(config.device).toMatchObject({ totalMemoryGB: 8, activeMemoryMB: 6144, logicalCores: 8 });
        expect(config.performance.compatibilityPassed).toBe(true);
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Qwen2.5 1.5B Instruct on wasm'));
        expect(engine.isInitialized()).toBe(true);
    });

    it('passes sha256 and size for pinned catalogs and rewrites URLs to a mirror', async () => {
        const { engine, engines } = harness({ catalog: pinnedCatalog(), mirrorOrg: 'ultimate-ai-connector' });
        await engine.initialize();
        const init = engines[0].initialize.mock.calls[0][0] as any;
        expect(init.modelUrl).toBe(`https://huggingface.co/ultimate-ai-connector/Qwen2.5-1.5B-Instruct-GGUF/resolve/${'c'.repeat(40)}/qwen2.5-1.5b-instruct-q4_k_m.gguf?download=true`);
        expect(init.modelSha256).toBe('d'.repeat(64));
        expect(init.modelSizeBytes).toBe(getCatalogModel(DEFAULT_MODEL_CATALOG, 'qwen2.5-1.5b-instruct')!.gguf!.sizeBytes);
    });

    it('uses node tiers and sizes for the node platform', async () => {
        const { engine } = harness({ platform: 'node', engineOverride: 'node-native', profile: { ...cpu8, memoryGB: 16 } });
        await engine.initialize();
        expect(engine.getResolvedConfig()).toMatchObject({ platform: 'node', tier: 4, engine: 'node-native', maxContextWindow: 8192 });
        expect(engine.getResolvedConfig()!.model.id).toBe('llama-3.1-8b-instruct');
        expect(engine.getResolvedConfig()!.device.activeMemoryMB).toBe(Math.round(16 * 0.7 * 1024));
    });

    it('loads the catalog MLC model on WebGPU', async () => {
        const { engine, engines } = harness({ profile: gpu8 });
        await engine.initialize();
        const init = engines[0].initialize.mock.calls[0][0] as any;
        expect(engines[0].type).toBe('webgpu');
        expect(init.webllmModelId).toBe('Llama-3.2-3B-Instruct-q4f16_1-MLC');
        expect(init.webgpuModelSearch).toBeUndefined();
        expect(init.webgpuFeatures).toEqual(['shader-f16']);
        expect(engine.getResolvedConfig()).toMatchObject({ engine: 'webgpu', urlSource: 'catalog', resolvedModelUrl: 'Llama-3.2-3B-Instruct-q4f16_1-MLC' });
    });

    it('accepts a user-chosen WebLLM model id', async () => {
        const { engine, engines } = harness({ profile: gpu8, webllmModelId: 'Custom-MLC' });
        await engine.initialize();
        expect((engines[0].initialize.mock.calls[0][0] as any).webllmModelId).toBe('Custom-MLC');
        expect(engine.getResolvedConfig()!.urlSource).toBe('user-override');
    });

    it('falls back from WebGPU to WASM when the GPU load fails', async () => {
        const { engine, engines, logger } = harness({ profile: gpu8, failFor: { webgpu: 'device lost' } });
        await engine.initialize();
        expect(engines.map(e => e.type)).toEqual(['webgpu', 'wasm']);
        expect(engines[0].dispose).toHaveBeenCalled();
        const config = engine.getResolvedConfig()!;
        expect(config).toMatchObject({ engine: 'wasm', tier: 2, urlSource: 'catalog' });
        expect(config.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/^WebGPU failed for .* \(device lost\); using the CPU \(WASM\)\.$/)]));
        expect(logger.warn).toHaveBeenCalled();
    });

    it('does not fall back when WebGPU was explicitly forced', async () => {
        const { engine } = harness({ profile: gpu8, failFor: { webgpu: 'device lost' }, forceEngine: 'webgpu' });
        await expect(engine.initialize()).rejects.toThrow('device lost');
        expect(engine.isInitialized()).toBe(false);
    });

    it('rethrows non-WebGPU load errors after cleaning up', async () => {
        const { engine, engines } = harness({ failFor: { wasm: 'no wasm' } });
        await expect(engine.initialize()).rejects.toThrow('no wasm');
        expect(engines[0].dispose).toHaveBeenCalled();
    });

    it('logs but survives a failing dispose during cleanup', async () => {
        const engines: FakeEngine[] = [];
        const logger = { info: vi.fn(), warn: vi.fn() };
        const engine = new SmartModeEngine({
            logger,
            capabilitiesDetector: { getProfile: async () => cpu8 } as any,
            engineFactory: type => {
                const e = new FakeEngine(type, 'init failed', true);
                engines.push(e);
                return e;
            },
        });
        await expect(engine.initialize()).rejects.toThrow('init failed');
        expect(logger.warn).toHaveBeenCalledWith('[ultimate-ai-connector] Engine dispose failed', expect.any(Error));
    });

    it('honours forceEngine passed to initialize()', async () => {
        const { engine, engineFactory } = harness({ profile: gpu8 });
        await engine.initialize({ forceEngine: 'wasm' });
        expect(engineFactory).toHaveBeenCalledWith('wasm');
        expect(engine.getResolvedConfig()).toMatchObject({ engine: 'wasm', tier: 3 });
    });

    it('throws a clear error for an unknown family', async () => {
        const { engine } = harness({ family: 'nonexistent' });
        await expect(engine.initialize()).rejects.toThrow('Unknown model family "nonexistent". Available: llama, phi, qwen, smollm');
    });

    it('loads the chosen family lineup, and an explicit model wins over it', async () => {
        const family = harness({ family: 'llama' });
        await family.engine.initialize({ dryRun: true });
        expect(family.engine.getResolvedConfig()!.model.id).toBe('llama-3.2-1b-instruct');
        const explicit = harness({ family: 'llama', model: 'qwen2.5-0.5b-instruct' });
        await explicit.engine.initialize({ dryRun: true });
        expect(explicit.engine.getResolvedConfig()!.model.id).toBe('qwen2.5-0.5b-instruct');
    });

    it('lets each tier pick its own model with tierModels', async () => {
        const picked = harness({ tierModels: { 2: 'smollm2-1.7b-instruct' } });
        await picked.engine.initialize({ dryRun: true });
        expect(picked.engine.getResolvedConfig()).toMatchObject({ tier: 2, model: { id: 'smollm2-1.7b-instruct' }, urlSource: 'tier-override' });

        const url = harness({ tierModels: { 2: 'https://cdn.example.com/tier2.gguf' } });
        await url.engine.initialize({ dryRun: true });
        expect(url.engine.getResolvedConfig()).toMatchObject({ resolvedModelUrl: 'https://cdn.example.com/tier2.gguf', urlSource: 'tier-override' });

        const otherTier = harness({ tierModels: { 4: 'smollm2-1.7b-instruct' } });
        await otherTier.engine.initialize({ dryRun: true });
        expect(otherTier.engine.getResolvedConfig()).toMatchObject({ model: { id: 'qwen2.5-1.5b-instruct' }, urlSource: 'catalog' });

        const legacy = harness({ modelUrls: { 2: 'https://cdn.example.com/legacy.gguf' } });
        await legacy.engine.initialize({ dryRun: true });
        expect(legacy.engine.getResolvedConfig()!.resolvedModelUrl).toBe('https://cdn.example.com/legacy.gguf');
    });

    it('shares one load between concurrent initialize() calls', async () => {
        const { engine, engineFactory, capabilitiesDetector } = harness();
        await Promise.all([engine.initialize(), engine.initialize()]);
        await engine.initialize();
        expect(engineFactory).toHaveBeenCalledTimes(1);
        expect(capabilitiesDetector.getProfile).toHaveBeenCalledTimes(1);
    });

    it('can be silenced with logger: false', async () => {
        const engineFactory = vi.fn((type: Engine) => new FakeEngine(type));
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        const engine = new SmartModeEngine({ logger: false, capabilitiesDetector: { getProfile: async () => cpu8 } as any, engineFactory });
        await engine.initialize();
        expect(info).not.toHaveBeenCalled();
        info.mockRestore();
    });

    it('logs to console by default', async () => {
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        const engine = new SmartModeEngine({ capabilitiesDetector: { getProfile: async () => cpu8 } as any, engineFactory: type => new FakeEngine(type) });
        await engine.initialize();
        expect(info).toHaveBeenCalled();
        info.mockRestore();
    });
});

describe('SmartModeEngine — overrides', () => {
    it('uses an explicit modelUrl (with its checksum) instead of the catalog', async () => {
        const { engine, engines } = harness({ modelUrl: 'https://example.com/m.gguf', modelSha256: 'e'.repeat(64), modelSizeBytes: 10 });
        await engine.initialize();
        expect(engines[0].initialize.mock.calls[0][0]).toMatchObject({ modelUrl: 'https://example.com/m.gguf', modelSha256: 'e'.repeat(64), modelSizeBytes: 10 });
        expect(engine.getResolvedConfig()!.urlSource).toBe('user-override');
        expect(engine.getResolvedConfig()!.model.license).toBeUndefined();
    });

    it('uses a per-tier URL override', async () => {
        const { engine, engines } = harness({ modelUrls: { 2: 'https://example.com/tier2.gguf' } });
        await engine.initialize();
        expect((engines[0].initialize.mock.calls[0][0] as any).modelUrl).toBe('https://example.com/tier2.gguf');
        expect(engine.getResolvedConfig()!.urlSource).toBe('tier-override');
    });

    it('switches a WebGPU device to WASM for GGUF overrides', async () => {
        const { engine, engineFactory } = harness({ profile: gpu8, modelUrl: 'https://example.com/m.gguf' });
        await engine.initialize();
        expect(engineFactory).toHaveBeenCalledWith('wasm');
        expect(engine.getResolvedConfig()!.engine).toBe('wasm');
    });

    it('rejects a GGUF override when WebGPU is forced', async () => {
        const { engine } = harness({ profile: gpu8, modelUrl: 'https://example.com/m.gguf', forceEngine: 'webgpu' });
        await expect(engine.initialize()).rejects.toThrow(/WebGPU engine cannot load/);
    });
});

describe('SmartModeEngine — dry run', () => {
    it('resolves everything without creating an engine', async () => {
        const { engine, engineFactory } = harness({ profile: gpu8 });
        await engine.initialize({ dryRun: true });
        expect(engineFactory).not.toHaveBeenCalled();
        expect(engine.getResolvedConfig()).toMatchObject({ tier: 3, engine: 'webgpu', state: { isInitialized: false } });
        expect(engine.isInitialized()).toBe(false);
        // generate() loads the planned model on first use.
        await expect(engine.generate('hi')).resolves.toMatchObject({ content: 'echo:hi' });
        expect(engineFactory).toHaveBeenCalledTimes(1);
        expect(engine.isInitialized()).toBe(true);
    });

    it('needs no initialize(): the first generate() loads the model', async () => {
        const { engine, engineFactory } = harness();
        const [a, b] = await Promise.all([engine.generate('one'), engine.generate('two')]);
        expect([a.content, b.content]).toEqual(['echo:one', 'echo:two']);
        expect(engineFactory).toHaveBeenCalledTimes(1);
    });

    it('returns null config before initialize()', () => {
        expect(harness().engine.getResolvedConfig()).toBeNull();
    });
});

describe('SmartModeEngine — model-less engines', () => {
    it('uses the built-in browser model for forceEngine native', async () => {
        const { engine, engineFactory } = harness({ forceEngine: 'native' });
        await engine.initialize();
        expect(engineFactory).toHaveBeenCalledWith('native');
        expect(engine.getResolvedConfig()).toMatchObject({ engine: 'native', urlSource: 'none', isCloudFallback: false, tier: 2 });
        expect(engine.getResolvedConfig()!.model.name).toBe('Built-in browser model');
    });

    it('uses a cloud API for forceEngine http-api', async () => {
        const apiConfig = { provider: 'openai' as const, apiKey: 'k', modelName: 'gpt-x' };
        const { engine } = harness({ forceEngine: 'http-api', apiConfig, platform: 'node', prioritizeSpeed: true });
        await engine.initialize();
        expect(engine.getResolvedConfig()).toMatchObject({ engine: 'http-api', isCloudFallback: true, tier: 0, platform: 'node' });
        expect(engine.getResolvedConfig()!.model.name).toBe('openai:gpt-x');
        expect(engine.getResolvedConfig()!.performance.computePath).toBe('native-cpu');
    });

    it('names the provider default model when none is given', async () => {
        const { engine } = harness({ forceEngine: 'http-api', apiConfig: { provider: 'gemini', apiKey: 'k' } });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.model.name).toBe('gemini:default');
    });

    it('requires apiConfig for http-api', async () => {
        await expect(harness({ forceEngine: 'http-api' }).engine.initialize()).rejects.toThrow(/requires apiConfig/);
    });

    it('supports dry runs and cleans up failures', async () => {
        const dry = harness({ forceEngine: 'native', dryRun: true });
        await dry.engine.initialize();
        expect(dry.engineFactory).not.toHaveBeenCalled();
        expect(dry.engine.getResolvedConfig()!.state.isInitialized).toBe(false);

        const failing = harness({ forceEngine: 'native', failFor: { native: 'no Gemini Nano' } });
        await expect(failing.engine.initialize()).rejects.toThrow('no Gemini Nano');
        expect(failing.engines[0].dispose).toHaveBeenCalled();
    });
});

describe('SmartModeEngine — Hugging Face discovery (opt-in)', () => {
    const resolution = (overrides = {}) => ({
        repository: 'org/Qwen2.5-1.5B-GGUF', revision: 'f'.repeat(40), file: 'q.gguf',
        url: 'https://huggingface.co/org/Qwen2.5-1.5B-GGUF/resolve/fff/q.gguf?download=true', sizeBytes: 900_000_000,
        downloads: 1, quantizationBits: 4, source: 'hugging-face' as const,
        model: { id: 'qwen-1.5b', name: 'org/Qwen2.5-1.5B-GGUF', family: 'qwen', parametersBillion: 1.5, quantizationBits: 4, modelSizeGB: 0.9, contextWindow: 4096 },
        ...overrides,
    });

    it('resolves a GGUF near the catalog choice', async () => {
        const resolveGguf = vi.fn().mockResolvedValue(resolution());
        const { engine, engines } = harness({ modelSource: 'hugging-face-search', modelResolver: { resolveGguf } });
        await engine.initialize();
        expect(resolveGguf).toHaveBeenCalledWith(expect.objectContaining({ family: 'qwen', minParametersBillion: 0.77 }), expect.objectContaining({ contextWindow: 4096 }));
        expect(engines[0].initialize.mock.calls[0][0]).toMatchObject({ modelUrl: resolution().url, modelSizeBytes: 900_000_000 });
        expect(engine.getResolvedConfig()).toMatchObject({ urlSource: 'hugging-face', model: { name: 'org/Qwen2.5-1.5B-GGUF' } });
    });

    it('uses the node estimator on node', async () => {
        const resolveGguf = vi.fn().mockResolvedValue(resolution({ source: 'cache' }));
        const { engine } = harness({ platform: 'node', engineOverride: 'node-native', modelSource: 'hugging-face-search', modelResolver: { resolveGguf } });
        await engine.initialize();
        expect(engine.getResolvedConfig()).toMatchObject({ urlSource: 'cache', performance: { computePath: 'native-cpu' } });
    });

    it('falls back to the catalog when the Hub is unreachable', async () => {
        const resolveGguf = vi.fn().mockRejectedValue(new Error('offline'));
        const { engine, logger } = harness({ modelSource: 'hugging-face-search', modelResolver: { resolveGguf } });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.urlSource).toBe('catalog');
        expect(engine.getResolvedConfig()!.warnings).toContain('Hugging Face search failed (offline); used the catalog model instead.');
        expect(logger.warn).toHaveBeenCalled();
    });

    it('lets the WebGPU worker search the WebLLM list and reports its pick', async () => {
        const resolvedModel: ResolvedWebGPUModel = {
            id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', name: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', family: 'qwen', parametersBillion: 1.5,
            quantizationBits: 4, modelSizeGB: 0.75, contextWindow: 4096, modelUrl: 'https://huggingface.co/mlc-ai/Qwen', modelId: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
        };
        const { engine, engines } = harness({ profile: gpu8, modelSource: 'hugging-face-search', resolvedModel });
        await engine.initialize();
        const init = engines[0].initialize.mock.calls[0][0] as any;
        expect(init.webllmModelId).toBeUndefined();
        expect(init.webgpuModelSearch).toMatchObject({ family: 'llama' });
        expect(engine.getResolvedConfig()).toMatchObject({ urlSource: 'webllm-catalog', resolvedModelUrl: 'https://huggingface.co/mlc-ai/Qwen', model: { id: resolvedModel.id } });
    });

    it('keeps the catalog pick when the WebGPU worker reports nothing', async () => {
        const { engine } = harness({ profile: gpu8, modelSource: 'hugging-face-search' });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.urlSource).toBe('catalog');
    });
});

describe('SmartModeEngine — remote catalogs', () => {
    it('loads a catalog from catalogUrl', async () => {
        const remote = { ...pinnedCatalog(), version: 'remote-1' };
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => remote }));
        const { engine } = harness({ catalogUrl: 'https://huggingface.co/ultimate-ai-connector/catalog/resolve/main/models.json' });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.catalogVersion).toBe('remote-1');
    });

    it('falls back to the bundled catalog when the remote one is unavailable', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
        const { engine } = harness({ catalogUrl: 'https://example.com/models.json' });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.catalogVersion).toBe(DEFAULT_MODEL_CATALOG.version);
        expect(engine.getResolvedConfig()!.warnings[0]).toMatch(/Remote catalog unavailable \(offline\)/);
    });

    it('stringifies non-Error failures', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue('plain'));
        const { engine } = harness({ catalogUrl: 'https://example.com/models.json' });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.warnings[0]).toMatch(/\(plain\)/);
    });
});

describe('SmartModeEngine — generation lifecycle', () => {
    it('delegates generate and tracks isGenerating', async () => {
        const { engine } = harness();
        await engine.initialize();
        const pending = engine.generate('hi');
        await Promise.resolve();
        expect(engine.getResolvedConfig()!.state.isGenerating).toBe(true);
        await expect(pending).resolves.toMatchObject({ content: 'echo:hi' });
        expect(engine.getResolvedConfig()!.state.isGenerating).toBe(false);
    });

    it('streams from the engine, or falls back to a single chunk', async () => {
        const streaming = harness();
        await streaming.engine.initialize();
        const chunks: string[] = [];
        for await (const chunk of streaming.engine.generateStream('x')) chunks.push(chunk);
        expect(chunks).toEqual(['a', 'x']);

        const plain = harness({ streaming: false });
        await plain.engine.initialize();
        const single: string[] = [];
        for await (const chunk of plain.engine.generateStream('y')) single.push(chunk);
        expect(single).toEqual(['echo:y']);
    });

    it('exposes metrics, clears caches and disposes', async () => {
        const { engine, engines } = harness();
        expect(engine.getLastMetrics()).toBeNull();
        await engine.clearCache();
        await engine.initialize();
        expect(engine.getLastMetrics()).toBeNull();
        await engine.clearCache();
        expect(engines[0].clearCache).toHaveBeenCalled();
        await engine.dispose();
        expect(engines[0].dispose).toHaveBeenCalled();
        expect(engine.isInitialized()).toBe(false);
        // A disposed engine loads again on demand.
        await expect(engine.generateStream('x').next()).resolves.toMatchObject({ value: 'a' });
        expect(engines).toHaveLength(2);
    });
});

describe('SmartModeEngine — bring your own model', () => {
    it('loads a specific catalog model regardless of tier', async () => {
        const { engine, engines } = harness({ model: 'smollm2-135m-instruct' });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.model.id).toBe('smollm2-135m-instruct');
        expect((engines[0].initialize.mock.calls[0][0] as any).modelUrl).toContain('SmolLM2-135M');
    });

    it('warns when a chosen catalog model is too big for the device', async () => {
        const { engine } = harness({ model: 'llama-3.1-8b-instruct', profile: { ...cpu8, memoryGB: 2 } });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.model.id).toBe('llama-3.1-8b-instruct');
        expect(engine.getResolvedConfig()!.warnings.join()).toMatch(/using the smallest/);
    });

    it('accepts URLs and local paths', async () => {
        const url = harness({ model: 'https://cdn.example.com/m.gguf' });
        await url.engine.initialize();
        expect(url.engine.getResolvedConfig()).toMatchObject({ urlSource: 'user-override', resolvedModelUrl: 'https://cdn.example.com/m.gguf' });
        const local = harness({ platform: 'node', engineOverride: 'node-native' });
        await local.engine.initialize({ model: './models/m.gguf' } as any);
        expect(local.engine.getResolvedConfig()!.resolvedModelUrl).toBe('./models/m.gguf');
    });

    it('loads a WebLLM id on WebGPU, and explains when WebGPU is missing', async () => {
        const gpuHarness = harness({ profile: gpu8, model: 'SmolLM2-360M-Instruct-q4f16_1-MLC' });
        await gpuHarness.engine.initialize();
        expect(gpuHarness.engines[0].type).toBe('webgpu');
        expect((gpuHarness.engines[0].initialize.mock.calls[0][0] as any).webllmModelId).toBe('SmolLM2-360M-Instruct-q4f16_1-MLC');
        await expect(harness({ model: 'SmolLM2-360M-Instruct-q4f16_1-MLC' }).engine.initialize()).rejects.toThrow(/needs WebGPU/);
    });

    it('resolves a Hugging Face repo to the best GGUF for the device', async () => {
        const resolveRepository = vi.fn().mockResolvedValue({
            repository: 'o/Model-3B-GGUF', revision: 'f'.repeat(40), file: 'Model-3B-Q4_K_M.gguf',
            url: 'https://huggingface.co/o/Model-3B-GGUF/resolve/fff/Model-3B-Q4_K_M.gguf?download=true', sizeBytes: 2e9,
            downloads: 1, quantizationBits: 4, source: 'hugging-face',
            model: { id: 'o/Model-3B-GGUF/Model-3B-Q4_K_M.gguf', name: 'o/Model-3B-GGUF', family: 'model', parametersBillion: 3, quantizationBits: 4, modelSizeGB: 2, contextWindow: 4096 },
            performanceEstimate: { canRun: false, incompatibilityReason: 'too big', estimatedTokensPerSec: 3, computePath: 'wasm-cpu', effectiveMemoryRequiredGB: 9 },
        });
        const { engine, engines } = harness({ profile: gpu8, model: 'hf:o/Model-3B-GGUF@v1:Model-3B-Q4_K_M.gguf', modelResolver: { resolveGguf: vi.fn(), resolveRepository } });
        await engine.initialize();
        expect(resolveRepository).toHaveBeenCalledWith('o/Model-3B-GGUF', expect.objectContaining({ revision: 'v1', file: 'Model-3B-Q4_K_M.gguf', platform: 'browser' }));
        expect(engines[0].type).toBe('wasm');
        expect(engine.getResolvedConfig()).toMatchObject({ urlSource: 'user-override', model: { name: 'o/Model-3B-GGUF' } });
        expect(engine.getResolvedConfig()!.warnings.join()).toMatch(/may not fit this device: too big/);
        await expect(harness({ profile: gpu8, model: 'o/x', forceEngine: 'webgpu', modelResolver: { resolveGguf: vi.fn(), resolveRepository } }).engine.initialize())
            .rejects.toThrow(/cannot be loaded by the WebGPU engine/);
    });

    it('uses the built-in resolver when a custom one lacks resolveRepository', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
            url.includes('/revision/') ? { sha: 'b'.repeat(40) } : [{ type: 'file', path: 'tiny-Q4_K_M.gguf', lfs: { size: 1e8 } }]
        ))));
        const { engine } = harness({ model: 'o/tiny-GGUF', modelResolver: { resolveGguf: vi.fn() } });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.resolvedModelUrl).toContain('/o/tiny-GGUF/resolve/bbbb');
    });

    it('rejects unrecognised references', async () => {
        await expect(harness({ model: 'what is this' }).engine.initialize()).rejects.toThrow(/Unrecognised model/);
    });
});

describe('SmartModeEngine — device corrections and routing preferences', () => {
    it('applies profile overrides and recomputes the memory budget', async () => {
        const detected: DeviceProfile = { ...cpu8, memoryGB: 4, usableMemoryGB: 3, browser: { name: 'safari', os: 'macos', mobile: false, crossOriginIsolated: true, memoryReported: false } };
        const { engine } = harness({ profile: detected, profileOverrides: { memoryGB: 8 }, dryRun: true });
        await engine.initialize();
        const config = engine.getResolvedConfig()!;
        expect(config.tier).toBe(2);
        expect(config.device).toMatchObject({ totalMemoryGB: 8, activeMemoryMB: 6144, browser: 'safari on macos', mobile: false });
        expect(config.routing.reasons.join()).not.toMatch(/hides device memory/);

        const keepUsable = harness({ profile: detected, profileOverrides: { memoryGB: 8, usableMemoryGB: 1 }, dryRun: true });
        await keepUsable.engine.initialize();
        expect(keepUsable.engine.getResolvedConfig()!.tier).toBe(0);

        const noBrowser = harness({ profile: { ...cpu8, usableMemoryGB: 6 }, profileOverrides: { capabilities: { hasWebGPU: false, hasWasmSIMD: false, hasSharedArrayBuffer: false } }, dryRun: true });
        await noBrowser.engine.initialize();
        expect(noBrowser.engine.getResolvedConfig()!.device.hasWasmSIMD).toBe(false);
    });

    it('passes routing preferences to the router and reports candidates', async () => {
        const { engine } = harness({ routing: { maxTier: 1 }, dryRun: true });
        await engine.initialize();
        const config = engine.getResolvedConfig()!;
        expect(config.tier).toBe(1);
        expect(config.routing.candidates[0]).toMatchObject({ id: 'qwen2.5-0.5b-instruct', accepted: true });
        expect(config.routing.reasons.at(-1)).toMatch(/maxTier option/);

        const modelless = harness({ forceEngine: 'native', routing: { maxTier: 0 } });
        await modelless.engine.initialize();
        expect(modelless.engine.getResolvedConfig()).toMatchObject({ tier: 0, routing: { reasons: [], candidates: [] } });
    });
});

describe('SmartModeEngine — storage', () => {
    const withNavigator = (persist = vi.fn(async () => true)) => {
        vi.stubGlobal('navigator', { userAgent: 'Chrome', storage: { persist, persisted: async () => false } });
        return persist;
    };

    it('keeps models site-only by default and asks for persistence', async () => {
        const persist = withNavigator();
        const { engine } = harness();
        await engine.initialize();
        expect(engine.getResolvedConfig()!.storage).toEqual({ sharing: 'site-only', persisted: true, crossOriginStorage: 'off' });
        expect(persist).toHaveBeenCalled();
    });

    it('warns when persistence is declined, and skips it when caching is off', async () => {
        withNavigator(vi.fn(async () => false));
        const declined = harness();
        await declined.engine.initialize();
        expect(declined.engine.getResolvedConfig()!.warnings.join()).toMatch(/Persistent storage not granted/);

        const persist = withNavigator();
        const noCache = harness({ storage: { cache: false } });
        await noCache.engine.initialize();
        expect(persist).not.toHaveBeenCalled();
        expect(noCache.engine.getResolvedConfig()!.storage).toMatchObject({ sharing: 'site-only', crossOriginStorage: 'off' });
    });

    it('reports the engine\'s Cross-Origin Storage outcome, or says the engine cannot share', async () => {
        withNavigator();
        const { engine, engines } = harness({ storage: { sharing: 'shared', persist: false } });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.storage).toMatchObject({ sharing: 'shared', crossOriginStorage: 'unsupported-engine' });
        expect(engine.getResolvedConfig()!.warnings.join()).toMatch(/cannot use Cross-Origin Storage yet/);

        const sharing = harness({ storage: { sharing: { origins: ['https://b.example'] }, persist: false } });
        sharing.engineFactory.mockImplementation((type: Engine) => Object.assign(new FakeEngine(type), { getStorageInfo: () => ({ crossOriginStorage: 'stored' }) }));
        await sharing.engine.initialize();
        expect(sharing.engine.getResolvedConfig()!.storage).toMatchObject({ sharing: 'allowlist', crossOriginStorage: 'stored' });
        expect(engines.length).toBeGreaterThan(0);
    });

    it('warns when the engine could not cache the model (storage full or a private window)', async () => {
        withNavigator();
        const siteOnly = harness({ storage: { persist: false } });
        siteOnly.engineFactory.mockImplementation((type: Engine) => Object.assign(new FakeEngine(type), { getStorageInfo: () => ({ crossOriginStorage: 'off', cached: false }) }));
        await siteOnly.engine.initialize();
        expect(siteOnly.engine.getResolvedConfig()!.storage).toMatchObject({ sharing: 'site-only', cached: false });
        expect(siteOnly.engine.getResolvedConfig()!.warnings.join()).toMatch(/loaded without caching and will download again/);

        const shared = harness({ storage: { sharing: 'shared', persist: false } });
        shared.engineFactory.mockImplementation((type: Engine) => Object.assign(new FakeEngine(type), { getStorageInfo: () => ({ crossOriginStorage: 'off', cached: false }) }));
        await shared.engine.initialize();
        expect(shared.engine.getResolvedConfig()!.storage).toMatchObject({ sharing: 'shared', cached: false });

        const off = harness({ storage: { cache: false, persist: false } });
        off.engineFactory.mockImplementation((type: Engine) => Object.assign(new FakeEngine(type), { getStorageInfo: () => ({ crossOriginStorage: 'off', cached: false }) }));
        await off.engine.initialize();
        expect(off.engine.getResolvedConfig()!.warnings.join()).not.toMatch(/without caching/); // the app asked for no cache
    });

    it('does not apply browser storage on Node', async () => {
        const { engine } = harness({ platform: 'node', engineOverride: 'node-native', storage: { sharing: 'shared' } });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.storage).toEqual({ sharing: 'shared', crossOriginStorage: 'not-applicable' });
    });
});

describe('SmartModeEngine — local agents (ACP) and fallbacks', () => {
    it('uses an ACP agent like any other backend, and says where prompts go', async () => {
        const { engine, engineFactory } = harness({ forceEngine: 'acp', agent: { name: 'opencode' } });
        await engine.initialize();
        expect(engineFactory).toHaveBeenCalledWith('acp');
        expect(engine.getResolvedConfig()).toMatchObject({ engine: 'acp', isCloudFallback: false, model: { id: 'agent:opencode' } });
        expect(engine.getResolvedConfig()!.warnings.join()).toMatch(/Prompts go to the opencode agent on this computer, which may send them to its own cloud model/);
        expect((await engine.generate('hi')).content).toBe('echo:hi');
    });

    it('needs an agent for the acp engine', async () => {
        const { engine } = harness({ forceEngine: 'acp' });
        await expect(engine.initialize()).rejects.toThrow("forceEngine 'acp' requires agent");
    });

    it('falls back in order when a backend cannot start, and reports why', async () => {
        const { engine, engineFactory } = harness({
            forceEngine: 'acp', agent: { name: 'claude' },
            apiConfig: { provider: 'anthropic', apiKey: 'k', modelName: 'm' },
            fallback: ['http-api', 'device'],
            failFor: { acp: 'bridge not running', 'http-api': '401 bad key' },
        });
        await engine.initialize();
        expect(engineFactory.mock.calls.map(c => c[0])).toEqual(['acp', 'http-api', 'wasm']);
        const config = engine.getResolvedConfig()!;
        expect(config.engine).toBe('wasm');
        expect(config.warnings[0]).toBe('Fell back to device (acp: bridge not running; http-api: 401 bad key).');
    });

    it('stops at the first fallback that works, and fails with every reason when none does', async () => {
        const ok = harness({ forceEngine: 'acp', agent: { name: 'gemini' }, apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'm' }, fallback: ['http-api'], failFor: { acp: 'no gemini' } });
        await ok.engine.initialize();
        expect(ok.engine.getResolvedConfig()).toMatchObject({ engine: 'http-api', isCloudFallback: true });

        const none = harness({ forceEngine: 'acp', agent: { name: 'gemini' }, fallback: ['http-api'], failFor: { acp: 'no gemini' } });
        await expect(none.engine.initialize()).rejects.toThrow("No backend could be started. acp: no gemini | http-api: forceEngine 'http-api' requires apiConfig");

        const plain = harness({ forceEngine: 'acp', agent: { name: 'gemini' }, failFor: { acp: 'no gemini' } });
        await expect(plain.engine.initialize()).rejects.toThrow('no gemini');
    });
});

describe('SmartModeEngine — agent wording', () => {
    it('describes where prompts go for ultimate-ai-connector itself and for your own key', async () => {
        const local = harness({ forceEngine: 'acp', agent: { name: 'on-device' } });
        await local.engine.initialize();
        expect(local.engine.getResolvedConfig()!.warnings).toContain('Prompts go to ultimate-ai-connector running on this computer.');
        const byok = harness({ forceEngine: 'acp', agent: { name: 'byok' } });
        await byok.engine.initialize();
        expect(byok.engine.getResolvedConfig()!.warnings).toContain('Prompts go to your AI provider with your API key, from this computer.');
    });
});

describe('usage, context and model lists', () => {
    it('reports estimated usage for engines that give no counts, and adds it up', async () => {
        const { engine } = harness({ forceEngine: 'wasm' });
        const onFinish = vi.fn();
        const chunks: string[] = [];
        for await (const chunk of engine.generateStream('hello there', { onFinish })) chunks.push(chunk);
        expect(chunks.join('')).toBe('ahello there');
        const info = onFinish.mock.calls[0][0];
        expect(info).toMatchObject({ estimated: true, usage: { inputTokens: expect.any(Number), outputTokens: 3 } });
        expect(info.context.usedTokens).toBe(info.usage.inputTokens + info.usage.outputTokens);
        await engine.generate('x');
        expect(engine.getUsage()).toMatchObject({ requests: 2, estimated: true });
        expect(engine.getState().usage?.requests).toBe(2);
        expect(engine.getState().lastTurn?.estimated).toBe(true);
        engine.resetUsage();
        expect(engine.getUsage().requests).toBe(0);
    });

    it('keeps the counts an engine reports, and the device model\'s context window', async () => {
        const { engine, engines } = harness({ forceEngine: 'wasm', streaming: false });
        await engine.initialize();
        engines[0].generate.mockImplementation(async (_text: string, options: GenerateOptions) => {
            options.onFinish?.({ stopReason: 'end', usage: { inputTokens: 10, outputTokens: 3, cachedInputTokens: 6 } });
            return { content: 'ok', latency: 1, engine: 'wasm' as Engine };
        });
        const response = await engine.generate('x');
        expect(response.usage).toEqual({ inputTokens: 10, outputTokens: 3, cachedInputTokens: 6 });
        const window = engine.getContextWindow();
        expect(window).toBeGreaterThan(0);
        expect(engine.getState().lastTurn).toMatchObject({ stopReason: 'end', context: { usedTokens: 13, contextWindow: window } });
        expect(engine.getUsage()).toMatchObject({ requests: 1, inputTokens: 10, outputTokens: 3, cachedInputTokens: 6, estimated: false });
    });

    it('lists the catalog\'s models on the device, nothing for an agent, and the key\'s models from the provider', async () => {
        const device = harness({ platform: 'node' }).engine;
        const models = await device.listModels();
        expect(models.length).toBeGreaterThan(0);
        expect(models[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), contextWindow: expect.any(Number) });

        const agent = harness({ forceEngine: 'acp', agent: { name: 'x' } }).engine;
        expect(await agent.listModels()).toEqual([]);

        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'claude-x', display_name: 'Claude X', max_input_tokens: 500000 }] }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        try {
            const key = harness({ forceEngine: 'http-api', apiConfig: { provider: 'anthropic', apiKey: 'k', modelName: 'claude-x' } }).engine;
            expect(await key.listModels()).toEqual([{ id: 'claude-x', name: 'Claude X', contextWindow: 500000 }]);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('initialize({ forceEngine }) chooses the source that getSource(), the state and listModels() report', async () => {
        const { engine } = harness({ apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'gpt-x' } });
        expect(engine.getSource().kind).toBe('device');
        await engine.initialize({ forceEngine: 'http-api' });
        expect(engine.getSource()).toMatchObject({ kind: 'key', provider: 'openai', model: 'gpt-x' });
        expect(engine.getState().source).toMatchObject({ kind: 'key' });
        await engine.use({ kind: 'device' }, { load: false });
        expect(engine.getSource().kind).toBe('device');
    });

    it('a conversation keeps the turns, tracks the context and trims the oldest turns to fit', async () => {
        const { engine } = harness({ forceEngine: 'wasm' });
        const chat = engine.conversation({ systemPrompt: 'Be brief.', contextWindow: 1100 });
        const statuses: number[] = [];
        chat.subscribe(status => statuses.push(status.messages));
        await chat.send('first');
        const reply = await chat.send('second');
        expect(reply.content).toBe('asecond');
        expect(chat.messages.map(m => m.content)).toEqual(['first', 'afirst', 'second', 'asecond']);
        const context = chat.getContext();
        expect(context).toMatchObject({ messages: 4, contextWindow: 1100, estimated: true, trimmedMessages: 0 });
        expect(context.totals.requests).toBe(2);
        expect(context.fraction).toBeGreaterThan(0);
        expect(statuses).toEqual([2, 4]);

        // A long turn no longer fits next to the history: the oldest pairs go (1024 tokens are kept for the reply).
        await chat.send('y'.repeat(240));
        expect(chat.getContext().trimmedMessages).toBe(4);
        expect(chat.messages[0].content).toBe('y'.repeat(240));

        expect(chat.toJSON()).toEqual({ systemPrompt: 'Be brief.', messages: chat.messages });
        chat.clear();
        expect(chat.getContext()).toMatchObject({ messages: 0, trimmedMessages: 0, totals: { requests: 0 } });
    });
});

describe('agent settings and context windows', () => {
    it('reads and changes a connected agent\'s settings, and says when there are none', async () => {
        const { engine, engines } = harness({ forceEngine: 'acp', agent: { name: 'x' } });
        await engine.initialize();
        expect(await engine.getAgentConfigOptions()).toEqual([]);
        await expect(engine.setAgentConfigOption('model', 'a')).rejects.toThrow('no agent settings');
        const options = [{ id: 'model', name: 'Model', category: 'model', type: 'select' as const, currentValue: 'a', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] }];
        Object.assign(engines[0], {
            getConfigOptions: vi.fn(async () => options),
            setConfigOption: vi.fn(async () => [{ ...options[0], currentValue: 'b' }]),
            listModels: vi.fn(async () => [{ id: 'a', name: 'A' }]),
        });
        expect(await engine.getAgentConfigOptions()).toEqual(options);
        expect((await engine.setAgentConfigOption('model', 'b'))[0].currentValue).toBe('b');
        expect(await engine.listModels()).toEqual([{ id: 'a', name: 'A' }]);
        // An agent's window is the one it reports.
        expect(engine.getContextWindow()).toBeUndefined();
        engines[0].generate.mockImplementation(async (_t: string, o: GenerateOptions) => {
            o.onFinish?.({ context: { usedTokens: 10, contextWindow: 5000 } });
            return { content: 'x', latency: 1, engine: 'acp' as Engine };
        });
        await engine.generate('x');
        expect(engine.getContextWindow()).toBe(5000);
    });

    it('keeps the stop reason and usage a response carries, and takes the WebLLM window', async () => {
        const { engine, engines } = harness({ forceEngine: 'wasm', streaming: false });
        await engine.initialize();
        engines[0].generate.mockResolvedValue({ content: 'x', latency: 1, engine: 'wasm' as Engine, stopReason: 'max_tokens', usage: { inputTokens: 5, outputTokens: 7 } });
        const onFinish = vi.fn();
        await engine.generate('x', { onFinish });
        expect(onFinish.mock.calls[0][0]).toMatchObject({ stopReason: 'max_tokens', usage: { inputTokens: 5, outputTokens: 7 } });
        expect(onFinish.mock.calls[0][0].estimated).toBeUndefined();

        const gpu = harness({ forceEngine: 'webgpu', webllmKvCache: { contextWindow: 8192 } }).engine;
        await gpu.initialize();
        expect(gpu.getContextWindow()).toBe(8192);
    });

    it('a key\'s context window comes from its model list', async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'claude-x', max_input_tokens: 300000 }] }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        try {
            const { engine, engines } = harness({ forceEngine: 'http-api', apiConfig: { provider: 'anthropic', apiKey: 'k', modelName: 'claude-x' } });
            await engine.initialize();
            Object.assign(engines[0], { listModels: vi.fn(async () => [{ id: 'claude-x', name: 'X', contextWindow: 300000 }]) });
            expect(engine.getContextWindow()).toBeUndefined();
            await engine.listModels();
            expect(engine.getContextWindow()).toBe(300000);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe('on-device context size and KV cache', () => {
    it('a requested context size replaces the tier\'s, up to the model\'s, with a warning above the tier', async () => {
        const { engine, engines } = harness({ forceEngine: 'wasm' });
        await engine.initialize({ dryRun: true });
        const tierWindow = engine.getResolvedConfig()!.maxContextWindow;
        const native = engine.getResolvedConfig()!.model.nativeContextWindow;

        await engine.use({ kind: 'device', contextWindow: tierWindow * 2, kvCacheDtype: 'q8_0' });
        const config = engine.getResolvedConfig()!;
        expect(config.maxContextWindow).toBe(Math.min(tierWindow * 2, native));
        if (tierWindow * 2 <= native) expect(config.warnings.some(w => w.includes('takes more memory'))).toBe(true);
        expect(engines.at(-1)!.initialize).toHaveBeenLastCalledWith(expect.objectContaining({ contextWindow: config.maxContextWindow, kvCacheDtype: 'q8_0' }));
        expect(engine.getSource()).toMatchObject({ kind: 'device', contextWindow: tierWindow * 2, kvCacheDtype: 'q8_0' });

        await engine.use({ kind: 'device', contextWindow: 512 });
        expect(engine.getResolvedConfig()!.maxContextWindow).toBe(512);
        expect(engine.getResolvedConfig()!.warnings.some(w => w.includes('takes more memory'))).toBe(false);
    });

    it('initialize({ contextWindow }) is reported as part of the device source', async () => {
        const { engine } = harness({ forceEngine: 'wasm' });
        await engine.initialize({ contextWindow: 1024, kvCacheDtype: 'q4_0' });
        expect(engine.getResolvedConfig()!.maxContextWindow).toBe(1024);
        expect(engine.getSource()).toMatchObject({ kind: 'device', contextWindow: 1024, kvCacheDtype: 'q4_0' });
    });
});

describe('the GPU is lost while the text model runs', () => {
    const lost = () => new Error("Failed to execute 'mapAsync' on 'GPUBuffer': A valid external Instance reference no longer exists.");

    it('recognises GPU losses and leaves other errors alone', () => {
        expect(isGpuFailure(lost())).toBe(true);
        expect(isGpuFailure(new Error('GPUDevice was lost: unknown'))).toBe(true);
        expect(isGpuFailure(new Error('failed to call OrtRun(). No cached or pending pipeline for deferred dispatch'))).toBe(true);
        expect(isGpuFailure(new Error('Prompt tokens exceed context window size'))).toBe(false);
        expect(isGpuFailure('network error')).toBe(false);
    });

    it('loads the model again and answers, then moves to the CPU after a second loss', async () => {
        const { engine, engines } = harness({ profile: gpu8, streaming: false });
        await engine.initialize();
        expect(engine.getResolvedConfig()!.engine).toBe('webgpu');
        engines[0].generate.mockRejectedValueOnce(lost());
        expect((await engine.generate('hi')).content).toBe('echo:hi');
        expect(engines).toHaveLength(2);
        expect(engines[0].dispose).toHaveBeenCalled();
        expect(engine.getResolvedConfig()).toMatchObject({ engine: 'webgpu' });
        expect(engine.getResolvedConfig()!.warnings.join(' ')).toMatch(/The GPU was reset .*loaded again/);

        engines[1].generate.mockRejectedValueOnce(lost());
        expect((await engine.generate('again')).content).toBe('echo:again');
        expect(engine.getResolvedConfig()!.engine).toBe('wasm');
        expect(engine.getResolvedConfig()!.warnings.join(' ')).toMatch(/using the CPU \(WASM\) from now on/);
        // It stays on the CPU, also after loading again.
        await engine.use({ kind: 'device' });
        expect(engine.getResolvedConfig()!.engine).toBe('wasm');
    });

    it('a stream retries when nothing was shown yet, and says to send again when the reply was cut off', async () => {
        const { engine, engines } = harness({ profile: gpu8 });
        await engine.initialize();
        (engines[0] as any).generateStream = async function* () { throw lost(); };
        const chunks: string[] = [];
        for await (const chunk of engine.generateStream('hi')) chunks.push(chunk);
        expect(chunks).toEqual(['a', 'hi']);
        expect(engines).toHaveLength(2);

        (engines[1] as any).generateStream = async function* () { yield 'par'; throw lost(); };
        const partial: string[] = [];
        await expect((async () => { for await (const chunk of engine.generateStream('x')) partial.push(chunk); })()).rejects.toBeInstanceOf(GpuResetError);
        expect(partial).toEqual(['par']);
        expect(engine.getResolvedConfig()!.engine).toBe('wasm');
        expect(engine.getState().status).toBe('ready');
    });

    it('passes other errors, cancelled requests and CPU engines through untouched', async () => {
        const { engine, engines } = harness({ profile: gpu8, streaming: false });
        await engine.initialize();
        engines[0].generate.mockRejectedValueOnce(new Error('Prompt tokens exceed context window size'));
        await expect(engine.generate('x')).rejects.toThrow('context window');
        const controller = new AbortController();
        controller.abort();
        engines[0].generate.mockRejectedValueOnce(lost());
        await expect(engine.generate('x', { signal: controller.signal })).rejects.toThrow('mapAsync');
        expect(engines).toHaveLength(1);

        const cpu = harness({ forceEngine: 'wasm', streaming: false });
        await cpu.engine.initialize();
        cpu.engines[0].generate.mockRejectedValueOnce(lost());
        await expect(cpu.engine.generate('x')).rejects.toThrow('mapAsync');
        expect(cpu.engines).toHaveLength(1);
    });
});
