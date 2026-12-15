import type { DeviceProfile } from './AbstractCapabilitiesDetector.js';

/**
 * One definition of "WebGPU failed, use the CPU", shared by the text engine (SmartModeEngine) and every task
 * engine (speech, vision, upscaling, ...) so they plan and report the fallback the same way.
 */

/** The same device as seen by the router when WebGPU cannot be used: it plans for the CPU (WASM). */
export function withoutWebGPU(profile: DeviceProfile): DeviceProfile {
    return { ...profile, capabilities: { ...profile.capabilities, hasWebGPU: false } };
}

/** The warning recorded when a model moved from WebGPU to the CPU. `outcome` says what changed, e.g. "switched to X". */
export function webgpuFallbackWarning(model: string, error: unknown, outcome = ''): string {
    const reason = (error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 160);
    return `WebGPU failed for ${model} (${reason}); using the CPU (WASM)${outcome ? ` and ${outcome}` : ''}.`;
}
