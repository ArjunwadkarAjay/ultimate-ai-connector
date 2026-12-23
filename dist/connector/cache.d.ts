import type { ModelCatalog } from '../catalog/ModelCatalog.js';
import type { TaskCatalog } from '../catalog/TaskCatalog.js';
import type { DownloadRequest } from './types.js';
/**
 * Browser: is this model already in ultimate-ai-connector's stores on this site (WebLLM cache, task
 * cache or the WASM engine's files)? Best effort; false when storage cannot be read.
 */
export declare function isCachedInBrowser(request: Pick<DownloadRequest, 'modelId' | 'url' | 'repo'>, options?: {
    scope?: unknown;
    catalog?: ModelCatalog;
    taskCatalog?: TaskCatalog;
}): Promise<boolean>;
