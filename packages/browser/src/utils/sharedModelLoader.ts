import {
    InitializeProgress,
    isCrossOriginStorageAvailable,
    ModelStorageOptions,
    readSharedFile,
    resolveHubSha256,
    resolveSharing,
    sha256Hex,
    writeSharedFile,
} from '@ultimate-ai-connector/core';

export type SharedOutcome = 'off' | 'hit' | 'stored' | 'unavailable' | 'no-hash';

/** Files larger than this are not re-hashed in the page (WebCrypto digests need the whole file in memory). */
export const MAX_VERIFY_BYTES = 512 * 1024 * 1024;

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
export async function resolveSharedModel(request: SharedModelRequest): Promise<{ blob?: Blob; outcome: SharedOutcome }> {
    const scope = request.scope ?? globalThis;
    const fetcher: typeof fetch = request.fetcher ?? ((input, init) => (typeof scope.fetch === 'function' ? scope.fetch(input, init) : globalThis.fetch(input, init)));
    const sharing = resolveSharing(request.storage, scope.location?.origin);
    if (sharing.mode === 'site-only') return { outcome: 'off' };
    if (!isCrossOriginStorageAvailable(scope)) return { outcome: 'unavailable' };

    const sha256 = request.sha256?.toLowerCase() ?? await resolveHubSha256(request.url, fetcher, scope);
    if (!sha256) return { outcome: 'no-hash' };

    const existing = await readSharedFile(sha256, scope);
    if (existing) {
        request.onProgress?.({ progress: 1, text: 'Loaded model from Cross-Origin Storage (no download needed)' });
        return { blob: existing, outcome: 'hit' };
    }

    const blob = await download(request.url, fetcher, request.onProgress);
    if (blob.size <= MAX_VERIFY_BYTES) {
        const actual = await sha256Hex(blob, scope);
        if (actual !== sha256) throw new Error(`Model checksum mismatch: expected sha256 ${sha256}, got ${actual}`);
    }
    const stored = await writeSharedFile(sha256, blob, sharing.origins, scope);
    return { blob, outcome: stored ? 'stored' : 'unavailable' };
}

async function download(url: string, fetcher: typeof fetch, onProgress?: (info: InitializeProgress) => void): Promise<Blob> {
    const response = await fetcher(url);
    if (!response.ok || !response.body) throw new Error(`Failed to download model (${response.status})`);
    const total = Number(response.headers.get('content-length') ?? 0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    let lastReported = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        if (total > 0 && onProgress && loaded / total - lastReported >= 0.01) {
            lastReported = loaded / total;
            onProgress({ progress: lastReported, text: `Downloading model… ${Math.round(lastReported * 100)}%` });
        }
    }
    return new Blob(chunks as BlobPart[]);
}
