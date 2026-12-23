import type { DeviceProfile, InitializeProgress } from './deps.js';
/** The parts of @huggingface/transformers this package uses (injectable for tests or custom builds). */
export type TransformersModule = any;
/** Lazily imports transformers.js, e.g. `() => import('@huggingface/transformers')`. */
export type TransformersLoader = () => Promise<TransformersModule>;
/**
 * Resolve transformers.js from a module or a loader. BrowserEngine and NodeEngine pass a loader, so
 * the library is only downloaded when a speech/vision/image task is first used. The core package
 * never imports it itself, which keeps bundles that only use text generation free of it.
 */
export declare function loadTransformers(source?: TransformersModule | TransformersLoader): Promise<TransformersModule>;
export declare function isNode(): boolean;
/** Device profile without pulling in the heavier platform packages. */
export declare function detectProfile(): Promise<{
    profile: DeviceProfile;
    platform: 'browser' | 'node';
}>;
/** Turn transformers.js download events into one 0..1 progress stream. */
export declare function progressReporter(onProgress?: (info: InitializeProgress) => void): ((event: any) => void) | undefined;
