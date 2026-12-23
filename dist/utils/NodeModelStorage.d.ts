export interface NodeStoredModel {
    /** GGUF file name, or `owner/repo` for task models. */
    id: string;
    kind: 'gguf' | 'task';
    path: string;
    sizeBytes: number;
    /** sha256 recorded after a verified download (GGUF only). */
    sha256?: string;
}
export declare function defaultTaskCacheDir(): string;
/** Lists and removes models cached on disk by NodeEngine: GGUF text models and ONNX task models. */
export declare class NodeModelStorage {
    private readonly dirs;
    constructor(dirs?: {
        models?: string;
        tasks?: string;
    });
    get modelsDir(): string;
    get tasksDir(): string;
    list(): NodeStoredModel[];
    totalBytes(): number;
    /** Remove one model by id (file name or owner/repo). Returns bytes freed. */
    delete(id: string): number;
    clear(): number;
}
