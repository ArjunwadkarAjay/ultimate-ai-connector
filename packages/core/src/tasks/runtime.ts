import type { DeviceProfile, InitializeProgress } from './deps.js';
import { BrowserCapabilitiesDetector, PerformanceEstimator } from './deps.js';

/** The parts of @huggingface/transformers this package uses (injectable for tests or custom builds). */
export type TransformersModule = any;
/** Lazily imports transformers.js, e.g. `() => import('@huggingface/transformers')`. */
export type TransformersLoader = () => Promise<TransformersModule>;

const loaded = new WeakMap<TransformersLoader, Promise<TransformersModule>>();

/**
 * Resolve transformers.js from a module or a loader. BrowserEngine and NodeEngine pass a loader, so
 * the library is only downloaded when a speech/vision/image task is first used. The core package
 * never imports it itself, which keeps bundles that only use text generation free of it.
 */
export function loadTransformers(source?: TransformersModule | TransformersLoader): Promise<TransformersModule> {
    if (!source) {
        return Promise.reject(new Error(
            'Speech, vision and image tasks need @huggingface/transformers. Use BrowserEngine or NodeEngine (they include it), ' +
            "or pass `transformers: () => import('@huggingface/transformers')`."));
    }
    if (typeof source !== 'function' || typeof (source as any).pipeline === 'function') return Promise.resolve(source);
    const loader = source as TransformersLoader;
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

export function isNode(): boolean {
    return typeof (globalThis as any).process?.versions?.node === 'string' && typeof (globalThis as any).window === 'undefined';
}

/** Device profile without pulling in the heavier platform packages. */
export async function detectProfile(): Promise<{ profile: DeviceProfile; platform: 'browser' | 'node' }> {
    if (!isNode()) return { profile: await new BrowserCapabilitiesDetector().getProfile(), platform: 'browser' };
    const osModule = 'node:os';
    const os: typeof import('os') = await import(/* @vite-ignore */ osModule);
    const total = os.totalmem();
    const limit = (process as { constrainedMemory?: () => number | undefined }).constrainedMemory?.();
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
export function progressReporter(onProgress?: (info: InitializeProgress) => void): ((event: any) => void) | undefined {
    if (!onProgress) return undefined;
    const files = new Map<string, { loaded: number; total: number }>();
    return (event: any) => {
        if (event?.status === 'progress_total' && event.total > 0) {
            onProgress({ progress: Math.min(event.loaded / event.total, 1), text: `Downloading model… ${Math.round((event.loaded / event.total) * 100)}%` });
        } else if (event?.status === 'progress' && event.file && event.total > 0) {
            files.set(event.file, { loaded: event.loaded, total: event.total });
            let loaded = 0;
            let total = 0;
            for (const f of files.values()) {
                loaded += f.loaded;
                total += f.total;
            }
            onProgress({ progress: Math.min(loaded / total, 1), text: `Downloading ${event.file}…` });
        } else if (event?.status === 'ready') {
            onProgress({ progress: 1, text: 'Model ready' });
        }
    };
}
