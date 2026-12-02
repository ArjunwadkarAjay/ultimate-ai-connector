import { describe, expect, it } from 'vitest';
import { SmartRouter, HIGH_END_GPU_BANDWIDTH_GBS } from '../../src/utils/SmartRouter.js';
import { DeviceProfile } from '../../src/utils/AbstractCapabilitiesDetector.js';
import { DEFAULT_MODEL_CATALOG, ModelCatalog } from '../../src/catalog/ModelCatalog.js';

const cpu = (memoryGB: number, extra: Partial<DeviceProfile> = {}): DeviceProfile => ({
    memoryGB,
    logicalCores: 8,
    capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true },
    ...extra,
});
const gpu = (memoryGB: number, extra: Partial<DeviceProfile> = {}): DeviceProfile => ({
    ...cpu(memoryGB),
    capabilities: { hasWebGPU: true, hasWasmSIMD: true, hasSharedArrayBuffer: true, maxStorageBufferBindingSize: 2 ** 31 },
    gpuMemoryBandwidthGBs: 200,
    ...extra,
});

describe('SmartRouter.selectTier', () => {
    it('uses memory only on CPU-only browsers (max tier 2)', () => {
        expect(SmartRouter.selectTier(cpu(2))).toBe(0);
        expect(SmartRouter.selectTier(cpu(4))).toBe(1);
        expect(SmartRouter.selectTier(cpu(8))).toBe(2);
    });

    it('lets WebGPU lift an 8GB browser to tier 3, or 4 with a high-end GPU', () => {
        expect(SmartRouter.selectTier(gpu(8))).toBe(3);
        expect(SmartRouter.selectTier(gpu(8, { gpuMemoryBandwidthGBs: HIGH_END_GPU_BANDWIDTH_GBS }))).toBe(4);
        expect(SmartRouter.selectTier(gpu(8, { gpuMemoryBandwidthGBs: undefined, vramGB: 12 }))).toBe(4);
        expect(SmartRouter.selectTier(gpu(8, { gpuMemoryBandwidthGBs: undefined }))).toBe(3);
    });

    it('does not lift low-memory WebGPU browsers', () => {
        expect(SmartRouter.selectTier(gpu(4))).toBe(1);
        expect(SmartRouter.selectTier(gpu(7, { usableMemoryGB: 5.25 }))).toBe(2);
    });

    it('uses usableMemoryGB when provided and the node thresholds on node', () => {
        expect(SmartRouter.selectTier(cpu(64, { usableMemoryGB: 1 }), 'node')).toBe(0);
        expect(SmartRouter.selectTier(cpu(16), 'node')).toBe(4);
        expect(SmartRouter.selectTier(gpu(16), 'node')).toBe(4);
    });
});

describe('SmartRouter.selectBestConfiguration', () => {
    it('defaults to the browser platform and the bundled catalog', async () => {
        const config = await SmartRouter.selectBestConfiguration(cpu(8));
        expect(config).toMatchObject({ platform: 'browser', tier: 2, engine: 'wasm' });
        expect(config!.catalogModel.id).toBe('qwen2.5-1.5b-instruct');
        expect(config!.warnings).toEqual([]);
        expect(config!.performanceEstimate.canRun).toBe(true);
        expect(config!.estimatedTokensPerSec).toBeGreaterThan(0);
    });

    it('caps the context window by tier and by the model', async () => {
        const phone = await SmartRouter.selectBestConfiguration(cpu(2));
        expect(phone!.maxContextWindow).toBe(2048);
        const server = await SmartRouter.selectBestConfiguration(cpu(16), { platform: 'node' });
        expect(server!.maxContextWindow).toBe(8192);
        const phiNode = await SmartRouter.selectBestConfiguration(cpu(16), { platform: 'node', preferredFamily: 'phi' });
        expect(phiNode!.maxContextWindow).toBe(4096);
    });

    it('uses WebGPU with the MLC build when the device supports it', async () => {
        const config = await SmartRouter.selectBestConfiguration(gpu(8));
        expect(config).toMatchObject({ engine: 'webgpu', tier: 3 });
        expect(config!.catalogModel.mlc!.modelId).toBe('Llama-3.2-3B-Instruct-q4f16_1-MLC');
        expect(config!.performanceEstimate.computePath).toBe('webgpu');
    });

    it('falls back to CPU when WebGPU cannot fit any model', async () => {
        const broken = gpu(8, { capabilities: { hasWebGPU: true, hasWasmSIMD: true, hasSharedArrayBuffer: true, maxStorageBufferBindingSize: 1024 } });
        const config = await SmartRouter.selectBestConfiguration(broken);
        expect(config).toMatchObject({ engine: 'wasm', tier: 2 });
        expect(config!.warnings[0]).toMatch(/WebGPU is available but cannot fit/);
    });

    it('prioritizeSpeed always picks tier 0', async () => {
        const config = await SmartRouter.selectBestConfiguration(gpu(8, { gpuMemoryBandwidthGBs: 1000 }), { prioritizeSpeed: true });
        expect(config!.tier).toBe(0);
        expect(config!.catalogModel.id).toBe('smollm2-360m-instruct');
    });

    it("uses the family's lineup: one model per tier, nearest lower tier when a tier is left out", async () => {
        const config = await SmartRouter.selectBestConfiguration(cpu(8), { family: 'LLaMA' });
        expect(config!.tier).toBe(2);
        expect(config!.catalogModel.id).toBe('llama-3.2-1b-instruct'); // llama lineup: 1 → 1B, 3 → 3B
        expect(config!.modelSearch.family).toBe('llama');
        expect(config!.warnings).toEqual([]);
        const gpuConfig = await SmartRouter.selectBestConfiguration(gpu(8), { family: 'llama' });
        expect(gpuConfig!.catalogModel.id).toBe('llama-3.2-3b-instruct');
        expect((await SmartRouter.selectBestConfiguration(cpu(8), { preferredFamily: 'qwen' }))!.catalogModel.id).toBe('qwen2.5-1.5b-instruct');
    });

    it('falls back to the default lineup, with a warning, when the family has no model for the tier', async () => {
        const config = await SmartRouter.selectBestConfiguration(cpu(8), { family: 'phi' });
        expect(config!.catalogModel.id).toBe('qwen2.5-1.5b-instruct');
        expect(config!.warnings).toContain('No phi model fits this device (tier 2); using Qwen2.5 1.5B Instruct from the default lineup.');
        const rtx = await SmartRouter.selectBestConfiguration(gpu(8, { gpu: { description: 'NVIDIA GeForce RTX 4090', vendor: 'nvidia', integrated: false, hasF16: true } as any, vramGB: 24 }), { family: 'phi' });
        expect(rtx!.catalogModel.id).toBe('phi-3.5-mini-instruct');
    });

    it('derives a lineup from model families when a custom catalog has no family lineups', async () => {
        const catalog: ModelCatalog = JSON.parse(JSON.stringify(DEFAULT_MODEL_CATALOG));
        delete catalog.families;
        const config = await SmartRouter.selectBestConfiguration(cpu(8), { family: 'smollm', catalog });
        expect(config!.catalogModel.id).toBe('smollm2-1.7b-instruct');
    });

    it('rejects a family that is not in the catalog, listing the ones that are', async () => {
        await expect(SmartRouter.selectBestConfiguration(cpu(8), { family: 'nonexistent' })).rejects.toThrow('Unknown model family "nonexistent". Available: llama, phi, qwen, smollm');
    });

    it('uses the smallest model with a warning when nothing fits', async () => {
        const config = await SmartRouter.selectBestConfiguration(cpu(0.25), { platform: 'node' });
        expect(config!.catalogModel.id).toBe('smollm2-135m-instruct');
        expect(config!.performanceEstimate.canRun).toBe(false);
        expect(config!.warnings[0]).toMatch(/No catalog model passed the memory check/);
    });

    it("walks down to the lower tiers' models when the tier's model is too large", async () => {
        const config = await SmartRouter.selectBestConfiguration(cpu(6), { platform: 'node' });
        expect(config!.tier).toBe(3);
        expect(config!.catalogModel.id).toBe('llama-3.2-3b-instruct');
        expect(config!.candidates.map(c => c.id).slice(0, 2)).toEqual(['qwen2.5-7b-instruct', 'llama-3.2-3b-instruct']);
    });

    it('honours a forced engine', async () => {
        const config = await SmartRouter.selectBestConfiguration(gpu(8), { engine: 'wasm' });
        expect(config).toMatchObject({ engine: 'wasm', tier: 3 });
        expect(config!.performanceEstimate.computePath).toBe('wasm-cpu');
        const node = await SmartRouter.selectBestConfiguration(cpu(16), { platform: 'node', engine: 'node-rwkv' });
        expect(node!.engine).toBe('node-rwkv');
        expect(node!.performanceEstimate.computePath).toBe('native-cpu');
    });

    it('skips models without the artifact the engine needs', async () => {
        const catalog: ModelCatalog = JSON.parse(JSON.stringify(DEFAULT_MODEL_CATALOG));
        catalog.models.forEach(model => delete model.mlc);
        const config = await SmartRouter.selectBestConfiguration(gpu(8), { catalog });
        expect(config!.engine).toBe('wasm');

        const forcedGpu = await SmartRouter.selectBestConfiguration(gpu(8), { catalog, engine: 'webgpu' });
        expect(forcedGpu).toBeNull();
    });

    it("lists the tier's model, then each lower tier's model, then smaller catalog models", () => {
        const ids = SmartRouter.candidatesFor(DEFAULT_MODEL_CATALOG, 'browser', 2).map(model => model.id);
        expect(ids).toEqual(['qwen2.5-1.5b-instruct', 'qwen2.5-0.5b-instruct', 'smollm2-360m-instruct', 'smollm2-135m-instruct']);
        expect(SmartRouter.candidatesFor(DEFAULT_MODEL_CATALOG, 'browser', 4, 'llama').map(model => model.id))
            .toEqual(['llama-3.2-3b-instruct', 'llama-3.2-1b-instruct', 'phi-3.5-mini-instruct', 'qwen2.5-1.5b-instruct', 'qwen2.5-0.5b-instruct', 'smollm2-360m-instruct', 'smollm2-135m-instruct']);
    });

    it('tolerates tier entries that reference missing models', () => {
        const catalog: ModelCatalog = JSON.parse(JSON.stringify(DEFAULT_MODEL_CATALOG));
        catalog.tiers.browser[1] = 'ghost';
        expect(SmartRouter.candidatesFor(catalog, 'browser', 1).map(m => m.id)).toEqual(['smollm2-360m-instruct', 'smollm2-135m-instruct']);
        catalog.tiers.browser[0] = 'ghost';
        expect(SmartRouter.candidatesFor(catalog, 'browser', 0)).toEqual([]);
    });
});
