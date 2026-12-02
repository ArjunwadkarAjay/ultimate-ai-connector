export interface EngineCapabilities {
    hasWebGPU: boolean;
    hasWasmSIMD: boolean;
    hasSharedArrayBuffer: boolean;
    /** WebAssembly threads usable (SharedArrayBuffer + cross-origin isolation). Defaults to hasSharedArrayBuffer. */
    hasWasmThreads?: boolean;
    /** WebAssembly memory64 (lets WASM address more than 4GB). */
    hasWasmMemory64?: boolean;
    /** WebNN API present (NPU/GPU acceleration for ONNX task models). */
    hasWebNN?: boolean;
    webgpuFeatures?: string[];
    maxStorageBufferBindingSize?: number;
    maxBufferSize?: number;
    maxComputeInvocationsPerWorkgroup?: number;
}

export type BrowserName = 'chrome' | 'edge' | 'safari' | 'firefox' | 'samsung' | 'opera' | 'other';
export type OperatingSystem = 'windows' | 'macos' | 'linux' | 'chromeos' | 'android' | 'ios' | 'other';

/** What the browser told us about itself. */
export interface BrowserInfo {
    name: BrowserName;
    majorVersion?: number;
    os: OperatingSystem;
    mobile: boolean;
    /** Required for multi-threaded WASM (COOP/COEP headers). */
    crossOriginIsolated: boolean;
    /** False when navigator.deviceMemory is hidden (Safari, Firefox) and memory was assumed. */
    memoryReported: boolean;
    /** CPU architecture and bitness from User-Agent Client Hints, when available. */
    architecture?: string;
    bitness?: string;
}

export interface GpuInfo {
    vendor?: string;
    architecture?: string;
    /** Adapter description or WebGL unmasked renderer, e.g. "NVIDIA GeForce RTX 3060". */
    description?: string;
    /** WebGL UNMASKED_RENDERER string (often more specific than WebGPU adapter info). */
    renderer?: string;
    /** Software adapter (SwiftShader, WARP, llvmpipe): WebGPU works but is far too slow for models. */
    isFallbackAdapter: boolean;
    /** `shader-f16` feature: required by WebLLM's q4f16 builds. */
    hasF16: boolean;
    /** Integrated GPU sharing system RAM (vs discrete VRAM). */
    integrated?: boolean;
}

export interface NetworkInfo {
    /** Network Information API effective type: 'slow-2g' | '2g' | '3g' | '4g'. */
    effectiveType?: string;
    /** User has asked to reduce data usage. */
    saveData?: boolean;
    downlinkMbps?: number;
}

export interface StorageInfo {
    quotaGB?: number;
    usageGB?: number;
    /** Whether storage is persistent (not evicted under pressure). */
    persisted?: boolean;
}

export interface PowerInfo {
    charging?: boolean;
    /** 0..1 */
    level?: number;
}

export interface DeviceProfile {
    memoryGB: number;
    /** Platform-adjusted memory budget used by the shared tier selector. */
    usableMemoryGB?: number;
    logicalCores: number;
    /** @deprecated use storage.quotaGB */
    storageQuotaGB?: number;
    capabilities: EngineCapabilities;
    /** GPU VRAM bandwidth in GB/s — used for WebGPU tokens/sec estimation */
    gpuMemoryBandwidthGBs?: number;
    /** System RAM bandwidth in GB/s — used for WASM/CPU tokens/sec estimation */
    ramBandwidthGBs?: number;
    /** Dedicated VRAM capacity in GB (from a known-GPU lookup, if available) */
    vramGB?: number;
    /** Effective browser tab memory cap in GB (4GB for 32-bit WASM on desktop, less on mobile) */
    browserTabMemoryLimitGB?: number;
    browser?: BrowserInfo;
    gpu?: GpuInfo;
    network?: NetworkInfo;
    storage?: StorageInfo;
    power?: PowerInfo;
}

export abstract class AbstractCapabilitiesDetector {
    abstract getProfile(): Promise<DeviceProfile>;

    // Helper methods
    abstract canRunWebGPU(): Promise<boolean>;
    abstract getRecommendedThreadCount(): number;
    abstract hasSufficientMemory(requiredGB: number): Promise<boolean>;
}
