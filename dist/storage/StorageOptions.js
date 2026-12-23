export function resolveSharing(options, ownOrigin) {
    const sharing = options?.sharing ?? 'site-only';
    if (options?.cache === false || sharing === 'site-only')
        return { mode: 'site-only' };
    if (sharing === 'shared')
        return { mode: 'shared', origins: '*' };
    if (typeof sharing === 'object' && Array.isArray(sharing.origins)) {
        const origins = [...new Set([...(ownOrigin ? [ownOrigin] : []), ...sharing.origins.map(normaliseOrigin)])];
        return { mode: 'shared', origins };
    }
    throw new Error(`Invalid storage.sharing option: ${JSON.stringify(sharing)}`);
}
function normaliseOrigin(origin) {
    try {
        return new URL(origin).origin;
    }
    catch {
        throw new Error(`storage.sharing.origins must contain full origins like "https://app.example.com", got "${origin}"`);
    }
}
/** Cache Storage names used by ultimate-ai-connector and the libraries it drives (never touches other caches). */
export const MODEL_CACHE_NAMES = {
    tasks: 'ultimate-ai-connector/tasks',
    hashes: 'ultimate-ai-connector/hashes',
    webllm: ['webllm/model', 'webllm/config', 'webllm/wasm'],
};
//# sourceMappingURL=StorageOptions.js.map