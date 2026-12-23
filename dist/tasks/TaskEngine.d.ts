import { AbstractCapabilitiesDetector, DeviceProfile, DTypeSpec, InitializeProgress, ModelTask, RuntimePlatform, TaskCatalog, TaskDevice, TaskSelection, TaskModelChoice, TaskTierModels } from './deps.js';
import { ModelStorageOptions } from './deps.js';
import { TransformersLoader, TransformersModule } from './runtime.js';
export interface TaskEngineOptions {
    /**
     * Use a specific model instead of the automatic choice: a task-catalog id ('whisper-small'), any
     * Hugging Face repo with transformers.js ONNX weights ('onnx-community/whisper-large-v3-turbo',
     * 'hf:owner/repo@revision'), a folder URL, a local folder, or an object with the model's details:
     * `{ source: 'https://cdn.example.com/models/my-whisper/', sizeMB: 150, license: 'mit', dtypes: { wasm: 'q4' } }`.
     */
    model?: TaskModelChoice;
    /** Use one of the task's model families from the catalog (e.g. 'moonshine' for speech-to-text). */
    family?: string;
    /** Choose the model per device tier, e.g. `{ 0: 'whisper-tiny', 4: { source: 'owner/repo', sizeMB: 900 } }`. */
    tierModels?: TaskTierModels;
    /** Force 'webgpu' | 'wasm' | 'cpu'. */
    device?: TaskDevice;
    /** Force a precision, e.g. 'q4', 'q8', 'fp16', or a per-file map. */
    dtype?: DTypeSpec;
    platform?: RuntimePlatform;
    /** Detector to profile the device (e.g. NodeCapabilitiesDetector for exact container CPU limits). */
    capabilitiesDetector?: AbstractCapabilitiesDetector;
    /** Corrections merged over the detected profile. */
    profileOverrides?: Partial<DeviceProfile>;
    catalog?: TaskCatalog;
    maxTier?: 0 | 1 | 2 | 3 | 4;
    /** Share of usable memory a task model may use. Default 0.6. */
    memoryShare?: number;
    /** Download from your own Hugging Face org (same repo names) instead of the original owners. */
    mirrorOrg?: string;
    /** Hub base URL for self-hosted mirrors (transformers.js `env.remoteHost`). */
    hubBaseUrl?: string;
    /** Node: where downloaded models are cached. Default: $ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR or ~/.cache/ultimate-ai-connector/tasks */
    cacheDir?: string;
    /** Browser storage: site-only (default), shared via Cross-Origin Storage, or shared with listed origins; persistence; caching. */
    storage?: ModelStorageOptions;
    /** Load models from this local folder (`<localModelPath>/<owner>/<repo>`) before trying the Hub. */
    localModelPath?: string;
    /** Set false to never download (local files only). */
    allowRemoteModels?: boolean;
    /**
     * transformers.js: the module, or a loader such as `() => import('@huggingface/transformers')`.
     * BrowserEngine and NodeEngine provide it; pass it yourself only when using task engines directly.
     */
    transformers?: TransformersModule | TransformersLoader;
}
export interface TaskInitializeOptions {
    onProgress?: (info: InitializeProgress) => void;
    /** Decide the model and device without downloading anything. */
    dryRun?: boolean;
}
export interface TaskResolvedConfig {
    task: ModelTask;
    platform: RuntimePlatform;
    tier: number;
    tierName: string;
    model: {
        id: string;
        name: string;
        repo: string;
        revision: string;
        license: string;
        languages?: string;
        userSelected: boolean;
        baseUrl?: string;
        localPath?: string;
    };
    device: TaskDevice | 'cloud';
    dtype: DTypeSpec | null;
    downloadMB: number;
    estimatedMemoryGB: number;
    warnings: string[];
    routing: {
        reasons: string[];
        candidates: TaskSelection['candidates'];
    };
    storage?: {
        sharing: 'site-only' | 'shared' | 'allowlist';
        persisted?: boolean;
        cacheDir?: string;
    };
    state: {
        isInitialized: boolean;
    };
}
/** Base class for every on-device task engine. */
export declare abstract class TaskEngine<T extends ModelTask = ModelTask> {
    readonly task: T;
    protected readonly options: TaskEngineOptions;
    protected selection: TaskSelection | null;
    /** The device profile used for the current selection (re-planned from it when WebGPU fails). */
    private detected;
    protected transformers: TransformersModule | null;
    protected platform: RuntimePlatform;
    protected initialized: boolean;
    private storageInfo;
    private initializing;
    constructor(task: T, options?: TaskEngineOptions);
    initialize(init?: TaskInitializeOptions): Promise<void>;
    protected doInitialize(init: TaskInitializeOptions): Promise<void>;
    /** Load the current selection: the pinned revision and the cache location are set up the same way every time. */
    private loadSelection;
    /**
     * Run model work. If it fails on WebGPU, reload the model on the CPU (WASM) and run it once more, so a browser
     * with a half-working GPU stack (Safari) still gets an answer. Errors on other devices pass through untouched.
     */
    protected withWasmFallback<T>(run: () => Promise<T>): Promise<T>;
    /**
     * After a WebGPU failure, switch the selection to the WASM (CPU) backend. Returns false when that is not
     * possible: not on WebGPU, the model needs WebGPU, or the device was forced by the caller.
     */
    protected useWasmInstead(error: unknown): boolean;
    protected profile(): Promise<{
        profile: DeviceProfile;
        platform: RuntimePlatform;
    }>;
    /**
     * transformers.js cache settings are global, so they are applied only while this engine loads
     * (downloads happen during load), under the same lock as revision pinning.
     */
    private storageEnvironment;
    private configureEnvironment;
    /** Load the model(s) for the chosen selection. */
    protected abstract load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void>;
    /** Repository to download, after applying `mirrorOrg`. */
    protected repo(selection?: TaskSelection): string;
    /** transformers.js settings for models in a folder URL or a local folder (applied only while loading). */
    private sourceEnvironment;
    protected pretrained(selection: TaskSelection, progress?: (event: any) => void): Record<string, unknown>;
    protected requireSelection(): TaskSelection;
    protected requireReady(): void;
    isInitialized(): boolean;
    getResolvedConfig(): TaskResolvedConfig | null;
    dispose(): Promise<void>;
    /** Free model memory (ONNX sessions, GPU buffers). */
    protected abstract release(): Promise<void>;
}
/** Shared base for engines backed by a single transformers.js pipeline. */
export declare abstract class PipelineTaskEngine<T extends ModelTask> extends TaskEngine<T> {
    protected pipe: any;
    protected load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void>;
    /** Run the pipeline with the WebGPU → WASM fallback. */
    protected runPipe(...args: unknown[]): Promise<any>;
    protected release(): Promise<void>;
}
/**
 * transformers.js 4.x discovers pipeline files (config.json) from the default branch even when a
 * `revision` is passed, so a pinned model would partly load from `main`. While loading, bake the
 * revision into the URL template so every request goes to the pinned commit. Loads are serialised
 * because the template is global.
 */
export declare function withPinnedRevision<T>(t: any, revision: string, load: () => Promise<T>, envOverrides?: Record<string, unknown>): Promise<T>;
/** Node default for task models: outside node_modules so reinstalls keep them. */
export declare function defaultNodeTaskCacheDir(): Promise<string>;
