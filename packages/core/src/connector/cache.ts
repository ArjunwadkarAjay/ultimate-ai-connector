import { ModelStorage } from '../storage/ModelStorage.js';
import type { ModelCatalog } from '../catalog/ModelCatalog.js';
import type { TaskCatalog } from '../catalog/TaskCatalog.js';
import type { DownloadRequest } from './types.js';

/**
 * Browser: is this model already in ultimate-ai-connector's stores on this site (WebLLM cache, task
 * cache or the WASM engine's files)? Best effort; false when storage cannot be read.
 */
export async function isCachedInBrowser(request: Pick<DownloadRequest, 'modelId' | 'url' | 'repo'>, options: { scope?: unknown; catalog?: ModelCatalog; taskCatalog?: TaskCatalog } = {}): Promise<boolean> {
    try {
        const models = await new ModelStorage(options as ConstructorParameters<typeof ModelStorage>[0]).list();
        const file = request.url?.split('?')[0];
        return models.some(model => model.id === request.modelId
            || (request.repo !== undefined && model.repo === request.repo)
            || (file !== undefined && model.files.some(f => f.url.split('?')[0] === file)));
    } catch {
        return false;
    }
}
