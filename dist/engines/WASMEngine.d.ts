import { AbstractInferenceEngine, GenerateOptions, GenerateResponse, InitializeOptions } from '@ultimate-ai-connector/core';
import { SharedOutcome } from '../utils/sharedModelLoader.js';
/** wllama version the default CDN wasm URLs point at. Must match the installed @wllama/wllama. */
export declare const WLLAMA_VERSION = "2.3.7";
/**
 * Default wasm binaries, version-pinned on jsDelivr so the package works with any bundler.
 * Self-host them (and pass `wasmPaths`) for offline apps or strict Content-Security-Policies.
 */
export declare const DEFAULT_WLLAMA_WASM_PATHS: {
    singleThread: string;
    multiThread: string;
};
export declare class WASMEngine extends AbstractInferenceEngine {
    private messenger;
    private modelUrl;
    private sharedOutcome;
    /** False when the model could not be cached (storage full, or a private window) and was loaded into memory only. */
    private cached;
    constructor();
    initialize(options?: InitializeOptions): Promise<void>;
    /** How the model was stored for this load (reported in getResolvedConfig().storage). */
    getStorageInfo(): {
        crossOriginStorage: SharedOutcome;
        cached: boolean;
    };
    generate(text: string, options?: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
    checkCacheStatus(): Promise<{
        cached: boolean;
        progress?: number;
        size?: number;
    }>;
}
/** A storage-quota failure (QuotaExceededError, or the message browsers use for it). */
export declare function isQuotaError(error: unknown): boolean;
/** Best effort: remove wllama's partly written cache file for `url` from OPFS. */
export declare function removePartialDownload(url: string, storage?: StorageManager | undefined): Promise<number>;
