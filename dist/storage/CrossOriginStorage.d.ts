export interface CrossOriginStorageLike {
    requestFileHandle(descriptor: {
        algorithm: 'SHA-256';
        value: string;
    }, options?: {
        create?: boolean;
        origins?: '*' | string[];
    }): Promise<any>;
}
export declare function getCrossOriginStorage(scope?: any): CrossOriginStorageLike | undefined;
export declare function isCrossOriginStorageAvailable(scope?: any): boolean;
/** The stored file for this hash, or undefined if no allowed site has stored it yet. */
export declare function readSharedFile(sha256: string, scope?: any): Promise<Blob | undefined>;
/** Store a file under its hash, readable by `origins` ('*' = every site). */
export declare function writeSharedFile(sha256: string, blob: Blob, origins: '*' | string[], scope?: any): Promise<boolean>;
export declare function sha256Hex(data: Blob | ArrayBuffer | Uint8Array, scope?: any): Promise<string>;
/**
 * SHA-256 of a Hugging Face file without downloading it: LFS files publish their hash in the
 * pointer file at `/raw/`. Results are cached locally. Returns undefined for non-LFS files.
 */
export declare function resolveHubSha256(url: string, fetcher?: typeof fetch, scope?: any): Promise<string | undefined>;
