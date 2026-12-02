import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { ModelSpec } from './ModelRegistry.js';
import { GPU_DATABASE, lookupGpu } from './GpuDatabase.js';

// ============================================================================
// Browser Performance & Compatibility Estimator
//
// Implements the browser-specific formulas for determining whether a model
// can run and how fast it will be. Two paths are evaluated:
//
//   WebGPU (GPU):
//     VRAM Req ≈ (Params × quantBits/8) + (Context × KVCacheSize) + 1.2× Safety
//     Tokens/Sec ≈ (GPU Bandwidth GB/s) / ModelSize(GB) × WebGPU Efficiency(0.7–0.8)
//
//   WebAssembly (CPU):
//     RAM Req ≈ ModelSize(GB) + Browser Overhead (~2–3 GB)
//     Tokens/Sec ≈ (RAM Bandwidth GB/s) / ModelSize(GB) × WASM Efficiency(0.4–0.5)
//
// References:
//   [1] https://medium.com/@marcelo.emmerich/webgpu-bugs-are-holding-back-the-browser-ai-revolution-27d5f8c1dfca
//   [2] https://bentoml.com/llm/getting-started/calculating-gpu-memory-for-llms
//   [3] https://bigdataboutique.com/blog/how-to-run-llms-locally-a-practical-guide-for-developers
//   [4] https://localllm.in/blog/interactive-vram-calculator
// ============================================================================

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

// ── Constants ────────────────────────────────────────────────────────────────

/** WebGPU command-translation overhead vs native (midpoint of 0.7–0.8) */
const WEBGPU_EFFICIENCY = 0.75;

/** WASM interpretation overhead vs native C++ (midpoint of 0.4–0.5) */
const WASM_EFFICIENCY = 0.45;

/** Native Node CPU overhead vs raw C++ (minimal bridging overhead) */
const NATIVE_CPU_EFFICIENCY = 0.85;

/** Browser/OS RAM overhead on the CPU path (midpoint of 2–3 GB) */
const BROWSER_CPU_OVERHEAD_GB = 2.5;

/** VRAM safety multiplier to prevent GPU OOM */
const VRAM_SAFETY_MULTIPLIER = 1.2;

/** WASM 32-bit hard cap — most browsers cannot exceed this per tab */
const DEFAULT_TAB_MEMORY_LIMIT_GB = 4.0;

/** Conservative default GPU bandwidth (typical integrated / low-end GPU) */
const DEFAULT_GPU_BANDWIDTH_GBS = 200;

/** Conservative default system RAM bandwidth (typical DDR4 dual-channel) */
const DEFAULT_RAM_BANDWIDTH_GBS = 30;

/** Share of multi-threaded WASM speed a single thread achieves. */
const SINGLE_THREAD_FACTOR = 0.35;

/** Smallest storage buffer binding WebLLM kernels work with (bytes). */
const MIN_STORAGE_BUFFER_BINDING_BYTES = 128 * 1024 * 1024;

/** Node.js + llama.cpp runtime overhead on top of weights and KV cache (GB). */
const NODE_OVERHEAD_GB = 0.3;

/**
 * KV cache size per token, per billion parameters, in bytes (f16 cache).
 * Real values for grouped-query-attention models: Llama-3.1-8B ≈ 128KB/token (16KB per B params),
 * Qwen2.5-1.5B ≈ 28KB/token (19KB per B), Qwen2.5-7B ≈ 56KB/token (7.5KB per B).
 * 16KB per billion parameters is a conservative middle estimate.
 */
const KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN = 16 * 1024; // bytes

// ── GPU Bandwidth Lookup ─────────────────────────────────────────────────────
// Known GPUs live in GpuDatabase.ts (bandwidth, VRAM, integrated vs discrete).

const GPU_BANDWIDTH_TABLE: Record<string, number> = Object.fromEntries(
    Object.entries(GPU_DATABASE).map(([key, spec]) => [key, spec.bandwidthGBs])
);

function lookupGpuBandwidth(description: string): number | undefined {
    return lookupGpu(description)?.bandwidthGBs;
}

/**
 * Estimate system RAM bandwidth based on total memory.
 * Heuristic: ≤4GB → mobile LPDDR4 ~15 GB/s, ≤16GB → DDR4 ~30 GB/s, >16GB → DDR5 ~50 GB/s.
 */
function estimateRamBandwidth(memoryGB: number): number {
    if (memoryGB <= 4) return 15;   // LPDDR4 / mobile
    if (memoryGB <= 16) return 30;  // DDR4 dual-channel
    return 50;                       // DDR5 / high-end
}

// ── Main Estimator ───────────────────────────────────────────────────────────

export class PerformanceEstimator {

    // ── Compatibility Formula ────────────────────────────────────────────
    //
    // With GPU (WebGPU):
    //   VRAM Req ≈ (Params_B × 10⁹ × quantBits / 8) / 10⁹   [GB for weights]
    //            + (contextTokens × KV_bytes_per_token) / 10⁹  [GB for KV cache]
    //            × 1.2  [safety overhead]
    //
    //   Browser catch: even if GPU has enough VRAM, the browser tab has a
    //   maximum buffer allocation limit (typically ≤ 4GB WASM, though WebGPU
    //   buffer limits come from maxStorageBufferBindingSize).
    //
    // Without GPU (WASM/CPU):
    //   RAM Req ≈ modelSizeGB + Browser/OS overhead (~2.5 GB)
    //
    //   Browser catch: if total RAM required exceeds available, tab OOM crashes.

    /**
     * Check whether a model can run within browser constraints.
     */
    static checkCompatibility(
        model: ModelSpec,
        profile: DeviceProfile,
        contextWindow: number
    ): { canRun: boolean; effectiveMemoryRequiredGB: number; reason?: string } {

        const hasGPU = profile.capabilities.hasWebGPU;

        if (hasGPU) {
            return this.checkGpuCompatibility(model, profile, contextWindow);
        }
        return this.checkCpuCompatibility(model, profile, contextWindow);
    }

    private static checkGpuCompatibility(
        model: ModelSpec,
        profile: DeviceProfile,
        contextWindow: number
    ): { canRun: boolean; effectiveMemoryRequiredGB: number; reason?: string } {

        // Weight memory: Params × quantBits / 8 (in GB)
        const weightMemoryGB = (model.parametersBillion * 1e9 * model.quantizationBits / 8) / 1e9;

        // KV cache memory for the requested context window
        const kvCacheBytesPerToken = KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN * model.parametersBillion;
        const kvCacheGB = (contextWindow * kvCacheBytesPerToken) / 1e9;

        // Total with safety overhead
        const totalVramRequired = (weightMemoryGB + kvCacheGB) * VRAM_SAFETY_MULTIPLIER;

        // Check 1: available VRAM (if known)
        const availableVram = profile.vramGB ?? profile.memoryGB; // unified memory fallback
        if (totalVramRequired > availableVram) {
            return {
                canRun: false,
                effectiveMemoryRequiredGB: totalVramRequired,
                reason: `Model requires ${totalVramRequired.toFixed(2)}GB VRAM but only ${availableVram.toFixed(1)}GB available`
            };
        }

        // Check 2: browser tab memory limit
        const tabLimit = profile.browserTabMemoryLimitGB ?? DEFAULT_TAB_MEMORY_LIMIT_GB;
        if (totalVramRequired > tabLimit) {
            return {
                canRun: false,
                effectiveMemoryRequiredGB: totalVramRequired,
                reason: `Model requires ${totalVramRequired.toFixed(2)}GB but browser tab limit is ${tabLimit}GB`
            };
        }

        // Check 3: maxStorageBufferBindingSize (WebGPU specific).
        // Weights are sharded into many small buffers, so the whole model never has to fit one
        // binding. MLC kernels do need at least ~128MB per binding (WebLLM's "low resource" floor).
        const maxBinding = profile.capabilities.maxStorageBufferBindingSize;
        if (maxBinding !== undefined && maxBinding < MIN_STORAGE_BUFFER_BINDING_BYTES) {
            return {
                canRun: false,
                effectiveMemoryRequiredGB: totalVramRequired,
                reason: `WebGPU maxStorageBufferBindingSize (${Math.round(maxBinding / (1024 * 1024))}MB) is below the 128MB minimum required by WebLLM kernels`
            };
        }

        return { canRun: true, effectiveMemoryRequiredGB: totalVramRequired };
    }

    private static checkCpuCompatibility(
        model: ModelSpec,
        profile: DeviceProfile,
        contextWindow: number
    ): { canRun: boolean; effectiveMemoryRequiredGB: number; reason?: string } {

        // RAM Req ≈ Model Size (GB) + KV cache + OS/Browser overhead. The overhead is ~2.5GB on
        // desktops but scales down on low-memory phones (it cannot exceed half the device's RAM).
        const overheadGB = Math.min(BROWSER_CPU_OVERHEAD_GB, profile.memoryGB * 0.5);
        const kvCacheGB = (contextWindow * KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN * model.parametersBillion) / 1e9;
        const totalRamRequired = model.modelSizeGB + kvCacheGB + overheadGB;

        // Available = total system memory
        const available = profile.memoryGB;

        if (totalRamRequired > available) {
            return {
                canRun: false,
                effectiveMemoryRequiredGB: totalRamRequired,
                reason: `Model + browser overhead requires ${totalRamRequired.toFixed(2)}GB RAM but system has ${available.toFixed(1)}GB`
            };
        }

        // Browser tab cap
        const tabLimit = profile.browserTabMemoryLimitGB ?? DEFAULT_TAB_MEMORY_LIMIT_GB;
        if (model.modelSizeGB > tabLimit) {
            return {
                canRun: false,
                effectiveMemoryRequiredGB: totalRamRequired,
                reason: `Model size ${model.modelSizeGB}GB exceeds browser tab memory limit (${tabLimit}GB)`
            };
        }

        return { canRun: true, effectiveMemoryRequiredGB: totalRamRequired };
    }

    // ── Speed Formula ────────────────────────────────────────────────────
    //
    // With GPU (WebGPU):
    //   Tokens/Sec ≈ (GPU Memory Bandwidth GB/s) / ModelSize(GB) × 0.75
    //
    // Without GPU (WASM/CPU):
    //   Tokens/Sec ≈ (RAM Bandwidth GB/s) / ModelSize(GB) × 0.45

    /**
     * Estimate tokens per second for a model on a given device.
     */
    static estimateTokensPerSec(model: ModelSpec, profile: DeviceProfile): number {
        const hasGPU = profile.capabilities.hasWebGPU;

        if (hasGPU) {
            const gpuBandwidth = profile.gpuMemoryBandwidthGBs ?? DEFAULT_GPU_BANDWIDTH_GBS;
            // Guard against division by zero
            const modelSize = Math.max(model.modelSizeGB, 0.01);
            return (gpuBandwidth / modelSize) * WEBGPU_EFFICIENCY;
        } else {
            const ramBandwidth = profile.ramBandwidthGBs ?? estimateRamBandwidth(profile.memoryGB);
            const modelSize = Math.max(model.modelSizeGB, 0.01);
            // Without WASM threads (no cross-origin isolation) one core cannot saturate memory bandwidth.
            const threads = profile.capabilities.hasWasmThreads ?? profile.capabilities.hasSharedArrayBuffer;
            return (ramBandwidth / modelSize) * WASM_EFFICIENCY * (threads ? 1 : SINGLE_THREAD_FACTOR);
        }
    }

    // ── Combined Assessment ──────────────────────────────────────────────

    /**
     * Full performance + compatibility assessment for a model on a device.
     */
    static assess(
        model: ModelSpec,
        profile: DeviceProfile,
        contextWindow: number
    ): PerformanceEstimate {

        const computePath: 'webgpu' | 'wasm-cpu' = profile.capabilities.hasWebGPU ? 'webgpu' : 'wasm-cpu';
        const compatibility = this.checkCompatibility(model, profile, contextWindow);
        const estimatedTokensPerSec = this.estimateTokensPerSec(model, profile);

        return {
            estimatedTokensPerSec: Math.round(estimatedTokensPerSec * 10) / 10, // 1 decimal
            canRun: compatibility.canRun,
            incompatibilityReason: compatibility.reason,
            computePath,
            effectiveMemoryRequiredGB: Math.round(compatibility.effectiveMemoryRequiredGB * 100) / 100
        };
    }

    /**
     * Full performance + compatibility assessment for a model on a Node.js device.
     */
    static assessNode(
        model: ModelSpec,
        profile: DeviceProfile,
        contextWindow: number = model.contextWindow,
    ): PerformanceEstimate {
        // Weights + KV cache + runtime overhead must fit in the (container-aware) memory limit.
        const kvCacheGB = (contextWindow * KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN * model.parametersBillion) / 1e9;
        const totalRamRequired = model.modelSizeGB + kvCacheGB + NODE_OVERHEAD_GB;

        let canRun = true;
        let reason: string | undefined;
        if (totalRamRequired > profile.memoryGB) {
            canRun = false;
            reason = `Model requires ${totalRamRequired.toFixed(2)}GB RAM but only ${profile.memoryGB.toFixed(1)}GB is available`;
        }

        const ramBandwidth = profile.ramBandwidthGBs ?? estimateRamBandwidth(profile.memoryGB);
        const modelSize = Math.max(model.modelSizeGB, 0.01);
        const estimatedTokensPerSec = (ramBandwidth / modelSize) * NATIVE_CPU_EFFICIENCY;

        return {
            estimatedTokensPerSec: Math.round(estimatedTokensPerSec * 10) / 10,
            canRun,
            incompatibilityReason: reason,
            computePath: 'native-cpu',
            effectiveMemoryRequiredGB: Math.round(totalRamRequired * 100) / 100
        };
    }

    // ── GPU Bandwidth Utilities ──────────────────────────────────────────

    /**
     * Attempt to estimate GPU memory bandwidth from a WebGPU adapter description string.
     * Falls back to the conservative default if the GPU is not in the lookup table.
     */
    static estimateGpuBandwidth(adapterDescription?: string): number {
        if (adapterDescription) {
            const matched = lookupGpuBandwidth(adapterDescription);
            if (matched) return matched;
        }
        return DEFAULT_GPU_BANDWIDTH_GBS;
    }

    /**
     * Estimate system RAM bandwidth from total memory using heuristics.
     */
    static estimateRamBandwidth(memoryGB: number): number {
        return estimateRamBandwidth(memoryGB);
    }

    // ── Constants (exposed for testing / documentation) ──────────────────

    static readonly WEBGPU_EFFICIENCY = WEBGPU_EFFICIENCY;
    static readonly WASM_EFFICIENCY = WASM_EFFICIENCY;
    static readonly NATIVE_CPU_EFFICIENCY = NATIVE_CPU_EFFICIENCY;
    static readonly BROWSER_CPU_OVERHEAD_GB = BROWSER_CPU_OVERHEAD_GB;
    static readonly VRAM_SAFETY_MULTIPLIER = VRAM_SAFETY_MULTIPLIER;
    static readonly DEFAULT_TAB_MEMORY_LIMIT_GB = DEFAULT_TAB_MEMORY_LIMIT_GB;
    static readonly DEFAULT_GPU_BANDWIDTH_GBS = DEFAULT_GPU_BANDWIDTH_GBS;
    static readonly DEFAULT_RAM_BANDWIDTH_GBS = DEFAULT_RAM_BANDWIDTH_GBS;
    static readonly NODE_OVERHEAD_GB = NODE_OVERHEAD_GB;
    static readonly SINGLE_THREAD_FACTOR = SINGLE_THREAD_FACTOR;
    static readonly KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN = KV_CACHE_BYTES_PER_BILLION_PARAMS_PER_TOKEN;
    static readonly MIN_STORAGE_BUFFER_BINDING_BYTES = MIN_STORAGE_BUFFER_BINDING_BYTES;
    static readonly GPU_BANDWIDTH_TABLE = GPU_BANDWIDTH_TABLE;
}
