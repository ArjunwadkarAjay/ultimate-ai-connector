import { ModelCatalog } from '../catalog/ModelCatalog.js';
import { TaskCatalog } from '../catalog/TaskCatalog.js';
import { ModelStorageOptions } from './StorageOptions.js';
export type StoreKind = 'webllm' | 'tasks' | 'wllama-opfs';
export interface StoredFile {
    store: StoreKind;
    /** Cache key / original URL. */
    url: string;
    sizeBytes: number;
}
export interface StoredModel {
    /** Catalog id when the files belong to a catalog model, otherwise the Hugging Face repo or URL. */
    id: string;
    repo?: string;
    sizeBytes: number;
    stores: StoreKind[];
    files: StoredFile[];
}
export interface StorageReport {
    /** Bytes used by ultimate-ai-connector's models on this site. */
    modelsBytes: number;
    /** Whole-origin usage and quota from navigator.storage.estimate(). */
    usageBytes?: number;
    quotaBytes?: number;
    persisted?: boolean;
    crossOriginStorageAvailable: boolean;
    models: StoredModel[];
}
export interface PersistenceResult {
    persisted: boolean;
    requested: boolean;
    reason?: string;
}
/**
 * One view over every place ultimate-ai-connector keeps model files in a browser:
 *  - WebLLM (WebGPU):   Cache Storage `webllm/model|config|wasm`
 *  - transformers.js:   Cache Storage `ultimate-ai-connector/tasks`
 *  - wllama (WASM):     Origin Private File System `/cache/<sha1(url)>_<file>`
 * Only ultimate-ai-connector's own stores are listed or deleted; other caches on the site are never touched.
 * Files shared through Cross-Origin Storage are owned by the browser and cannot be listed or deleted
 * by a site (the API has no enumeration or delete).
 */
export declare class ModelStorage {
    private readonly scope;
    private readonly catalog;
    private readonly tasks;
    constructor(options?: {
        scope?: any;
        catalog?: ModelCatalog;
        taskCatalog?: TaskCatalog;
    });
    /** Ask the browser to keep this site's storage (and so its models) under storage pressure. */
    requestPersistence(mode?: ModelStorageOptions['persist']): Promise<PersistenceResult>;
    report(): Promise<StorageReport>;
    list(): Promise<StoredModel[]>;
    /** Delete every stored file of a model (catalog id, repo, or URL as reported by list()). Returns bytes freed. */
    delete(idOrRepo: string): Promise<number>;
    /** Delete all of ultimate-ai-connector's model files on this site. Returns bytes freed. */
    clear(): Promise<number>;
    private cacheFiles;
    private opfsDir;
    private opfsFiles;
    private deleteFile;
    private catalogIdFor;
}
/** `owner/repo` of a Hugging Face URL (resolve, raw or blob), if it is one. */
export declare function repoOf(url: string): string | undefined;
