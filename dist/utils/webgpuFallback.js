/**
 * One definition of "WebGPU failed, use the CPU", shared by the text engine (SmartModeEngine) and every task
 * engine (speech, vision, upscaling, ...) so they plan and report the fallback the same way.
 */
/** The same device as seen by the router when WebGPU cannot be used: it plans for the CPU (WASM). */
export function withoutWebGPU(profile) {
    return { ...profile, capabilities: { ...profile.capabilities, hasWebGPU: false } };
}
/** The warning recorded when a model moved from WebGPU to the CPU. `outcome` says what changed, e.g. "switched to X". */
export function webgpuFallbackWarning(model, error, outcome = '') {
    const reason = (error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 160);
    return `WebGPU failed for ${model} (${reason}); using the CPU (WASM)${outcome ? ` and ${outcome}` : ''}.`;
}
/**
 * Errors that mean the GPU went away or broke under a running model, rather than a problem with the
 * request: the browser lost the WebGPU device (tab in the background on a phone, GPU process restart,
 * low memory), or the GPU could not build or run a kernel. Reloading the model can recover from these.
 */
const GPU_FAILURE = /device (?:was |is |has been )?lost|devicelost|external instance reference|mapasync|gpubuffer|gpudevice|gpuadapter|gpu (?:process|device|hang)|context (?:was )?lost|out of memory|dxgi_error|vk_error_device_lost|ortrun|deferred dispatch|no cached or pending pipeline/i;
export function isGpuFailure(error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return GPU_FAILURE.test(message);
}
/** First line of an error, short enough for a warning. */
export function errorReason(error) {
    return (error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 160);
}
/** The GPU was lost while a reply was streaming in: the model was loaded again, but the reply was cut off. */
export class GpuResetError extends Error {
    reason;
    cpu;
    code = 'gpu-reset';
    constructor(reason, cpu) {
        super(`The GPU was reset while the reply was being written (${reason}). The model was loaded again${cpu ? ' on the CPU' : ''}: send the message again.`);
        this.reason = reason;
        this.cpu = cpu;
        this.name = 'GpuResetError';
    }
}
//# sourceMappingURL=webgpuFallback.js.map