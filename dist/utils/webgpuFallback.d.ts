import type { DeviceProfile } from './AbstractCapabilitiesDetector.js';
/**
 * One definition of "WebGPU failed, use the CPU", shared by the text engine (SmartModeEngine) and every task
 * engine (speech, vision, upscaling, ...) so they plan and report the fallback the same way.
 */
/** The same device as seen by the router when WebGPU cannot be used: it plans for the CPU (WASM). */
export declare function withoutWebGPU(profile: DeviceProfile): DeviceProfile;
/** The warning recorded when a model moved from WebGPU to the CPU. `outcome` says what changed, e.g. "switched to X". */
export declare function webgpuFallbackWarning(model: string, error: unknown, outcome?: string): string;
export declare function isGpuFailure(error: unknown): boolean;
/** First line of an error, short enough for a warning. */
export declare function errorReason(error: unknown): string;
/** The GPU was lost while a reply was streaming in: the model was loaded again, but the reply was cut off. */
export declare class GpuResetError extends Error {
    readonly reason: string;
    readonly cpu: boolean;
    readonly code = "gpu-reset";
    constructor(reason: string, cpu: boolean);
}
