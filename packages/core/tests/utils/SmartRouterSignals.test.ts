import { describe, expect, it } from 'vitest';
import { SmartRouter, MOBILE_MAX_TIER, DEFAULT_MIN_TOKENS_PER_SECOND } from '../../src/utils/SmartRouter.js';
import { DeviceProfile } from '../../src/utils/AbstractCapabilitiesDetector.js';

const base = (extra: Partial<DeviceProfile> = {}): DeviceProfile => ({
    memoryGB: 8,
    logicalCores: 8,
    capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true, hasWasmThreads: true },
    ...extra,
});
const gpu = (extra: Partial<DeviceProfile> = {}, hasF16 = true): DeviceProfile => base({
    capabilities: { hasWebGPU: true, hasWasmSIMD: true, hasSharedArrayBuffer: true, maxStorageBufferBindingSize: 2 ** 31, webgpuFeatures: hasF16 ? ['shader-f16'] : [] },
    gpuMemoryBandwidthGBs: 300,
    gpu: { isFallbackAdapter: false, hasF16, description: 'Test GPU', integrated: true },
    ...extra,
});

describe('tier decision signals', () => {
    it('explains each step', () => {
        const { tier, reasons } = SmartRouter.decideTier(gpu());
        expect(tier).toBe(3);
        expect(reasons[0]).toMatch(/6\.0GB usable memory → tier 2/);
        expect(reasons[1]).toMatch(/WebGPU \(Test GPU, ~300GB\/s\) → tier 3/);
    });

    it('never lifts a CPU-only browser past tier 2, even when it reports lots of memory', () => {
        const big = base({ memoryGB: 16 });
        const decision = SmartRouter.decideTier(big);
        expect(decision.tier).toBe(2);
        expect(decision.reasons.join()).toMatch(/capped at tier 2 in browsers/);
        expect(SmartRouter.decideTier(gpu({ memoryGB: 16, gpuMemoryBandwidthGBs: 1000 })).tier).toBe(4);
        expect(SmartRouter.selectTier(base({ memoryGB: 16 }), 'node')).toBe(4);
    });

    it('caps phones and tablets', () => {
        const phone = gpu({ gpuMemoryBandwidthGBs: 1000, browser: { name: 'chrome', os: 'android', mobile: true, crossOriginIsolated: true, memoryReported: true } });
        const decision = SmartRouter.decideTier(phone);
        expect(decision.tier).toBe(MOBILE_MAX_TIER);
        expect(decision.reasons.at(-1)).toMatch(/mobile device/);
    });

    it('mentions hidden memory and ignored software adapters', () => {
        const { reasons } = SmartRouter.decideTier(base({
            browser: { name: 'safari', os: 'macos', mobile: false, crossOriginIsolated: false, memoryReported: false },
            gpu: { isFallbackAdapter: true, hasF16: false, description: 'SwiftShader' },
        }));
        expect(reasons.join('\n')).toMatch(/hides device memory/);
        expect(reasons.join('\n')).toMatch(/software renderer \(SwiftShader\)/);
        expect(SmartRouter.decideTier(base({ gpu: { isFallbackAdapter: true, hasF16: false } })).reasons.join()).toMatch(/\(fallback\)/);
    });

    it('steps down on low battery unless disabled, and honours maxTier', () => {
        const low = gpu({ power: { charging: false, level: 0.1 } });
        expect(SmartRouter.selectTier(low)).toBe(2);
        expect(SmartRouter.selectTier(low, 'browser', { respectBattery: false })).toBe(3);
        expect(SmartRouter.selectTier(gpu({ power: { charging: true, level: 0.1 } }))).toBe(3);
        expect(SmartRouter.selectTier(base({ memoryGB: 1, power: { charging: false, level: 0.1 } }))).toBe(0);
        expect(SmartRouter.selectTier(gpu(), 'browser', { maxTier: 1 })).toBe(1);
        expect(SmartRouter.decideTier(gpu(), 'browser', { prioritizeSpeed: true })).toEqual({ tier: 0, reasons: ['prioritizeSpeed: always tier 0'] });
    });
});

describe('download limits', () => {
    it('derives limits from Save-Data and connection type', () => {
        expect(SmartRouter.downloadLimitGB(base())).toBeUndefined();
        expect(SmartRouter.downloadLimitGB(base({ network: { effectiveType: '4g' } }))).toBeUndefined();
        expect(SmartRouter.downloadLimitGB(base({ network: { saveData: true } }))).toBe(0.5);
        expect(SmartRouter.downloadLimitGB(base({ network: { effectiveType: '3g' } }))).toBe(1);
        expect(SmartRouter.downloadLimitGB(base({ network: { effectiveType: '2g' } }))).toBe(0.3);
        expect(SmartRouter.downloadLimitGB(base({ network: { effectiveType: 'slow-2g' } }))).toBe(0.3);
        expect(SmartRouter.downloadLimitGB(base({ network: { saveData: true } }), { respectDataSaver: false })).toBeUndefined();
        expect(SmartRouter.downloadLimitGB(base({ network: { saveData: true } }), { maxDownloadGB: 3 })).toBe(3);
    });

    it('treats the download cap as a soft preference', async () => {
        const config = await SmartRouter.selectBestConfiguration(base(), { maxDownloadGB: 0.01 });
        expect(config!.catalogModel.id).toBe('qwen2.5-1.5b-instruct');
        expect(config!.warnings[0]).toMatch(/No model met every preference/);
    });

    it('treats free storage as a hard limit', async () => {
        const config = await SmartRouter.selectBestConfiguration(base({ storage: { quotaGB: 0.1, usageGB: 0 } }));
        expect(config!.catalogModel.id).toBe('smollm2-135m-instruct');
        expect(config!.warnings[0]).toMatch(/exceeds free browser storage/);
        // Node is not limited by browser storage quotas.
        const node = await SmartRouter.selectBestConfiguration(base({ storage: { quotaGB: 0.1 } }), { platform: 'node' });
        expect(node!.catalogModel.id).toBe('qwen2.5-7b-instruct');
    });
});

describe('speed and GPU build selection', () => {
    it('skips models below the speed target', async () => {
        const slow = base({ ramBandwidthGBs: 6, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: false } });
        const config = await SmartRouter.selectBestConfiguration(slow);
        const rejected = config!.candidates.find(c => c.id === 'qwen2.5-1.5b-instruct')!;
        expect(rejected.rejectedBecause.join()).toMatch(new RegExp(`below the ${DEFAULT_MIN_TOKENS_PER_SECOND} tokens/s target`));
        expect(config!.estimatedTokensPerSec).toBeGreaterThanOrEqual(DEFAULT_MIN_TOKENS_PER_SECOND);
        const relaxed = await SmartRouter.selectBestConfiguration(slow, { minTokensPerSecond: 0 });
        expect(relaxed!.catalogModel.id).toBe('qwen2.5-1.5b-instruct');
    });

    it('single-threaded WASM is estimated slower than multi-threaded', async () => {
        const threaded = await SmartRouter.selectBestConfiguration(base(), { minTokensPerSecond: 0 });
        const single = await SmartRouter.selectBestConfiguration(base({ capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true, hasWasmThreads: false } }), { minTokensPerSecond: 0 });
        expect(single!.estimatedTokensPerSec).toBeLessThan(threaded!.estimatedTokensPerSec);
    });

    it('picks f16 or f32 WebLLM builds from the GPU features', async () => {
        expect((await SmartRouter.selectBestConfiguration(gpu()))!.mlcModelId).toBe('Llama-3.2-3B-Instruct-q4f16_1-MLC');
        expect((await SmartRouter.selectBestConfiguration(gpu({}, false)))!.mlcModelId).toBe('Llama-3.2-3B-Instruct-q4f32_1-MLC');
        const noInfo = gpu();
        delete noInfo.gpu;
        noInfo.capabilities.webgpuFeatures = [];
        expect((await SmartRouter.selectBestConfiguration(noInfo))!.mlcModelId).toMatch(/q4f32/);
    });

    it('rejects WebGPU builds that exceed discrete VRAM', async () => {
        const smallCard = gpu({ vramGB: 2, gpuMemoryBandwidthGBs: 200, gpu: { isFallbackAdapter: false, hasF16: true, integrated: false } });
        const config = await SmartRouter.selectBestConfiguration(smallCard);
        expect(config!.candidates[0].rejectedBecause.join('; ')).toMatch(/needs 2\.2GB GPU memory, budget 1\.8GB/);
        expect(config!.catalogModel.id).toBe('qwen2.5-1.5b-instruct');
    });

    it('uses WASM for models without a usable WebGPU build', async () => {
        const catalog = JSON.parse(JSON.stringify((await import('../../src/catalog/ModelCatalog.js')).DEFAULT_MODEL_CATALOG));
        for (const m of catalog.models) delete m.mlc.f32ModelId;
        const config = await SmartRouter.selectBestConfiguration(gpu({}, false), { catalog });
        expect(config!.engine).toBe('wasm');
        const forced = await SmartRouter.selectBestConfiguration(gpu({}, false), { catalog, engine: 'webgpu' });
        expect(forced).toBeNull();
    });

    it('reports every candidate with its verdict', async () => {
        const config = await SmartRouter.selectBestConfiguration(base({ storage: { quotaGB: 1, usageGB: 0.5 } }));
        expect(config!.candidates.filter(c => c.accepted)).toHaveLength(1);
        expect(config!.candidates[0]).toMatchObject({ id: 'qwen2.5-1.5b-instruct', accepted: false, engine: 'wasm', downloadGB: 1.12 });
        expect(config!.candidates[0].rejectedBecause[0]).toMatch(/exceeds free browser storage \(0\.40GB\)/);
    });
});
