import { InitializeProgress, ModelStorageOptions } from '@ultimate-ai-connector/core';
export type SharedOutcome = 'off' | 'hit' | 'stored' | 'unavailable' | 'no-hash';
/** Files larger than this are not re-hashed in the page (WebCrypto digests need the whole file in memory). */
export declare const MAX_VERIFY_BYTES: number;
export interface SharedModelRequest {
    url: string;
    sha256?: string;
    storage?: ModelStorageOptions;
    onProgress?: (info: InitializeProgress) => void;
    fetcher?: typeof fetch;
    scope?: any;
}
/**
 * Cross-Origin Storage path for one GGUF file. Returns a Blob to load directly when sharing is on
 * and the browser supports it; otherwise `blob` is undefined and the engine uses its normal
 * per-site cache. Nothing is read from or written to shared storage in 'site-only' mode.
 */
export declare function resolveSharedModel(request: SharedModelRequest): Promise<{
    blob?: Blob;
    outcome: SharedOutcome;
}>;
