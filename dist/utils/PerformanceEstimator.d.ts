import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { ModelSpec } from './ModelRegistry.js';
/**
 * Full performance assessment result for a model + device combination.
 */
export interface PerformanceEstimate {
    /** Estimated tokens per second for this model on this device */
    estimatedTokensPerSec: number;
    /** Whether the model can run without OOM in this browser environment */
    canRun: boolean;
    /** Human-readable reason if canRun is false */
    incompatibilityReason?: string;
    /** Which compute path is used */
    computePath: 'webgpu' | 'wasm-cpu' | 'native-cpu';
    /** Effective VRAM/RAM required including all overhead (GB) */
    effectiveMemoryRequiredGB: number;
}
export declare class PerformanceEstimator {
    /**
     * Check whether a model can run within browser constraints.
     */
    static checkCompatibility(model: ModelSpec, profile: DeviceProfile, contextWindow: number): {
        canRun: boolean;
        effectiveMemoryRequiredGB: number;
        reason?: string;
    };
    private static checkGpuCompatibility;
    private static checkCpuCompatibility;
    /**
     * Estimate tokens per second for a model on a given device.
     */
    static estimateTokensPerSec(model: ModelSpec, profile: DeviceProfile): number;
    /**
     * Full performance + compatibility assessment for a model on a device.
     */
    static assess(model: ModelSpec, profile: DeviceProfile, contextWindow: number): PerformanceEstimate;
    /**
     * Full performance + compatibility assessment for a model on a Node.js device.
     */
    static assessNode(model: ModelSpec, profile: DeviceProfile, contextWindow?: number): PerformanceEstimate;
    /**
     * Attempt to estimate GPU memory bandwidth from a WebGPU adapter description string.
     * Falls back to the conservative default if the GPU is not in the lookup table.
     */
    static estimateGpuBandwidth(adapterDescription?: string): number;
    /**
     * Estimate system RAM bandwidth from total memory using heuristics.
     */
    static estimateRamBandwidth(memoryGB: number): number;
    static readonly WEBGPU_EFFICIENCY = 0.75;
    static readonly WASM_EFFICIENCY = 0.45;
    static readonly NATIVE_CPU_EFFICIENCY = 0.85;
    static readonly BROWSER_CPU_OVERHEAD_GB = 2.5;
    static readonly VRAM_SAFETY_MULTIPLIER = 1.2;
    static readonly DEFAULT_TAB_MEMORY_LIMIT_GB = 4;
    static readonly DEFAULT_GPU_BANDWIDTH_GBS = 200;
    static readonly DEFAULT_RAM_BANDWIDTH_GBS = 30;
    static readonly NODE_OVERHEAD_GB = 0.3;
    static readonly SINGLE_THREAD_FACTOR = 0.35;
    static readonly KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN: number;
    static readonly MIN_STORAGE_BUFFER_BINDING_BYTES: number;
    static readonly GPU_BANDWIDTH_TABLE: Record<string, number>;
}
