import { AbstractInferenceEngine } from '@ultimate-ai-connector/core';
import { WorkerMessenger } from '../utils/WorkerMessenger.js';
import { resolveSharedModel } from '../utils/sharedModelLoader.js';
import { DEFAULT_MODEL_URL, DEFAULT_CONTEXT_SIZE, DEFAULT_KV_CACHE_DTYPE, DEFAULT_FLASH_ATTENTION } from '@ultimate-ai-connector/core';
/** wllama version the default CDN wasm URLs point at. Must match the installed @wllama/wllama. */
export const WLLAMA_VERSION = '2.3.7';
/**
 * Default wasm binaries, version-pinned on jsDelivr so the package works with any bundler.
 * Self-host them (and pass `wasmPaths`) for offline apps or strict Content-Security-Policies.
 */
export const DEFAULT_WLLAMA_WASM_PATHS = {
    singleThread: `https://cdn.jsdelivr.net/npm/@wllama/wllama@${WLLAMA_VERSION}/esm/single-thread/wllama.wasm`,
    multiThread: `https://cdn.jsdelivr.net/npm/@wllama/wllama@${WLLAMA_VERSION}/esm/multi-thread/wllama.wasm`,
};
export class WASMEngine extends AbstractInferenceEngine {
    messenger = null;
    modelUrl = '';
    sharedOutcome = 'off';
    /** False when the model could not be cached (storage full, or a private window) and was loaded into memory only. */
    cached = true;
    constructor() {
        super();
    }
    async initialize(options = {}) {
        if (this.initialized)
            return;
        this.modelUrl = options?.modelUrl || DEFAULT_MODEL_URL;
        // Resolve worker path. This assumes 'wllama.worker.js' is in 'workers' subdir relative to this file's output.
        // In dev (TS), using new URL works with bundlers. 
        // In prod (JS), it matches the dist structure.
        const paths = options.wasmPaths ?? DEFAULT_WLLAMA_WASM_PATHS;
        const wasmFiles = {
            'single-thread/wllama.wasm': paths.singleThread,
            'multi-thread/wllama.wasm': paths.multiThread,
        };
        // Cross-Origin Storage (opt-in via storage.sharing): load the file by hash so other allowed sites
        // can reuse the download. In 'site-only' mode (default) wllama keeps its normal per-site OPFS cache.
        const shared = await resolveSharedModel({
            url: this.modelUrl,
            sha256: options.modelSha256,
            storage: options.storage,
            onProgress: options.onProgress,
        });
        this.sharedOutcome = shared.outcome;
        const load = (useCache) => {
            const worker = new Worker(new URL('./workers/wllama.worker.js', import.meta.url), { type: 'module' });
            this.messenger = new WorkerMessenger(worker);
            return this.messenger.sendRequestWithId(this.messenger.getUUID(), 'INITIALIZE', {
                modelUrl: this.modelUrl,
                modelBlob: shared.blob,
                useCache,
                wasmFiles,
                wllamaConfig: {
                    n_ctx: options?.contextWindow || DEFAULT_CONTEXT_SIZE,
                    kv_cache_dtype: options?.kvCacheDtype || DEFAULT_KV_CACHE_DTYPE,
                    flash_attn: options?.flashAttention ?? DEFAULT_FLASH_ATTENTION,
                }
            }, options.onProgress);
        };
        const useCache = options.storage?.cache !== false;
        this.cached = useCache;
        try {
            await load(useCache);
        }
        catch (error) {
            if (!useCache || !isQuotaError(error))
                throw error;
            // Storage is full, or this is a private window (Chromium keeps private-window storage in memory
            // and refuses files over ~1GB). Drop the partial file and load into memory without caching.
            this.messenger?.terminate();
            await removePartialDownload(this.modelUrl);
            options.onProgress?.({ progress: 0, text: 'Not enough browser storage to cache the model; loading it without caching…' });
            this.cached = false;
            await load(false);
        }
        this.initialized = true;
    }
    /** How the model was stored for this load (reported in getResolvedConfig().storage). */
    getStorageInfo() {
        return { crossOriginStorage: this.sharedOutcome, cached: this.cached };
    }
    async generate(text, options = {}) {
        if (!this.initialized || !this.messenger || !this.messenger.hasWorker()) {
            throw new Error('Worker engine not initialized');
        }
        const startTime = performance.now();
        let content = '';
        let firstTokenTime = 0;
        let internalTokenCount = 0;
        try {
            for await (const chunk of this.generateStream(text, options)) {
                if (firstTokenTime === 0 && chunk.trim().length > 0) {
                    firstTokenTime = performance.now();
                }
                content += chunk;
                internalTokenCount++;
            }
            const timeTaken = performance.now() - startTime;
            const ttftMs = firstTokenTime > 0 ? (firstTokenTime - startTime) : timeTaken;
            const approxTokens = Math.max(internalTokenCount, content.length / 4);
            const tps = approxTokens / (timeTaken / 1000);
            this.lastMetrics = {
                latencyMs: timeTaken,
                timeToFirstTokenMs: ttftMs,
                tokensPerSecond: tps,
                totalTokens: approxTokens
            };
            return {
                content,
                latency: timeTaken,
                engine: 'wasm',
                timeToFirstTokenMs: ttftMs,
                tokensPerSecond: tps
            };
        }
        catch (error) {
            throw new Error(`Worker generation failed: ${error.message}`);
        }
    }
    async *generateStream(text, options = {}) {
        if (!this.initialized || !this.messenger || !this.messenger.hasWorker()) {
            throw new Error('Worker engine not initialized');
        }
        const baseOptions = {
            useCache: this.cachingEnabled && (options.useCache ?? true),
        };
        const startTime = performance.now();
        let firstTokenTime = 0;
        let internalTokenCount = 0;
        let contentLen = 0;
        try {
            for await (const chunk of this.messenger.generateStream(text, { ...options, ...baseOptions })) {
                if (firstTokenTime === 0 && chunk.trim().length > 0) {
                    firstTokenTime = performance.now();
                }
                internalTokenCount++;
                contentLen += chunk.length;
                yield chunk;
            }
        }
        finally {
            const timeTaken = performance.now() - startTime;
            const ttftMs = firstTokenTime > 0 ? (firstTokenTime - startTime) : timeTaken;
            const approxTokens = Math.max(internalTokenCount, contentLen / 4);
            const tps = approxTokens / (timeTaken / 1000);
            this.lastMetrics = {
                latencyMs: timeTaken,
                timeToFirstTokenMs: ttftMs,
                tokensPerSecond: tps,
                totalTokens: approxTokens
            };
        }
    }
    async dispose() {
        if (this.messenger) {
            // Try graceful shutdown first
            try {
                await this.messenger.sendRequest('DISPOSE', {});
            }
            catch (e) {
                // Ignore timeout on dispose
            }
            this.messenger.terminate();
            this.messenger = null;
        }
        this.initialized = false;
    }
    async clearCache() {
        if (this.messenger) {
            await this.messenger.sendRequest('CLEAR_CACHE', {});
        }
    }
    async checkCacheStatus() {
        if (!this.messenger || !this.messenger.hasWorker()) {
            return { cached: false };
        }
        try {
            const result = await this.messenger.sendRequest('CHECK_CACHE', { modelUrl: this.modelUrl });
            return result;
        }
        catch {
            return { cached: false };
        }
    }
}
/** A storage-quota failure (QuotaExceededError, or the message browsers use for it). */
export function isQuotaError(error) {
    const e = error;
    return e?.name === 'QuotaExceededError' || /quota/i.test(e?.message ?? String(error ?? ''));
}
/** Best effort: remove wllama's partly written cache file for `url` from OPFS. */
export async function removePartialDownload(url, storage = globalThis.navigator?.storage) {
    let removed = 0;
    try {
        const root = await storage.getDirectory();
        const dir = await root.getDirectoryHandle('cache');
        const name = url.split('/').pop() ?? url;
        for await (const [entry] of dir.entries()) {
            if (entry.endsWith(name)) {
                await dir.removeEntry(entry);
                removed++;
            }
        }
    }
    catch {
        // No OPFS, or nothing cached yet: nothing to clean.
    }
    return removed;
}
//# sourceMappingURL=WASMEngine.js.map