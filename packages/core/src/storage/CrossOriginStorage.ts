/**
 * Thin wrapper over the proposed Cross-Origin Storage API (WICG, experimental in Chrome, Nov 2026):
 *   navigator.crossOriginStorage.requestFileHandle({ algorithm: 'SHA-256', value }, { create, origins })
 * Files are addressed by content hash, so a stored file can be reused by every allowed site.
 */
import { MODEL_CACHE_NAMES } from './StorageOptions.js';

export interface CrossOriginStorageLike {
    requestFileHandle(descriptor: { algorithm: 'SHA-256'; value: string }, options?: { create?: boolean; origins?: '*' | string[] }): Promise<any>;
}

export function getCrossOriginStorage(scope: any = globalThis): CrossOriginStorageLike | undefined {
    const cos = scope?.navigator?.crossOriginStorage;
    return cos && typeof cos.requestFileHandle === 'function' ? cos : undefined;
}

export function isCrossOriginStorageAvailable(scope: any = globalThis): boolean {
    return Boolean(getCrossOriginStorage(scope));
}

const descriptor = (sha256: string) => ({ algorithm: 'SHA-256' as const, value: sha256.toLowerCase() });

/** The stored file for this hash, or undefined if no allowed site has stored it yet. */
export async function readSharedFile(sha256: string, scope: any = globalThis): Promise<Blob | undefined> {
    const cos = getCrossOriginStorage(scope);
    if (!cos) return undefined;
    try {
        const handle = await cos.requestFileHandle(descriptor(sha256));
        return await handle.getFile();
    } catch {
        return undefined; // NotFoundError / NotAllowedError: treat as a miss
    }
}

/** Store a file under its hash, readable by `origins` ('*' = every site). */
export async function writeSharedFile(sha256: string, blob: Blob, origins: '*' | string[], scope: any = globalThis): Promise<boolean> {
    const cos = getCrossOriginStorage(scope);
    if (!cos) return false;
    try {
        const handle = await cos.requestFileHandle(descriptor(sha256), { create: true, origins });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
    } catch {
        return false;
    }
}

export async function sha256Hex(data: Blob | ArrayBuffer | Uint8Array, scope: any = globalThis): Promise<string> {
    const buffer = data instanceof Blob ? await data.arrayBuffer() : data;
    const digest = await scope.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

const HUB_RESOLVE = /^(https?:\/\/[^/]+)\/(.+?)\/resolve\/([^/]+)\/([^?#]+)/;

/**
 * SHA-256 of a Hugging Face file without downloading it: LFS files publish their hash in the
 * pointer file at `/raw/`. Results are cached locally. Returns undefined for non-LFS files.
 */
export async function resolveHubSha256(url: string, fetcher: typeof fetch = globalThis.fetch.bind(globalThis), scope: any = globalThis): Promise<string | undefined> {
    const match = url.match(HUB_RESOLVE);
    if (!match) return undefined;
    const cache = scope.caches ? await scope.caches.open(MODEL_CACHE_NAMES.hashes).catch(() => undefined) : undefined;
    const cached = await cache?.match(url);
    if (cached) return (await cached.text()) || undefined;
    try {
        const [, host, repo, revision, file] = match;
        const response = await fetcher(`${host}/${repo}/raw/${revision}/${file}`);
        if (!response.ok) return undefined;
        const text = await response.text();
        const sha = text.match(/^oid sha256:([0-9a-f]{64})$/m)?.[1];
        if (sha) await cache?.put(url, new Response(sha));
        return sha;
    } catch {
        return undefined;
    }
}
