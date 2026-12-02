import { DEFAULT_MODEL_CATALOG, ModelCatalog } from '../catalog/ModelCatalog.js';
import { DEFAULT_TASK_CATALOG, TaskCatalog } from '../catalog/TaskCatalog.js';
import { MODEL_CACHE_NAMES, ModelStorageOptions } from './StorageOptions.js';
import { isCrossOriginStorageAvailable } from './CrossOriginStorage.js';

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

const WLLAMA_DIR = 'cache';
const WLLAMA_FILE = /^[0-9a-f]{40}_/;
const WLLAMA_METADATA = '__metadata__';

/**
 * One view over every place ultimate-ai-connector keeps model files in a browser:
 *  - WebLLM (WebGPU):   Cache Storage `webllm/model|config|wasm`
 *  - transformers.js:   Cache Storage `ultimate-ai-connector/tasks`
 *  - wllama (WASM):     Origin Private File System `/cache/<sha1(url)>_<file>`
 * Only ultimate-ai-connector's own stores are listed or deleted; other caches on the site are never touched.
 * Files shared through Cross-Origin Storage are owned by the browser and cannot be listed or deleted
 * by a site (the API has no enumeration or delete).
 */
export class ModelStorage {
    private readonly scope: any;
    private readonly catalog: ModelCatalog;
    private readonly tasks: TaskCatalog;

    constructor(options: { scope?: any; catalog?: ModelCatalog; taskCatalog?: TaskCatalog } = {}) {
        this.scope = options.scope ?? globalThis;
        this.catalog = options.catalog ?? DEFAULT_MODEL_CATALOG;
        this.tasks = options.taskCatalog ?? DEFAULT_TASK_CATALOG;
    }

    /** Ask the browser to keep this site's storage (and so its models) under storage pressure. */
    async requestPersistence(mode: ModelStorageOptions['persist'] = 'auto'): Promise<PersistenceResult> {
        const storage = this.scope.navigator?.storage;
        if (!storage?.persist) return { persisted: false, requested: false, reason: 'Storage API not available' };
        if (await storage.persisted?.().catch(() => false)) return { persisted: true, requested: false };
        if (mode === false) return { persisted: false, requested: false, reason: 'persistence disabled' };
        if (mode === 'auto' && /firefox/i.test(String(this.scope.navigator?.userAgent ?? ''))) {
            return { persisted: false, requested: false, reason: 'skipped in Firefox (it shows a permission prompt); pass persist: true to ask anyway' };
        }
        const persisted = Boolean(await storage.persist().catch(() => false));
        return { persisted, requested: true, reason: persisted ? undefined : 'the browser declined (it decides based on site engagement)' };
    }

    async report(): Promise<StorageReport> {
        const models = await this.list();
        const estimate = await this.scope.navigator?.storage?.estimate?.().catch(() => undefined);
        const persisted = await this.scope.navigator?.storage?.persisted?.().catch(() => undefined);
        return {
            modelsBytes: models.reduce((n, m) => n + m.sizeBytes, 0),
            usageBytes: estimate?.usage,
            quotaBytes: estimate?.quota,
            persisted,
            crossOriginStorageAvailable: isCrossOriginStorageAvailable(this.scope),
            models,
        };
    }

    async list(): Promise<StoredModel[]> {
        const files = [...await this.cacheFiles(), ...await this.opfsFiles()];
        const grouped = new Map<string, StoredModel>();
        for (const file of files) {
            const repo = repoOf(file.url);
            const id = this.catalogIdFor(repo, file.url) ?? repo ?? file.url;
            const model = grouped.get(id) ?? { id, repo, sizeBytes: 0, stores: [], files: [] };
            model.files.push(file);
            model.sizeBytes += file.sizeBytes;
            if (!model.stores.includes(file.store)) model.stores.push(file.store);
            grouped.set(id, model);
        }
        return [...grouped.values()].sort((a, b) => b.sizeBytes - a.sizeBytes);
    }

    /** Delete every stored file of a model (catalog id, repo, or URL as reported by list()). Returns bytes freed. */
    async delete(idOrRepo: string): Promise<number> {
        const model = (await this.list()).find(m => m.id === idOrRepo || m.repo === idOrRepo);
        if (!model) return 0;
        for (const file of model.files) await this.deleteFile(file);
        return model.sizeBytes;
    }

    /** Delete all of ultimate-ai-connector's model files on this site. Returns bytes freed. */
    async clear(): Promise<number> {
        let freed = 0;
        for (const model of await this.list()) freed += await this.delete(model.id);
        const caches = this.scope.caches;
        if (caches) {
            for (const name of [...MODEL_CACHE_NAMES.webllm, MODEL_CACHE_NAMES.tasks, MODEL_CACHE_NAMES.hashes]) await caches.delete(name);
        }
        return freed;
    }

    private async cacheFiles(): Promise<StoredFile[]> {
        const caches = this.scope.caches;
        if (!caches) return [];
        const names: Array<[string, StoreKind]> = [
            ...MODEL_CACHE_NAMES.webllm.map(name => [name, 'webllm'] as [string, StoreKind]),
            [MODEL_CACHE_NAMES.tasks, 'tasks'],
        ];
        const existing = new Set<string>(await caches.keys());
        const files: StoredFile[] = [];
        for (const [name, store] of names) {
            if (!existing.has(name)) continue;
            const cache = await caches.open(name);
            for (const request of await cache.keys()) {
                const response = await cache.match(request);
                const header = Number(response?.headers?.get('content-length'));
                const sizeBytes = Number.isFinite(header) && header > 0 ? header : (await response?.blob())?.size ?? 0;
                files.push({ store, url: typeof request === 'string' ? request : request.url, sizeBytes });
            }
        }
        return files;
    }

    private async opfsDir(): Promise<any | undefined> {
        try {
            const root = await this.scope.navigator?.storage?.getDirectory?.();
            return root ? await root.getDirectoryHandle(WLLAMA_DIR) : undefined;
        } catch {
            return undefined;
        }
    }

    private async opfsFiles(): Promise<StoredFile[]> {
        const dir = await this.opfsDir();
        if (!dir) return [];
        const files: StoredFile[] = [];
        for await (const [name, handle] of dir.entries()) {
            if (handle.kind !== 'file' || !WLLAMA_FILE.test(name)) continue;
            const file = await handle.getFile();
            let url = name;
            try {
                const meta = await (await dir.getFileHandle(`${WLLAMA_METADATA}${name}`)).getFile();
                url = JSON.parse(await meta.text()).originalURL || name;
            } catch {
                // No metadata: keep the file name.
            }
            files.push({ store: 'wllama-opfs', url: url === name ? `opfs:${name}` : url, sizeBytes: file.size });
        }
        return files;
    }

    private async deleteFile(file: StoredFile): Promise<void> {
        if (file.store === 'wllama-opfs') {
            const dir = await this.opfsDir();
            if (!dir) return;
            for await (const [name] of dir.entries()) {
                if (!WLLAMA_FILE.test(name)) continue;
                const meta = await dir.getFileHandle(`${WLLAMA_METADATA}${name}`).then((h: any) => h.getFile()).then((f: any) => f.text()).catch(() => '');
                const matches = file.url === `opfs:${name}` || (meta && JSON.parse(meta).originalURL === file.url);
                if (matches) {
                    await dir.removeEntry(name).catch(() => undefined);
                    await dir.removeEntry(`${WLLAMA_METADATA}${name}`).catch(() => undefined);
                }
            }
            return;
        }
        const names = file.store === 'webllm' ? MODEL_CACHE_NAMES.webllm : [MODEL_CACHE_NAMES.tasks];
        for (const name of names) {
            const cache = await this.scope.caches.open(name);
            await cache.delete(file.url);
        }
    }

    private catalogIdFor(repo: string | undefined, url: string): string | undefined {
        if (!repo) return undefined;
        const name = repo.split('/')[1];
        const model = this.catalog.models.find(m => m.gguf?.repo.split('/')[1] === name && url.includes(m.gguf.file))
            ?? this.catalog.models.find(m => m.mlc && (url.includes(`/${m.mlc.modelId}/`) || (m.mlc.f32ModelId && url.includes(`/${m.mlc.f32ModelId}/`))));
        if (model) return model.id;
        return this.tasks.models.find(m => m.repo.split('/')[1] === name)?.id;
    }
}

/** `owner/repo` of a Hugging Face URL (resolve, raw or blob), if it is one. */
export function repoOf(url: string): string | undefined {
    const match = url.match(/^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/(?:resolve|raw|blob)\//);
    return match?.[1];
}
