import { InitializeProgress } from '@ultimate-ai-connector/core';
export interface ModelDownloadOptions {
    onProgress?: (info: InitializeProgress) => void;
    /** Expected hex sha256. The download is rejected (and deleted) if it does not match. */
    sha256?: string;
    /** Expected size in bytes, used to detect truncated downloads. */
    sizeBytes?: number;
    /** Cache directory. Default: $ULTIMATE_AI_CONNECTOR_CACHE_DIR or ~/.cache/ultimate-ai-connector/models */
    cacheDir?: string;
    /** Allow plain http:// URLs (off by default; only for local mirrors and tests). */
    allowInsecureHttp?: boolean;
    /** fetch implementation (injectable for tests). */
    fetcher?: typeof fetch;
    signal?: AbortSignal;
}
export declare function defaultModelCacheDir(): string;
export declare class ModelDownloader {
    /** Cache file path for a model URL (stable per repository + revision + file). */
    static getCachePath(modelUrl: string, cacheDir?: string): string;
    /**
     * Ensure the model is on local disk and return its path. Local paths are returned unchanged.
     * Downloads go to `<file>.part`, are size- and (when known) sha256-verified, then atomically renamed,
     * so an interrupted download can never be mistaken for a complete model.
     */
    static ensureLocalModel(modelUrl: string, optionsOrProgress?: ModelDownloadOptions | ((info: InitializeProgress) => void)): Promise<string>;
    private static fetchToCache;
    /** A cached file is valid when its recorded hash (written after a verified download) and size match. */
    private static isCachedCopyValid;
}
