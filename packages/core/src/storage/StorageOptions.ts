/**
 * How downloaded models are kept in the browser.
 *
 * Privacy: Cross-Origin Storage lets other sites ask the browser whether a file (by hash) is
 * already stored. That saves downloads but can reveal that a user visited a site using that model.
 * The default therefore keeps every model private to your site.
 */
export interface ModelStorageOptions {
    /**
     * Who may reuse a downloaded model:
     *  - 'site-only' (default): standard per-site browser storage. Nothing is read from or written to
     *    Cross-Origin Storage; other sites cannot see or reuse your models.
     *  - 'shared': also store and look up models in Cross-Origin Storage (when the browser supports it),
     *    so any site can reuse the same file instead of downloading it again.
     *  - { origins: [...] }: experimental: share only with the listed origins (passed to the browser as
     *    Cross-Origin Storage `origins`). Your own origin is always included.
     */
    sharing?: 'site-only' | 'shared' | { origins: string[] };
    /**
     * Ask the browser not to evict downloaded models under storage pressure.
     *  - 'auto' (default): request it where browsers grant it without a prompt (Chromium, Safari);
     *    skipped in Firefox, which shows a permission prompt.
     *  - true: always request it (may prompt). false: never.
     */
    persist?: boolean | 'auto';
    /** Cache downloads at all (default true). false re-downloads models on every load. */
    cache?: boolean;
}

export type ResolvedSharing = { mode: 'site-only' } | { mode: 'shared'; origins: '*' | string[] };

export function resolveSharing(options: ModelStorageOptions | undefined, ownOrigin?: string): ResolvedSharing {
    const sharing = options?.sharing ?? 'site-only';
    if (options?.cache === false || sharing === 'site-only') return { mode: 'site-only' };
    if (sharing === 'shared') return { mode: 'shared', origins: '*' };
    if (typeof sharing === 'object' && Array.isArray(sharing.origins)) {
        const origins = [...new Set([...(ownOrigin ? [ownOrigin] : []), ...sharing.origins.map(normaliseOrigin)])];
        return { mode: 'shared', origins };
    }
    throw new Error(`Invalid storage.sharing option: ${JSON.stringify(sharing)}`);
}

function normaliseOrigin(origin: string): string {
    try {
        return new URL(origin).origin;
    } catch {
        throw new Error(`storage.sharing.origins must contain full origins like "https://app.example.com", got "${origin}"`);
    }
}

/** Cache Storage names used by ultimate-ai-connector and the libraries it drives (never touches other caches). */
export const MODEL_CACHE_NAMES = {
    tasks: 'ultimate-ai-connector/tasks',
    hashes: 'ultimate-ai-connector/hashes',
    webllm: ['webllm/model', 'webllm/config', 'webllm/wasm'],
} as const;
