import { MODEL_CACHE_NAMES, readSharedFile, resolveHubSha256, ResolvedSharing, sha256Hex, writeSharedFile } from './deps.js';

const MAX_VERIFY_BYTES = 512 * 1024 * 1024;

/**
 * A transformers.js custom cache (`env.customCache`) that keeps files in ultimate-ai-connector's own Cache
 * Storage and, only when sharing is enabled, also in Cross-Origin Storage with the allowed origins.
 * Hugging Face LFS files are addressed by the SHA-256 published in their pointer file.
 */
export function createTaskModelCache(sharing: ResolvedSharing, scope: any = globalThis, fetcher?: typeof fetch) {
    const local = () => scope.caches.open(MODEL_CACHE_NAMES.tasks);
    const urlOf = (request: any): string => (typeof request === 'string' ? request : request.url);
    const fetchFn = fetcher ?? scope.fetch?.bind(scope);

    return {
        async match(request: any): Promise<Response | undefined> {
            const url = urlOf(request);
            if (sharing.mode === 'shared') {
                const sha = await resolveHubSha256(url, fetchFn, scope);
                const blob = sha ? await readSharedFile(sha, scope) : undefined;
                if (blob) return new Response(blob, { headers: { 'Content-Length': String(blob.size) } });
            }
            return (await (await local()).match(url)) ?? undefined;
        },
        async put(request: any, response: Response): Promise<void> {
            const url = urlOf(request);
            if (sharing.mode === 'shared') {
                const sha = await resolveHubSha256(url, fetchFn, scope);
                if (sha) {
                    const blob = await response.blob();
                    const verified = blob.size > MAX_VERIFY_BYTES || (await sha256Hex(blob, scope)) === sha;
                    if (verified && await writeSharedFile(sha, blob, sharing.origins, scope)) return;
                    await (await local()).put(url, new Response(blob, { headers: { 'Content-Length': String(blob.size) } }));
                    return;
                }
            }
            await (await local()).put(url, response);
        },
        async delete(request: any): Promise<boolean> {
            return (await local()).delete(urlOf(request));
        },
    };
}
