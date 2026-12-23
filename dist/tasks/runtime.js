import { BrowserCapabilitiesDetector, PerformanceEstimator } from './deps.js';
const loaded = new WeakMap();
/**
 * Resolve transformers.js from a module or a loader. BrowserEngine and NodeEngine pass a loader, so
 * the library is only downloaded when a speech/vision/image task is first used. The core package
 * never imports it itself, which keeps bundles that only use text generation free of it.
 */
export function loadTransformers(source) {
    if (!source) {
        return Promise.reject(new Error('Speech, vision and image tasks need @huggingface/transformers. Use BrowserEngine or NodeEngine (they include it), ' +
            "or pass `transformers: () => import('@huggingface/transformers')`."));
    }
    if (typeof source !== 'function' || typeof source.pipeline === 'function')
        return Promise.resolve(source);
    const loader = source;
    let promise = loaded.get(loader);
    if (!promise) {
        promise = loader().catch(error => {
            loaded.delete(loader);
            throw new Error(`Could not load @huggingface/transformers: npm install @huggingface/transformers (${error?.message ?? error})`);
        });
        loaded.set(loader, promise);
    }
    return promise;
}
export function isNode() {
    return typeof globalThis.process?.versions?.node === 'string' && typeof globalThis.window === 'undefined';
}
/** Device profile without pulling in the heavier platform packages. */
export async function detectProfile() {
    if (!isNode())
        return { profile: await new BrowserCapabilitiesDetector().getProfile(), platform: 'browser' };
    const osModule = 'node:os';
    const os = await import(/* @vite-ignore */ osModule);
    const total = os.totalmem();
    const limit = process.constrainedMemory?.();
    const memoryGB = (limit && limit > 0 && limit < total ? limit : total) / 1024 ** 3;
    return {
        platform: 'node',
        profile: {
            memoryGB,
            usableMemoryGB: memoryGB * 0.7,
            logicalCores: typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length,
            capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true },
            ramBandwidthGBs: PerformanceEstimator.estimateRamBandwidth(memoryGB),
        },
    };
}
/** Turn transformers.js download events into one 0..1 progress stream. */
export function progressReporter(onProgress) {
    if (!onProgress)
        return undefined;
    const files = new Map();
    return (event) => {
        if (event?.status === 'progress_total' && event.total > 0) {
            onProgress({ progress: Math.min(event.loaded / event.total, 1), text: `Downloading model… ${Math.round((event.loaded / event.total) * 100)}%` });
        }
        else if (event?.status === 'progress' && event.file && event.total > 0) {
            files.set(event.file, { loaded: event.loaded, total: event.total });
            let loaded = 0;
            let total = 0;
            for (const f of files.values()) {
                loaded += f.loaded;
                total += f.total;
            }
            onProgress({ progress: Math.min(loaded / total, 1), text: `Downloading ${event.file}…` });
        }
        else if (event?.status === 'ready') {
            onProgress({ progress: 1, text: 'Model ready' });
        }
    };
}
//# sourceMappingURL=runtime.js.map