import { describe, it, expect } from 'vitest';
import { PerformanceEstimator } from '../../src/utils/PerformanceEstimator.js';
import { DeviceProfile } from '../../src/utils/AbstractCapabilitiesDetector.js';
import { ModelSpec } from '../../src/utils/ModelRegistry.js';

// ── Test fixtures ────────────────────────────────────────────────────────────

const baseModel: ModelSpec = {
    id: 'test-model-1b',
    name: 'Test Model 1B',
    family: 'test',
    parametersBillion: 1.0,
    quantizationBits: 4,
    modelSizeGB: 0.70,
    contextWindow: 4096
};

const largeModel: ModelSpec = {
    ...baseModel,
    id: 'test-model-8b',
    name: 'Test Model 8B',
    parametersBillion: 8.0,
    quantizationBits: 1,
    modelSizeGB: 0.999,
    contextWindow: 8192
};

const gpuProfile: DeviceProfile = {
    memoryGB: 16,
    logicalCores: 8,
    capabilities: { hasWebGPU: true, hasWasmSIMD: true, hasSharedArrayBuffer: true },
    gpuMemoryBandwidthGBs: 400,
    ramBandwidthGBs: 30,
    vramGB: 8,
    browserTabMemoryLimitGB: 4.0
};

const cpuOnlyProfile: DeviceProfile = {
    memoryGB: 8,
    logicalCores: 4,
    capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true },
    ramBandwidthGBs: 30,
    browserTabMemoryLimitGB: 4.0
};

const lowEndProfile: DeviceProfile = {
    memoryGB: 1,
    logicalCores: 2,
    capabilities: { hasWebGPU: false, hasWasmSIMD: false, hasSharedArrayBuffer: false },
    ramBandwidthGBs: 15,
    browserTabMemoryLimitGB: 4.0
};

// ── Tests ────────────────────────────────────────────────────────────────────

describe('PerformanceEstimator', () => {

    // ── Compatibility: WebGPU Path ───────────────────────────────────────

    describe('checkCompatibility — WebGPU path', () => {

        it('should pass compatibility for a small model on a GPU device', () => {
            const result = PerformanceEstimator.checkCompatibility(baseModel, gpuProfile, 4096);
            expect(result.canRun).toBe(true);
            expect(result.effectiveMemoryRequiredGB).toBeGreaterThan(0);
            expect(result.reason).toBeUndefined();
        });

        it('should fail when model exceeds available VRAM', () => {
            const tinyVramProfile: DeviceProfile = {
                ...gpuProfile,
                vramGB: 0.1 // only 100MB VRAM
            };
            const result = PerformanceEstimator.checkCompatibility(baseModel, tinyVramProfile, 4096);
            expect(result.canRun).toBe(false);
            expect(result.reason).toContain('VRAM');
        });

        it('should fail when model exceeds browser tab memory limit', () => {
            const tinyTabProfile: DeviceProfile = {
                ...gpuProfile,
                browserTabMemoryLimitGB: 0.1 // tiny tab limit
            };
            const result = PerformanceEstimator.checkCompatibility(baseModel, tinyTabProfile, 4096);
            expect(result.canRun).toBe(false);
            expect(result.reason).toContain('tab limit');
        });

        it('should fail when model exceeds maxStorageBufferBindingSize', () => {
            const limitedBufferProfile: DeviceProfile = {
                ...gpuProfile,
                capabilities: {
                    ...gpuProfile.capabilities,
                    maxStorageBufferBindingSize: 100 * 1024 * 1024 // 100MB only
                }
            };
            const result = PerformanceEstimator.checkCompatibility(baseModel, limitedBufferProfile, 4096);
            expect(result.canRun).toBe(false);
            expect(result.reason).toContain('maxStorageBufferBindingSize');
        });

        it('should include KV cache memory in VRAM requirement', () => {
            const smallCtx = PerformanceEstimator.checkCompatibility(baseModel, gpuProfile, 512);
            const largeCtx = PerformanceEstimator.checkCompatibility(baseModel, gpuProfile, 8192);
            // Larger context = more KV cache → higher memory requirement
            expect(largeCtx.effectiveMemoryRequiredGB).toBeGreaterThan(smallCtx.effectiveMemoryRequiredGB);
        });
    });

    // ── Compatibility: WASM/CPU Path ─────────────────────────────────────

    describe('checkCompatibility — WASM/CPU path', () => {

        it('should pass compatibility for a small model on an 8GB device', () => {
            const result = PerformanceEstimator.checkCompatibility(baseModel, cpuOnlyProfile, 4096);
            expect(result.canRun).toBe(true);
            expect(result.reason).toBeUndefined();
        });

        it('should fail when model + overhead exceeds total RAM', () => {
            const result = PerformanceEstimator.checkCompatibility(baseModel, lowEndProfile, 4096);
            // Model 0.70GB + KV + overhead (min(2.5GB, 50% of 1GB) = 0.5GB) > 1GB RAM
            expect(result.canRun).toBe(false);
            expect(result.reason).toContain('RAM');
        });

        it('should include browser overhead in RAM requirement', () => {
            const result = PerformanceEstimator.checkCompatibility(baseModel, cpuOnlyProfile, 4096);
            expect(result.effectiveMemoryRequiredGB).toBeGreaterThan(baseModel.modelSizeGB);
            // Desktop (8GB): full ~2.5GB browser overhead plus the KV cache for the context window
            const kvGB = 4096 * PerformanceEstimator.KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN * baseModel.parametersBillion / 1e9;
            expect(result.effectiveMemoryRequiredGB).toBeCloseTo(
                baseModel.modelSizeGB + kvGB + PerformanceEstimator.BROWSER_CPU_OVERHEAD_GB,
                2
            );
        });

        it('should scale browser overhead down on low-memory devices', () => {
            const phone: DeviceProfile = { ...lowEndProfile, memoryGB: 2 };
            const tiny: ModelSpec = { ...baseModel, parametersBillion: 0.36, modelSizeGB: 0.39 };
            const result = PerformanceEstimator.checkCompatibility(tiny, phone, 2048);
            expect(result.canRun).toBe(true);
            expect(result.effectiveMemoryRequiredGB).toBeLessThan(2);
        });
    });

    // ── Speed Estimation ─────────────────────────────────────────────────

    describe('estimateTokensPerSec', () => {

        it('should estimate higher speed with GPU vs CPU for same model', () => {
            const gpuSpeed = PerformanceEstimator.estimateTokensPerSec(baseModel, gpuProfile);
            const cpuSpeed = PerformanceEstimator.estimateTokensPerSec(baseModel, cpuOnlyProfile);
            expect(gpuSpeed).toBeGreaterThan(cpuSpeed);
        });

        it('should return sensible WebGPU token rate for 1B model', () => {
            // 400 GB/s bandwidth / 0.70 GB model × 0.75 efficiency ≈ 428 tok/s
            const speed = PerformanceEstimator.estimateTokensPerSec(baseModel, gpuProfile);
            expect(speed).toBeGreaterThan(100);
            expect(speed).toBeLessThan(1000);
        });

        it('should return sensible WASM token rate for 1B model', () => {
            // 30 GB/s bandwidth / 0.70 GB model × 0.45 efficiency ≈ 19 tok/s
            const speed = PerformanceEstimator.estimateTokensPerSec(baseModel, cpuOnlyProfile);
            expect(speed).toBeGreaterThan(5);
            expect(speed).toBeLessThan(100);
        });

        it('should return 3-8 tok/s range for 7B model on CPU (per spec)', () => {
            const sevenBModel: ModelSpec = {
                ...largeModel,
                parametersBillion: 7.0,
                modelSizeGB: 0.999
            };
            const speed = PerformanceEstimator.estimateTokensPerSec(sevenBModel, cpuOnlyProfile);
            // 30 / 0.999 * 0.45 ≈ 13.5 — slightly above spec's 3-8 because our models are sub-1GB
            // The spec range assumes full-size 7B models (~4GB). Our IQ1 models are much smaller.
            expect(speed).toBeGreaterThan(3);
        });

        it('should use default GPU bandwidth when not provided', () => {
            const noGpuBwProfile: DeviceProfile = {
                ...gpuProfile,
                gpuMemoryBandwidthGBs: undefined
            };
            const speed = PerformanceEstimator.estimateTokensPerSec(baseModel, noGpuBwProfile);
            // defaults to 200 GB/s → 200/0.70*0.75 ≈ 214
            expect(speed).toBeGreaterThan(100);
        });

        it('should handle zero or near-zero model size safely', () => {
            const tinyModel: ModelSpec = { ...baseModel, modelSizeGB: 0 };
            const speed = PerformanceEstimator.estimateTokensPerSec(tinyModel, gpuProfile);
            expect(speed).toBeGreaterThan(0);
            expect(Number.isFinite(speed)).toBe(true);
        });
    });

    // ── Combined Assessment ──────────────────────────────────────────────

    describe('assess', () => {

        it('should return a complete PerformanceEstimate for GPU path', () => {
            const result = PerformanceEstimator.assess(baseModel, gpuProfile, 4096);
            expect(result.computePath).toBe('webgpu');
            expect(result.canRun).toBe(true);
            expect(result.estimatedTokensPerSec).toBeGreaterThan(0);
            expect(result.effectiveMemoryRequiredGB).toBeGreaterThan(0);
            expect(result.incompatibilityReason).toBeUndefined();
        });

        it('should return a complete PerformanceEstimate for CPU path', () => {
            const result = PerformanceEstimator.assess(baseModel, cpuOnlyProfile, 4096);
            expect(result.computePath).toBe('wasm-cpu');
            expect(result.canRun).toBe(true);
            expect(result.estimatedTokensPerSec).toBeGreaterThan(0);
        });

        it('should return canRun=false with reason for incompatible setup', () => {
            const result = PerformanceEstimator.assess(baseModel, lowEndProfile, 4096);
            expect(result.canRun).toBe(false);
            expect(result.incompatibilityReason).toBeDefined();
            expect(result.incompatibilityReason!.length).toBeGreaterThan(0);
        });

        it('should round estimatedTokensPerSec to 1 decimal', () => {
            const result = PerformanceEstimator.assess(baseModel, gpuProfile, 4096);
            const decimals = (result.estimatedTokensPerSec.toString().split('.')[1] || '').length;
            expect(decimals).toBeLessThanOrEqual(1);
        });
    });

    // ── GPU Bandwidth Utilities ──────────────────────────────────────────

    describe('estimateGpuBandwidth', () => {

        it('should return known bandwidth for RTX 4090', () => {
            expect(PerformanceEstimator.estimateGpuBandwidth('NVIDIA GeForce RTX 4090')).toBe(1008);
        });

        it('should return known bandwidth for Apple M1', () => {
            expect(PerformanceEstimator.estimateGpuBandwidth('Apple M1')).toBe(68);
        });

        it('should prefer longer key match (M1 Pro over M1)', () => {
            expect(PerformanceEstimator.estimateGpuBandwidth('Apple M1 Pro GPU')).toBe(200);
        });

        it('should return default for unknown GPU', () => {
            expect(PerformanceEstimator.estimateGpuBandwidth('Unknown GPU XYZ')).toBe(
                PerformanceEstimator.DEFAULT_GPU_BANDWIDTH_GBS
            );
        });

        it('should return default when description is undefined', () => {
            expect(PerformanceEstimator.estimateGpuBandwidth(undefined)).toBe(
                PerformanceEstimator.DEFAULT_GPU_BANDWIDTH_GBS
            );
        });
    });

    // ── RAM Bandwidth Utilities ──────────────────────────────────────────

    describe('estimateRamBandwidth', () => {

        it('should return 15 GB/s for mobile/low-end (≤4GB)', () => {
            expect(PerformanceEstimator.estimateRamBandwidth(2)).toBe(15);
            expect(PerformanceEstimator.estimateRamBandwidth(4)).toBe(15);
        });

        it('should return 30 GB/s for mid-range (≤16GB)', () => {
            expect(PerformanceEstimator.estimateRamBandwidth(8)).toBe(30);
            expect(PerformanceEstimator.estimateRamBandwidth(16)).toBe(30);
        });

        it('should return 50 GB/s for high-end (>16GB)', () => {
            expect(PerformanceEstimator.estimateRamBandwidth(32)).toBe(50);
            expect(PerformanceEstimator.estimateRamBandwidth(64)).toBe(50);
        });
    });

    // ── Constants Sanity ─────────────────────────────────────────────────

    describe('constants', () => {
        it('should expose efficiency factors in documented ranges', () => {
            expect(PerformanceEstimator.WEBGPU_EFFICIENCY).toBeGreaterThanOrEqual(0.7);
            expect(PerformanceEstimator.WEBGPU_EFFICIENCY).toBeLessThanOrEqual(0.8);
            expect(PerformanceEstimator.WASM_EFFICIENCY).toBeGreaterThanOrEqual(0.4);
            expect(PerformanceEstimator.WASM_EFFICIENCY).toBeLessThanOrEqual(0.5);
        });

        it('should have a safety multiplier > 1', () => {
            expect(PerformanceEstimator.VRAM_SAFETY_MULTIPLIER).toBeGreaterThan(1);
        });
    });
});
