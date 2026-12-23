import { Engine, InitializeOptions, AbstractInferenceEngine, GenerateOptions, GenerateResponse, ResolvedConfig } from '../engine.js';
import { AbstractCapabilitiesDetector, DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { HuggingFaceModelResolver } from './HuggingFaceModelResolver.js';
import { DeviceTier, RuntimePlatform } from './ModelRegistry.js';
import type { RouterOptions } from './SmartRouter.js';
import { ModelCatalog } from '../catalog/ModelCatalog.js';
import type { TierLineup } from '../catalog/Lineup.js';
import { ModelTask, TaskCatalog } from '../catalog/TaskCatalog.js';
import { TaskSupport } from './TaskRouter.js';
import type { UnsupportedTask } from '../catalog/TaskCatalog.js';
import { TaskEngineMap } from '../tasks/index.js';
import type { TaskInitializeOptions, TaskResolvedConfig } from '../tasks/TaskEngine.js';
import type { ImageGeneratorOptions } from '../tasks/engines/ImageGenerator.js';
import type { TransformersLoader, TransformersModule } from '../tasks/runtime.js';
import type { AccountInfo, AccountStore } from '../account/types.js';
import { AccountManager, type SavedAccount } from '../account/AccountManager.js';
import { type ApiModel } from '../engines/HttpApiEngine.js';
import { Conversation, type ConversationOptions, type UsageTotals } from '../connector/conversation.js';
import type { AcpConfigOption } from '../acp/AcpEngine.js';
import { type AISource, type AIState, type DownloadPolicy, type DownloadRequest, type SourceAvailability } from '../connector/types.js';
export interface SmartModeLogger {
    info(...args: unknown[]): void;
    warn(...args: unknown[]): void;
}
/** Model choices for one task (speech-to-text, image-upscale, …). */
export type TaskChoice = Pick<ImageGeneratorOptions, 'model' | 'family' | 'tierModels' | 'device' | 'dtype' | 'memoryShare' | 'apiConfig' | 'prefer' | 'mirrorOrg' | 'hubBaseUrl' | 'localModelPath' | 'allowRemoteModels' | 'storage' | 'cacheDir'>;
export interface SmartEngineOptions extends InitializeOptions {
    /**
     * Use one model family's lineup for text generation (`qwen`, `llama`, `smollm`, `phi`; see the
     * catalog's `families`). Each tier still gets one model, sized for the device.
     */
    family?: string;
    /** @deprecated Use `family`. */
    preferredFamily?: string;
    /**
     * Choose the text model per device tier. Values are catalog ids, Hugging Face references
     * (`owner/repo`, `hf:owner/repo@rev:file.gguf`), URLs or WebLLM ids, like `model`:
     * `{ 0: 'smollm2-360m-instruct', 4: 'bartowski/Qwen2.5-7B-Instruct-GGUF' }`. Tiers left out use the lineup.
     */
    tierModels?: TierLineup;
    /**
     * Per-task model choices, e.g. `{ 'speech-to-text': { family: 'moonshine' }, 'image-upscale': { model: 'swin2sr-realworld-x4' } }`.
     * Task models load on first use (or with `prepare(task)`), independently of the text model.
     */
    tasks?: Partial<Record<ModelTask, TaskChoice>>;
    /**
     * Backends to try, in order, when the first one cannot start: e.g. `['acp', 'http-api', 'device']`
     * tries the user's local agent, then their API key, then an on-device model. 'device' means the
     * normal device-routed model.
     */
    fallback?: Array<Engine | 'device'>;
    /** A custom task catalog (speech, vision, image models). Default: the bundled one. */
    taskCatalog?: TaskCatalog;
    /** transformers.js for the speech/vision/image tasks. BrowserEngine and NodeEngine provide it. */
    transformers?: TransformersModule | TransformersLoader;
    /** Node: where task models are cached. Default: $ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR or ~/.cache/ultimate-ai-connector/tasks */
    taskCacheDir?: string;
    prioritizeSpeed?: boolean;
    /** Platform the wrapper runs on. Browser and Node use different tiers. Default: browser. */
    platform?: RuntimePlatform;
    /** Default engine chosen by a platform wrapper (e.g. NodeEngine always uses 'node-native'). */
    engineOverride?: Engine;
    /** @deprecated Use `tierModels`, which also takes catalog ids and Hugging Face references. */
    modelUrls?: Partial<Record<DeviceTier, string>>;
    /**
     * Where models come from:
     *  - 'catalog' (default): the curated, pinned catalog bundled with the package (or `catalog`/`catalogUrl`).
     *  - 'hugging-face-search': live Hub search near the catalog choice. Non-deterministic; opt-in only.
     */
    modelSource?: 'catalog' | 'hugging-face-search';
    /** A custom catalog object (validated by the caller or by `assertValidCatalog`). */
    catalog?: ModelCatalog;
    /** HTTPS URL of a catalog JSON (e.g. hosted in your own Hugging Face repo). Falls back to the bundled one on error. */
    catalogUrl?: string;
    /** Download GGUF files from this Hugging Face organisation instead of the original owners (your mirror). */
    mirrorOrg?: string;
    /** Base URL of the Hub or a compatible mirror. Default https://huggingface.co */
    hubBaseUrl?: string;
    modelResolver?: Pick<HuggingFaceModelResolver, 'resolveGguf'> & Partial<Pick<HuggingFaceModelResolver, 'resolveRepository'>>;
    /** Logger for routing decisions. Pass `false` to silence. Default: console. */
    logger?: SmartModeLogger | false;
    /** Corrections merged over the detected profile (e.g. the real memory on Safari, which hides it). */
    profileOverrides?: Partial<DeviceProfile>;
    /** Extra router preferences: maxTier, minTokensPerSecond, maxDownloadGB, respectDataSaver, respectBattery. */
    routing?: Pick<RouterOptions, 'maxTier' | 'minTokensPerSecond' | 'maxDownloadGB' | 'respectDataSaver' | 'respectBattery'>;
    /**
     * When a model would be downloaded: 'auto' (default) downloads without asking; 'ask' asks first
     * (`onDownloadRequest`, or the 'needs-consent' state a UI answers with `approveDownload()`);
     * 'never' only uses models already on the device. Models already downloaded never ask.
     */
    downloadPolicy?: DownloadPolicy;
    /** Answer a download request yourself (policy 'ask'): resolve true to download. */
    onDownloadRequest?: (request: DownloadRequest) => boolean | Promise<boolean>;
    /** Is this model already on the device? Platform default: the browser's model stores / Node's model folder. */
    isModelCached?: (request: DownloadRequest) => Promise<boolean>;
    /** Where "always allow downloads on this site" is kept. Browser default: localStorage. */
    consentStore?: AccountStore;
    capabilitiesDetector: AbstractCapabilitiesDetector;
    engineFactory: (type: Engine) => AbstractInferenceEngine;
}
type StateListener = (state: AIState) => void;
/**
 * Profiles the device, picks a tier, model and engine, then loads it.
 * The platform wrappers (BrowserEngine, NodeEngine) supply the detector and engine factory.
 */
export declare class SmartModeEngine extends AbstractInferenceEngine {
    private activeEngine;
    private readonly options;
    private readonly modelResolver;
    private readonly logger;
    private resolvedConfig;
    private activeGenerations;
    private initializing;
    /** A use() in progress: the old backend is being released and the new one is not set yet. */
    private switching;
    constructor(options: SmartEngineOptions);
    initialize(options?: InitializeOptions): Promise<void>;
    /** Try the requested backend, then each `fallback` in order (e.g. local agent → your API key → on-device). */
    private initializeWithFallback;
    private doInitialize;
    /** Ask the browser to keep downloaded models (Storage API persistence); never throws. */
    private ensurePersistence;
    private storageSummary;
    /** Route to a model and work out exactly what to download. */
    private plan;
    private load;
    private initializeModelless;
    private resolveCatalog;
    private buildResolvedConfig;
    /** The source chosen with use(); layered over the constructor options. */
    private sourceOptions;
    private chosenSource;
    private readonly listeners;
    private state;
    private plannedDownload;
    private consent;
    private downloadsAllowed;
    private usageTotals;
    /** Context windows learned from the providers' model lists, by model id. */
    private readonly knownWindows;
    /** Constructor options with the source chosen by use() on top. */
    private merged;
    /** Source options from an `initialize({ forceEngine, … })` call (cleared by `use()`). */
    private initSource;
    /** Constructor options, the use() source and initialize()'s source choice, in that order. */
    private sourceSettings;
    /** The text source in use (or that the next request will load). */
    getSource(): AISource;
    /**
     * Switch where text generation runs, at any time: on the device, the browser's built-in AI, the
     * user's key, their account or their local agent. The current text backend is released (task
     * models stay loaded) and the new one is loaded now, unless `{ load: false }`.
     * Resolves with the new state: 'needs-sign-in' (call `signIn()` from a click) and a declined
     * download ('idle', with `error`) are states, not errors; other failures reject.
     */
    use(source: AISource, options?: {
        load?: boolean;
        fallback?: Array<Engine | 'device'>;
    }): Promise<AIState>;
    private switchSource;
    /** A snapshot of everything a UI shows: status, source, progress, pending download, config, account. */
    getState(): AIState;
    /** Call `listener` with every new state. Returns the function that unsubscribes. */
    subscribe(listener: StateListener): () => void;
    private setState;
    private setTaskState;
    private progressReporter;
    private startGenerating;
    private stopGenerating;
    private policyOverride;
    private policy;
    /** The download policy in effect ('auto' unless set in the options or with setDownloadPolicy). */
    getDownloadPolicy(): DownloadPolicy;
    /** Change the download policy for the next model load, e.g. 'ask' while a chat screen is open. `undefined` restores the option. */
    setDownloadPolicy(policy: DownloadPolicy | undefined): void;
    private isCached;
    /** Apply the download policy before a model is downloaded. Throws when the download may not happen. */
    private confirmDownload;
    /** The download waiting for the user's answer, if any. */
    getPendingDownload(): DownloadRequest | undefined;
    /** Allow the pending download. `remember`: never ask again on this site (or for this engine without a consent store). */
    approveDownload(options?: {
        remember?: boolean;
    }): Promise<void>;
    /** Decline the pending download: the load stops with DownloadDeclinedError and nothing is downloaded. */
    declineDownload(): void;
    /** Ask again before downloads (undoes `approveDownload({ remember: true })`). */
    forgetDownloadConsent(): Promise<void>;
    private cancelConsent;
    /**
     * What this user can use, for a source picker. Nothing is downloaded: the device model is only
     * planned, the bridge or installed agents are looked up, and saved accounts are listed.
     */
    detectSources(): Promise<SourceAvailability>;
    /** One device check at a time: overlapping checks (two components, React StrictMode) share it. */
    private deviceDetection?;
    private detectDevice;
    private runDeviceDetection;
    private detectAgent;
    /** A short label for the source in use, e.g. "On this device" or "openai key". */
    describeSource(): string;
    private pendingAccount;
    /**
     * Sign in with the account provider in `account` (or this engine's options) and use it for text
     * generation. Call it from a click or tap: it opens the provider's sign-in window.
     */
    signIn(options?: InitializeOptions): Promise<AccountInfo | undefined>;
    /**
     * Get ready for a sign-in from a click, synchronously, before any await: in browsers this opens the
     * sign-in window now (Safari and Firefox block popups opened after the click). `signIn()` and
     * `addAccount()` call it for you; call it yourself when you await something else first, and call the
     * returned function if you end up not signing in. Does nothing where no window is needed.
     */
    prepareSignIn(_provider?: string): () => void;
    private runSignIn;
    /** Sign in with another account of the same provider and use it, keeping the current one saved. Call from a click. */
    addAccount(options?: InitializeOptions): Promise<AccountInfo | undefined>;
    /** The accounts saved on this device: for one provider, or every provider when left out. */
    listAccounts(provider?: string): Promise<SavedAccount[]>;
    /** Use another saved account (no window opens). Switches the text source to that account's provider when needed. */
    switchAccount(id: string, provider?: string | undefined): Promise<AccountInfo | undefined>;
    /** Sign out of a saved account and forget it on this device. */
    removeAccount(id: string, provider?: string | undefined): Promise<void>;
    /** The saved accounts store (several accounts per provider). */
    accountManager(): AccountManager;
    private accountEngine;
    private accountState;
    /** Sign out of the account in use (forceEngine 'account'). */
    signOut(): Promise<void>;
    /** Whether a user is signed in with the account engine. */
    isSignedIn(): boolean;
    /** Who is signed in (forceEngine 'account'), when the provider says. */
    getAccount(): AccountInfo | undefined;
    /** Models the signed-in account may use, when the provider lists them. */
    listAccountModels(): Promise<Array<{
        id: string;
        name: string;
    }>>;
    /**
     * Models the current source can use, for a model picker: the key's models from the provider
     * (`GET /models`), the signed-in account's models, or, on the device, the catalog's models for
     * this platform. Pick one with `use({ ...source, model })`.
     */
    listModels(options?: {
        signal?: AbortSignal;
    }): Promise<ApiModel[]>;
    /** The loaded text engine; loads the text model first if needed (one call is enough to start). */
    private requireEngine;
    generate(text: string, options?: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    /**
     * Every request reports how it finished, whatever the engine: cloud APIs and agents report
     * their counts; on-device engines get estimates. The counts add up in `getUsage()` and the state.
     */
    private trackFinish;
    /** Tokens used by every request since the engine was created (or `resetUsage()`). Estimates where an engine reports no counts. */
    getUsage(): UsageTotals;
    /** Times the GPU was lost under the text model, and the note kept once it is no longer used. */
    private gpuLosses;
    private gpuDisabled;
    /** A GPU failure under a WebGPU text model (not a cancelled request, not a cloud or CPU engine). */
    private isGpuLoss;
    /**
     * Load the text model again after the GPU was lost under it. A second loss in the same session moves it
     * to the CPU (WASM) for good, as a GPU that keeps resetting (phones) would only fail again. Returns
     * whether the model now runs on the CPU.
     */
    private recoverFromGpuLoss;
    resetUsage(): void;
    /**
     * The context window of the text model in use, when known: the device model's window as the
     * router capped it, the window an agent reports, or a cloud model's from `listModels()`.
     */
    getContextWindow(): number | undefined;
    private currentModelId;
    /**
     * A conversation with memory over this engine: keeps the turns, tracks how full the context is
     * and what each turn used, and drops the oldest turns when the next would not fit.
     */
    conversation(options?: ConversationOptions): Conversation;
    /** The connected agent's own settings (model, mode, reasoning level…), forceEngine 'acp'. */
    getAgentConfigOptions(): Promise<AcpConfigOption[]>;
    /** Choose one of the agent's settings, e.g. `setAgentConfigOption('model', 'sonnet')`. */
    setAgentConfigOption(id: string, value: string | boolean): Promise<AcpConfigOption[]>;
    getLastMetrics(): import("../engine.js").GenerationMetrics | null;
    private disposeActive;
    dispose(): Promise<void>;
    private readonly taskEngines;
    private readonly taskOptions;
    private remoteTaskCatalog?;
    /** The `tasks` section of `catalogUrl`, when it has one (fetched once, validated, else ignored with a warning). */
    private taskCatalog;
    /** The engine behind a task (created on first access, not loaded). For advanced use. */
    task<T extends ModelTask>(task: T): TaskEngineMap[T];
    /**
     * Load a task's model now instead of on first use, or with `dryRun` only decide which model,
     * device and precision it would use. Returns what was chosen.
     */
    prepare(task: ModelTask, options?: TaskInitializeOptions): Promise<TaskResolvedConfig>;
    /** What a task resolved to (model, device, download size), or null before `prepare`/first use. */
    getTaskConfig(task: ModelTask): TaskResolvedConfig | null;
    /** Which tasks this device can run and with which model. Nothing is downloaded. */
    getTaskSupport(): Promise<Record<ModelTask | UnsupportedTask, TaskSupport>>;
    private ready;
    /** Speech → text (Whisper / Moonshine). */
    transcribe(...args: Parameters<TaskEngineMap['speech-to-text']['transcribe']>): Promise<import("../tasks/index.js").Transcription>;
    /** Text → speech audio. */
    speak(...args: Parameters<TaskEngineMap['text-to-speech']['speak']>): Promise<import("../tasks/index.js").SpeechAudio>;
    /** Text → embedding vectors. */
    embed(...args: Parameters<TaskEngineMap['embeddings']['embed']>): Promise<number[][]>;
    /** Rank documents by semantic similarity to a query. */
    rank(...args: Parameters<TaskEngineMap['embeddings']['rank']>): Promise<import("../tasks/index.js").RankedDocument[]>;
    /** Image → caption. */
    caption(...args: Parameters<TaskEngineMap['image-to-text']['caption']>): Promise<string>;
    /** Ask a question about one or more images. */
    ask(...args: Parameters<TaskEngineMap['image-text-to-text']['ask']>): Promise<string>;
    /** Image → labels with scores. */
    classify(...args: Parameters<TaskEngineMap['image-classification']['classify']>): Promise<import("../tasks/index.js").Classification[]>;
    /** Image → objects with boxes. */
    detect(...args: Parameters<TaskEngineMap['object-detection']['detect']>): Promise<import("../tasks/index.js").Detection[]>;
    /** Image → sharper image, 2× or 4× larger (super-resolution). */
    upscale(...args: Parameters<TaskEngineMap['image-upscale']['upscale']>): Promise<import("../tasks/index.js").UpscaledImage>;
    /** Text → image (on-device on capable WebGPU devices, or via `tasks['text-to-image'].apiConfig`). */
    generateImage(...args: Parameters<TaskEngineMap['text-to-image']['generate']>): Promise<import("../tasks/index.js").GeneratedImage>;
    /** Video (or frames) → description. */
    describeVideo(...args: Parameters<TaskEngineMap['video-to-text']['describe']>): Promise<import("../tasks/index.js").VideoDescription>;
    /**
     * One entry point for every task: `run('speech-to-text', audio)`, `run('image-upscale', image)`,
     * `run('text-generation', prompt)`. Same arguments and results as the named methods.
     */
    run<T extends RunnableTask>(task: T, ...args: Parameters<TaskCalls[T]>): ReturnType<TaskCalls[T]>;
    clearCache(): Promise<void>;
    getResolvedConfig(): ResolvedConfig | null;
}
/** Every task `run()` accepts, with the arguments and result of its named method. */
export interface TaskCalls {
    'text-generation': SmartModeEngine['generate'];
    'speech-to-text': SmartModeEngine['transcribe'];
    'text-to-speech': SmartModeEngine['speak'];
    embeddings: SmartModeEngine['embed'];
    'image-to-text': SmartModeEngine['caption'];
    'image-text-to-text': SmartModeEngine['ask'];
    'image-classification': SmartModeEngine['classify'];
    'object-detection': SmartModeEngine['detect'];
    'image-upscale': SmartModeEngine['upscale'];
    'text-to-image': SmartModeEngine['generateImage'];
    'video-to-text': SmartModeEngine['describeVideo'];
}
export type RunnableTask = keyof TaskCalls;
export {};
