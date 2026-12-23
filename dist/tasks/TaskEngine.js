import { TaskRouter, TIER_NAMES, } from './deps.js';
import { MODEL_CACHE_NAMES, ModelStorage, resolveSharing } from './deps.js';
import { detectProfile, loadTransformers, progressReporter } from './runtime.js';
import { createTaskModelCache } from './storage.js';
import { errorReason, webgpuFallbackWarning, withoutWebGPU } from '../utils/webgpuFallback.js';
/** Base class for every on-device task engine. */
export class TaskEngine {
    task;
    options;
    selection = null;
    /** The device profile used for the current selection (re-planned from it when WebGPU fails). */
    detected = null;
    transformers = null;
    platform = 'browser';
    initialized = false;
    storageInfo;
    initializing = null;
    constructor(task, options = {}) {
        this.task = task;
        this.options = options;
    }
    async initialize(init = {}) {
        if (this.initialized)
            return;
        this.initializing ??= this.doInitialize(init).finally(() => {
            this.initializing = null;
        });
        return this.initializing;
    }
    async doInitialize(init) {
        const { profile, platform } = await this.profile();
        this.platform = platform;
        this.detected = { profile, platform };
        this.selection = TaskRouter.select(this.task, profile, {
            platform,
            catalog: this.options.catalog,
            model: this.options.model,
            family: this.options.family,
            tierModels: this.options.tierModels,
            device: this.options.device,
            dtype: this.options.dtype,
            maxTier: this.options.maxTier,
            memoryShare: this.options.memoryShare,
        });
        if (init.dryRun)
            return;
        this.transformers = await loadTransformers(this.options.transformers);
        this.configureEnvironment(this.transformers);
        try {
            await this.loadSelection(init.onProgress);
        }
        catch (error) {
            // Some browsers report WebGPU but cannot run ONNX models on it (Safari today): use the CPU instead.
            if (!this.useWasmInstead(error))
                throw error;
            await this.release().catch(() => undefined);
            await this.loadSelection(init.onProgress).catch(cpuError => { throw bothFailed(error, cpuError); });
        }
        init.onProgress?.({ progress: 1, text: `${this.selection.model.name} ready on ${this.selection.device}` });
        this.initialized = true;
    }
    /** Load the current selection: the pinned revision and the cache location are set up the same way every time. */
    async loadSelection(onProgress) {
        const selection = this.selection;
        const storageEnv = { ...await this.storageEnvironment(selection.model.id), ...this.sourceEnvironment(selection.model) };
        await withPinnedRevision(this.transformers, selection.model.revision, () => this.load(this.transformers, selection, progressReporter(onProgress)), storageEnv);
    }
    /**
     * Run model work. If it fails on WebGPU, reload the model on the CPU (WASM) and run it once more, so a browser
     * with a half-working GPU stack (Safari) still gets an answer. Errors on other devices pass through untouched.
     */
    async withWasmFallback(run) {
        try {
            return await run();
        }
        catch (error) {
            if (!this.useWasmInstead(error))
                throw error;
            await this.release().catch(() => undefined);
            try {
                await this.loadSelection();
                return await run();
            }
            catch (cpuError) {
                throw bothFailed(error, cpuError);
            }
        }
    }
    /**
     * After a WebGPU failure, switch the selection to the WASM (CPU) backend. Returns false when that is not
     * possible: not on WebGPU, the model needs WebGPU, or the device was forced by the caller.
     */
    useWasmInstead(error) {
        const selection = this.selection;
        if (!selection || !this.detected || selection.device !== 'webgpu' || selection.model.requiresWebGPU || this.options.device === 'webgpu')
            return false;
        // Plan again as for a device without WebGPU (as SmartModeEngine does for text models), so the router can pick
        // a model that suits the CPU. A model the caller chose explicitly stays.
        const { profile, platform } = this.detected;
        const cpuProfile = withoutWebGPU(profile);
        let replanned;
        try {
            replanned = TaskRouter.select(this.task, cpuProfile, {
                platform,
                catalog: this.options.catalog,
                model: this.options.model,
                family: this.options.family,
                tierModels: this.options.tierModels,
                device: 'wasm',
                dtype: this.options.dtype,
                maxTier: this.options.maxTier,
                memoryShare: this.options.memoryShare,
            });
        }
        catch {
            return false;
        }
        const outcome = replanned.model.id !== selection.model.id ? `switched to ${replanned.model.name}` : '';
        this.selection = { ...replanned, warnings: [...selection.warnings, ...replanned.warnings, webgpuFallbackWarning(selection.model.name, error, outcome)] };
        return true;
    }
    async profile() {
        let detected;
        if (this.options.capabilitiesDetector) {
            detected = { profile: await this.options.capabilitiesDetector.getProfile(), platform: this.options.platform ?? 'browser' };
        }
        else {
            detected = await detectProfile();
            if (this.options.platform)
                detected.platform = this.options.platform;
        }
        const overrides = this.options.profileOverrides;
        if (overrides) {
            detected.profile = {
                ...detected.profile,
                ...overrides,
                capabilities: { ...detected.profile.capabilities, ...overrides.capabilities },
            };
            if (overrides.memoryGB !== undefined && overrides.usableMemoryGB === undefined) {
                detected.profile.usableMemoryGB = overrides.memoryGB * (detected.platform === 'node' ? 0.7 : 0.75);
            }
        }
        return detected;
    }
    /**
     * transformers.js cache settings are global, so they are applied only while this engine loads
     * (downloads happen during load), under the same lock as revision pinning.
     */
    async storageEnvironment(_modelId) {
        const storage = this.options.storage;
        const env = {};
        if (this.platform === 'node') {
            const cacheDir = this.options.cacheDir ?? await defaultNodeTaskCacheDir();
            env.cacheDir = cacheDir;
            if (storage?.cache === false)
                env.useFSCache = false;
            this.storageInfo = { sharing: 'site-only', cacheDir };
            return env;
        }
        const sharing = resolveSharing(storage, globalThis.location?.origin);
        env.cacheKey = MODEL_CACHE_NAMES.tasks;
        env.experimental_useCrossOriginStorage = false; // never let transformers.js share with '*' on its own
        if (storage?.cache === false) {
            env.useBrowserCache = false;
            env.useCustomCache = false;
        }
        else if (sharing.mode === 'shared' && typeof globalThis.caches !== 'undefined') {
            env.useCustomCache = true;
            env.customCache = createTaskModelCache(sharing);
        }
        else {
            env.useCustomCache = false;
        }
        let persisted;
        if (storage?.cache !== false) {
            const result = await new ModelStorage().requestPersistence(storage?.persist ?? 'auto').catch(() => undefined);
            persisted = result?.persisted;
        }
        this.storageInfo = {
            sharing: sharing.mode === 'site-only' ? 'site-only' : sharing.origins === '*' ? 'shared' : 'allowlist',
            persisted,
        };
        return env;
    }
    configureEnvironment(t) {
        const env = t.env;
        if (!env)
            return;
        if (this.options.hubBaseUrl)
            env.remoteHost = this.options.hubBaseUrl.replace(/\/?$/, '/');
        if (this.options.localModelPath) {
            env.localModelPath = this.options.localModelPath;
            env.allowLocalModels = true;
        }
        if (this.options.allowRemoteModels === false)
            env.allowRemoteModels = false;
    }
    /** Repository to download, after applying `mirrorOrg`. */
    repo(selection = this.requireSelection()) {
        const model = selection.model;
        // Models the app brought (repos, folder URLs, local folders) are loaded exactly as given.
        if (model.custom || model.baseUrl || model.localPath || !this.options.mirrorOrg)
            return model.repo;
        const [, name] = model.repo.split('/');
        return `${this.options.mirrorOrg}/${name}`;
    }
    /** transformers.js settings for models in a folder URL or a local folder (applied only while loading). */
    sourceEnvironment(model) {
        if (model.baseUrl)
            return { remoteHost: model.baseUrl, remotePathTemplate: '{model}/', allowRemoteModels: true };
        if (model.localPath)
            return { localModelPath: model.localPath, allowLocalModels: true, allowRemoteModels: false };
        return {};
    }
    pretrained(selection, progress) {
        return {
            device: selection.device,
            dtype: selection.dtype,
            revision: selection.model.revision,
            ...(progress ? { progress_callback: progress } : {}),
        };
    }
    requireSelection() {
        if (!this.selection)
            throw new Error(`${this.task} engine not initialized. Call initialize() first.`);
        return this.selection;
    }
    requireReady() {
        if (!this.initialized)
            throw new Error(`${this.task} engine not initialized. Call initialize() first (dryRun does not load a model).`);
    }
    isInitialized() {
        return this.initialized;
    }
    getResolvedConfig() {
        const s = this.selection;
        if (!s)
            return null;
        return {
            task: this.task,
            platform: s.platform,
            tier: s.tier,
            tierName: TIER_NAMES[s.tier],
            model: { id: s.model.id, name: s.model.name, repo: this.repo(s), revision: s.model.revision, license: s.model.license, languages: s.model.languages, userSelected: s.userSelected, ...(s.model.baseUrl ? { baseUrl: s.model.baseUrl } : {}), ...(s.model.localPath ? { localPath: s.model.localPath } : {}) },
            device: s.device,
            dtype: s.dtype,
            downloadMB: s.downloadMB,
            estimatedMemoryGB: Math.round(s.estimatedMemoryGB * 100) / 100,
            warnings: s.warnings,
            routing: { reasons: s.reasons, candidates: s.candidates },
            storage: this.storageInfo,
            state: { isInitialized: this.initialized },
        };
    }
    async dispose() {
        await this.release();
        this.initialized = false;
    }
}
/** Shared base for engines backed by a single transformers.js pipeline. */
export class PipelineTaskEngine extends TaskEngine {
    pipe = null;
    async load(t, selection, progress) {
        if (!selection.model.pipelineTask)
            throw new Error(`${selection.model.name} cannot run as a pipeline for ${this.task}`);
        this.pipe = await t.pipeline(selection.model.pipelineTask, this.repo(selection), this.pretrained(selection, progress));
    }
    /** Run the pipeline with the WebGPU → WASM fallback. */
    runPipe(...args) {
        return this.withWasmFallback(() => this.pipe(...args));
    }
    async release() {
        await this.pipe?.dispose?.();
        this.pipe = null;
    }
}
let loadLock = Promise.resolve();
/**
 * transformers.js 4.x discovers pipeline files (config.json) from the default branch even when a
 * `revision` is passed, so a pinned model would partly load from `main`. While loading, bake the
 * revision into the URL template so every request goes to the pinned commit. Loads are serialised
 * because the template is global.
 */
export async function withPinnedRevision(t, revision, load, envOverrides = {}) {
    const env = t?.env;
    if (!env)
        return load();
    const pin = Boolean(revision && revision !== 'main' && typeof env.remotePathTemplate === 'string' && env.remotePathTemplate.includes('{revision}'));
    if (!pin && Object.keys(envOverrides).length === 0)
        return load();
    const run = loadLock.then(async () => {
        const overrides = { ...envOverrides };
        if (pin)
            overrides.remotePathTemplate = env.remotePathTemplate.replaceAll('{revision}', encodeURIComponent(revision));
        const saved = Object.fromEntries(Object.keys(overrides).map(key => [key, env[key]]));
        Object.assign(env, overrides);
        try {
            return await load();
        }
        finally {
            Object.assign(env, saved);
        }
    });
    loadLock = run.catch(() => undefined);
    return run;
}
/** Node default for task models: outside node_modules so reinstalls keep them. */
export async function defaultNodeTaskCacheDir() {
    const env = globalThis.process?.env ?? {};
    if (env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR)
        return env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR;
    const osModule = 'node:os';
    const pathModule = 'node:path';
    const os = await import(/* @vite-ignore */ osModule);
    const path = await import(/* @vite-ignore */ pathModule);
    return path.join(os.homedir(), '.cache', 'ultimate-ai-connector', 'tasks');
}
/**
 * WebGPU failed and the CPU (WASM) retry failed too. Both reasons are kept: ONNX Runtime reports the last error
 * recorded in its shared runtime, which after a GPU failure can be the GPU's own message again.
 */
function bothFailed(gpuError, cpuError) {
    const error = new Error(`WebGPU failed (${errorReason(gpuError)}) and running on the CPU (WASM) failed too (${errorReason(cpuError)}). Reload the page to start the AI runtime again.`);
    error.cause = cpuError;
    return error;
}
//# sourceMappingURL=TaskEngine.js.map