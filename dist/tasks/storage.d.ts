import { ResolvedSharing } from './deps.js';
/**
 * A transformers.js custom cache (`env.customCache`) that keeps files in ultimate-ai-connector's own Cache
 * Storage and, only when sharing is enabled, also in Cross-Origin Storage with the allowed origins.
 * Hugging Face LFS files are addressed by the SHA-256 published in their pointer file.
 */
export declare function createTaskModelCache(sharing: ResolvedSharing, scope?: any, fetcher?: typeof fetch): {
    match(request: any): Promise<Response | undefined>;
    put(request: any, response: Response): Promise<void>;
    delete(request: any): Promise<boolean>;
};
