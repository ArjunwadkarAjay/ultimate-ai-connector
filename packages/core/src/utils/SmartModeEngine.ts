import {
    Engine,
    InitializeOptions,
    AbstractInferenceEngine,
    GenerateOptions,
    GenerateResponse,
    ResolvedConfig,
    ResolvedWebGPUModel,
} from '../engine.js';
import { AbstractCapabilitiesDetector, DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { SmartConfig, SmartRouter } from './SmartRouter.js';
import { HuggingFaceModelResolver } from './HuggingFaceModelResolver.js';
import { PerformanceEstimator } from './PerformanceEstimator.js';
import { DeviceTier, RuntimePlatform, TIER_NAMES } from './ModelRegistry.js';
import type { RouterOptions } from './SmartRouter.js';
import { ModelReference, parseModelReference } from '../catalog/ModelReference.js';
import { ModelStorage } from '../storage/ModelStorage.js';
import { resolveSharing } from '../storage/StorageOptions.js';
import { DEFAULT_MODEL_CATALOG, getGgufUrl, loadRemoteCatalog, ModelCatalog } from '../catalog/ModelCatalog.js';
import type { TierLineup } from '../catalog/Lineup.js';
import { ModelTask, TaskCatalog, validateTaskCatalog } from '../catalog/TaskCatalog.js';
import { TaskRouter, TaskSupport } from './TaskRouter.js';
import type { UnsupportedTask } from '../catalog/TaskCatalog.js';
import { createTaskEngine, TaskEngineMap } from '../tasks/index.js';
import type { TaskEngineOptions, TaskInitializeOptions, TaskResolvedConfig } from '../tasks/TaskEngine.js';
import type { ImageGeneratorOptions } from '../tasks/engines/ImageGenerator.js';
import type { TransformersLoader, TransformersModule } from '../tasks/runtime.js';
import type { AccountInfo } from '../account/types.js';

export interface SmartModeLogger {
    info(...args: unknown[]): void;
    warn(...args: unknown[]): void;
}

/** Model choices for one task (speech-to-text, image-upscale, …). */
export type TaskChoice = Pick<ImageGeneratorOptions,
    | 'model' | 'family' | 'tierModels' | 'device' | 'dtype' | 'memoryShare' | 'apiConfig' | 'prefer'
    | 'mirrorOrg' | 'hubBaseUrl' | 'localModelPath' | 'allowRemoteModels' | 'storage' | 'cacheDir'>;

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
    capabilitiesDetector: AbstractCapabilitiesDetector;
    engineFactory: (type: Engine) => AbstractInferenceEngine;
}

/** Engines that run a model without the catalog (provider-hosted or built into the browser). */
const MODELLESS_ENGINES: Engine[] = ['native', 'http-api', 'acp', 'account'];

/** The sign-in methods of the 'account' engine. */
type AccountCapable = AbstractInferenceEngine & {
    signIn(options?: InitializeOptions): Promise<AccountInfo | undefined>;
    signOut(): Promise<void>;
    isSignedIn(): boolean;
    getAccount(): AccountInfo | undefined;
    listModels(): Promise<Array<{ id: string; name: string }>>;
};

function isAccountCapable(engine: AbstractInferenceEngine | null): engine is AccountCapable {
    return typeof (engine as Partial<AccountCapable> | null)?.signIn === 'function';
}

interface LoadPlan {
    config: SmartConfig;
    modelUrl?: string;
    modelSha256?: string;
    modelSizeBytes?: number;
    webllmModelId?: string;
    urlSource: ResolvedConfig['urlSource'];
}

const silentLogger: SmartModeLogger = { info: () => undefined, warn: () => undefined };

/**
 * Profiles the device, picks a tier, model and engine, then loads it.
 * The platform wrappers (BrowserEngine, NodeEngine) supply the detector and engine factory.
 */
export class SmartModeEngine extends AbstractInferenceEngine {
    private activeEngine: AbstractInferenceEngine | null = null;
    private readonly options: SmartEngineOptions;
    private readonly modelResolver: Pick<HuggingFaceModelResolver, 'resolveGguf'> & Partial<Pick<HuggingFaceModelResolver, 'resolveRepository'>>;
    private readonly logger: SmartModeLogger;
    private resolvedConfig: ResolvedConfig | null = null;
    private activeGenerations = 0;
    private initializing: Promise<void> | null = null;

    constructor(options: SmartEngineOptions) {
        super();
        this.options = options;
        this.modelResolver = options.modelResolver ?? new HuggingFaceModelResolver();
        this.logger = options.logger === false ? silentLogger : options.logger ?? console;
    }

    async initialize(options?: InitializeOptions): Promise<void> {
        if (this.initialized) return;
        // Concurrent initialize() calls share one load instead of downloading twice.
        if (!this.initializing) {
            this.initializing = this.initializeWithFallback(options).finally(() => {
                this.initializing = null;
            });
        }
        return this.initializing;
    }

    /** Try the requested backend, then each `fallback` in order (e.g. local agent → your API key → on-device). */
    private async initializeWithFallback(options: InitializeOptions = {}): Promise<void> {
        const chain = (options as SmartEngineOptions).fallback ?? this.options.fallback ?? [];
        try {
            await this.doInitialize(options);
            return;
        } catch (error) {
            if (chain.length === 0) throw error;
            const failures = [`${options.forceEngine ?? this.options.forceEngine ?? 'device'}: ${(error as Error)?.message ?? error}`];
            for (const next of chain) {
                try {
                    await this.doInitialize({ ...options, forceEngine: next === 'device' ? undefined : next });
                    this.resolvedConfig?.warnings.unshift(`Fell back to ${next} (${failures.join('; ')}).`);
                    this.logger.warn(`[ultimate-ai-connector] Fell back to ${next}: ${failures.join('; ')}`);
                    return;
                } catch (nextError) {
                    failures.push(`${next}: ${(nextError as Error)?.message ?? nextError}`);
                }
            }
            throw new Error(`No backend could be started. ${failures.join(' | ')}`);
        }
    }

    private async doInitialize(options: InitializeOptions = {}): Promise<void> {
        let opts: SmartEngineOptions = { ...this.options, ...options };
        const platform: RuntimePlatform = this.options.platform ?? 'browser';
        const warnings: string[] = [];
        let catalog = await this.resolveCatalog(warnings);
        const profile = applyOverrides(await this.options.capabilitiesDetector.getProfile(), this.options.profileOverrides);
        let tierPicked = false;
        const tierModels = { ...this.options.modelUrls, ...opts.tierModels };
        if (!opts.model && Object.keys(tierModels).length > 0) {
            const { tier } = SmartRouter.decideTier(profile, platform, { ...this.options.routing, prioritizeSpeed: opts.prioritizeSpeed });
            const picked = tierModels[tier];
            if (picked) {
                opts = { ...opts, model: picked };
                tierPicked = true;
            }
        }
        let hfReference: Extract<ModelReference, { kind: 'hf' }> | undefined;
        const modelChoice = opts.model;
        if (modelChoice) {
            // An explicit model wins over a family lineup.
            opts = { ...opts, family: undefined, preferredFamily: undefined };
            const reference = parseModelReference(modelChoice, catalog.models.map(m => m.id));
            switch (reference.kind) {
                case 'catalog':
                    // Pin every tier to the chosen model; the router still picks the engine and checks fit.
                    catalog = pinCatalogTo(catalog, reference.id);
                    break;
                case 'url':
                    opts = { ...opts, modelUrl: reference.url };
                    break;
                case 'local':
                    opts = { ...opts, modelUrl: reference.path };
                    break;
                case 'mlc':
                    opts = { ...opts, webllmModelId: reference.modelId, forceEngine: opts.forceEngine ?? 'webgpu' };
                    break;
                case 'hf':
                    hfReference = reference;
                    break;
            }
        }
        const requestedEngine = opts.forceEngine ?? this.options.engineOverride;

        if (requestedEngine && MODELLESS_ENGINES.includes(requestedEngine)) {
            await this.initializeModelless(requestedEngine, opts, profile, platform, catalog, warnings);
            return;
        }

        if (opts.webllmModelId && opts.forceEngine === 'webgpu' && !profile.capabilities.hasWebGPU) {
            throw new Error(`Model "${opts.webllmModelId}" needs WebGPU, which this browser does not provide. Use a GGUF model instead.`);
        }
        let plan = await this.plan(profile, platform, catalog, opts, opts.forceEngine ?? requestedEngine, warnings, hfReference);
        if (tierPicked && plan.urlSource !== 'webllm-catalog') plan = { ...plan, urlSource: 'tier-override' };
        this.logger.info(`[ultimate-ai-connector] ${TIER_NAMES[plan.config.tier]} → ${plan.config.model.name} on ${plan.config.engine}`);

        if (opts.dryRun) {
            this.resolvedConfig = this.buildResolvedConfig(plan, profile, catalog, warnings, false);
            return;
        }

        const persisted = await this.ensurePersistence(opts, platform, warnings);
        try {
            await this.load(plan, opts, profile);
        } catch (error) {
            const canFallBack = plan.config.engine === 'webgpu' && opts.forceEngine !== 'webgpu';
            await this.disposeActive();
            if (!canFallBack) throw error;
            const reason = error instanceof Error ? error.message : String(error);
            this.logger.warn(`[ultimate-ai-connector] WebGPU load failed (${reason}); falling back to WASM.`);
            warnings.push(`WebGPU load failed (${reason}); fell back to WASM.`);
            plan = await this.plan({ ...profile, capabilities: { ...profile.capabilities, hasWebGPU: false } },
                platform, catalog, opts, 'wasm', warnings, hfReference);
            await this.load(plan, opts, profile);
        }

        this.resolvedConfig = this.buildResolvedConfig(plan, profile, catalog, warnings, true);
        this.resolvedConfig.storage = this.storageSummary(opts, platform, plan.config.engine, persisted, warnings);
        this.resolvedConfig.warnings = [...new Set(warnings)];
        this.initialized = true;
    }

    /** Ask the browser to keep downloaded models (Storage API persistence); never throws. */
    private async ensurePersistence(opts: SmartEngineOptions, platform: RuntimePlatform, warnings: string[]): Promise<boolean | undefined> {
        if (platform !== 'browser' || opts.storage?.cache === false) return undefined;
        try {
            const result = await new ModelStorage().requestPersistence(opts.storage?.persist ?? 'auto');
            if (!result.persisted && result.requested) warnings.push(`Persistent storage not granted (${result.reason}); the browser may evict downloaded models when space runs low.`);
            return result.persisted;
        } catch {
            return undefined;
        }
    }

    private storageSummary(opts: SmartEngineOptions, platform: RuntimePlatform, engine: Engine, persisted: boolean | undefined, warnings: string[]): NonNullable<ResolvedConfig['storage']> {
        const sharing = resolveSharing(opts.storage, (globalThis as any).location?.origin);
        const label = sharing.mode === 'site-only' ? 'site-only' : sharing.origins === '*' ? 'shared' : 'allowlist';
        if (platform !== 'browser') return { sharing: label, crossOriginStorage: 'not-applicable' };
        const reported = (this.activeEngine as AbstractInferenceEngine & { getStorageInfo?: () => { crossOriginStorage?: string; cached?: boolean } }).getStorageInfo?.();
        if (reported?.cached === false && opts.storage?.cache !== false) {
            warnings.push('Not enough browser storage to cache the model (storage full, or a private window), so it was loaded without caching and will download again next time.');
        }
        if (sharing.mode === 'site-only') return { sharing: label, persisted, crossOriginStorage: 'off', ...(reported?.cached === false ? { cached: false } : {}) };
        if (!reported) {
            warnings.push(`${engine} models cannot use Cross-Origin Storage yet; this model stays private to this site.`);
            return { sharing: label, persisted, crossOriginStorage: 'unsupported-engine' };
        }
        return { sharing: label, persisted, crossOriginStorage: (reported.crossOriginStorage ?? 'off') as NonNullable<ResolvedConfig['storage']>['crossOriginStorage'], ...(reported.cached === false ? { cached: false } : {}) };
    }

    /** Route to a model and work out exactly what to download. */
    private async plan(
        profile: DeviceProfile,
        platform: RuntimePlatform,
        catalog: ModelCatalog,
        opts: SmartEngineOptions,
        engine: Engine | undefined,
        warnings: string[],
        hfReference?: Extract<ModelReference, { kind: 'hf' }>,
    ): Promise<LoadPlan> {
        const route = (forced?: Engine) => SmartRouter.selectBestConfiguration(profile, {
            ...this.options.routing,
            platform,
            family: opts.family ?? opts.preferredFamily,
            prioritizeSpeed: opts.prioritizeSpeed,
            engine: forced,
            catalog,
        });

        let config = await route(engine);
        if (!config) {
            throw new Error(`No model in catalog ${catalog.version} matches family "${opts.family ?? opts.preferredFamily ?? 'any'}" for engine ${engine ?? 'auto'}`);
        }
        warnings.push(...config.warnings);

        if (hfReference) {
            if (config.engine === 'webgpu') {
                if (opts.forceEngine === 'webgpu') throw new Error('Hugging Face GGUF repositories cannot be loaded by the WebGPU engine; use a WebLLM "-MLC" id instead');
                config = (await route('wasm'))!;
            }
            const resolver = this.modelResolver.resolveRepository
                ? this.modelResolver as Required<typeof this.modelResolver>
                : new HuggingFaceModelResolver();
            const resolution = await resolver.resolveRepository(hfReference.repo, {
                revision: hfReference.revision,
                file: hfReference.file,
                profile: platform === 'node' ? profile : { ...profile, capabilities: { ...profile.capabilities, hasWebGPU: false } },
                platform,
                contextWindow: config.maxContextWindow,
                hubBaseUrl: opts.hubBaseUrl,
            });
            const performanceEstimate = resolution.performanceEstimate ?? config.performanceEstimate;
            if (!performanceEstimate.canRun) {
                warnings.push(`${resolution.repository}/${resolution.file} may not fit this device: ${performanceEstimate.incompatibilityReason}`);
            }
            return {
                config: {
                    ...config,
                    model: { ...resolution.model, contextWindow: config.maxContextWindow },
                    performanceEstimate,
                    estimatedTokensPerSec: performanceEstimate.estimatedTokensPerSec,
                },
                modelUrl: resolution.url,
                modelSizeBytes: resolution.sizeBytes,
                urlSource: 'user-override',
            };
        }

        const overrideUrl = opts.modelUrl;
        if (overrideUrl) {
            if (config.engine === 'webgpu') {
                if (opts.forceEngine === 'webgpu') throw new Error('modelUrl/modelUrls point to GGUF files, which the WebGPU engine cannot load');
                config = (await route('wasm'))!;
            }
            return {
                config,
                modelUrl: overrideUrl,
                modelSha256: opts.modelSha256,
                modelSizeBytes: opts.modelSizeBytes,
                urlSource: 'user-override',
            };
        }

        if (config.engine === 'webgpu') {
            const userModelId = opts.webllmModel?.model_id ?? opts.webllmModelId;
            return {
                config,
                webllmModelId: userModelId ?? config.mlcModelId ?? config.catalogModel.mlc!.modelId,
                urlSource: userModelId ? 'user-override' : 'catalog',
            };
        }

        if (opts.modelSource === 'hugging-face-search') {
            try {
                const resolution = await this.modelResolver.resolveGguf(config.modelSearch, {
                    profile: { ...profile, capabilities: { ...profile.capabilities, hasWebGPU: false } },
                    contextWindow: config.maxContextWindow,
                });
                const performanceEstimate = platform === 'node'
                    ? PerformanceEstimator.assessNode(resolution.model, profile, config.maxContextWindow)
                    : PerformanceEstimator.assess(resolution.model,
                        { ...profile, capabilities: { ...profile.capabilities, hasWebGPU: false } }, config.maxContextWindow);
                return {
                    config: {
                        ...config,
                        model: resolution.model,
                        performanceEstimate,
                        estimatedTokensPerSec: performanceEstimate.estimatedTokensPerSec,
                    },
                    modelUrl: resolution.url,
                    modelSizeBytes: resolution.sizeBytes,
                    urlSource: resolution.source,
                };
            } catch (error) {
                const reason = error instanceof Error ? error.message : String(error);
                warnings.push(`Hugging Face search failed (${reason}); used the catalog model instead.`);
                this.logger.warn(`[ultimate-ai-connector] Hugging Face search failed (${reason}); using catalog model.`);
            }
        }

        const gguf = config.catalogModel.gguf!;
        return {
            config,
            modelUrl: getGgufUrl(gguf, { mirrorOrg: opts.mirrorOrg, hubBaseUrl: opts.hubBaseUrl }),
            modelSha256: gguf.sha256,
            modelSizeBytes: gguf.sha256 ? gguf.sizeBytes : undefined,
            urlSource: 'catalog',
        };
    }

    private async load(plan: LoadPlan, opts: SmartEngineOptions, profile: DeviceProfile): Promise<void> {
        const { config } = plan;
        this.activeEngine = this.options.engineFactory(config.engine);
        const discoveryOnWebGPU = config.engine === 'webgpu' && opts.modelSource === 'hugging-face-search' &&
            !opts.webllmModelId && !opts.webllmModel;

        await this.activeEngine.initialize({
            ...stripSmartOptions(opts),
            modelUrl: plan.modelUrl,
            modelSha256: plan.modelSha256,
            modelSizeBytes: plan.modelSizeBytes,
            webllmModelId: discoveryOnWebGPU ? undefined : plan.webllmModelId,
            webllmModel: opts.webllmModel,
            webgpuModelSearch: discoveryOnWebGPU ? config.modelSearch : undefined,
            webgpuMemoryBudgetGB: profile.usableMemoryGB ?? profile.memoryGB * 0.75,
            webgpuFeatures: profile.capabilities.webgpuFeatures,
            webgpuBufferSizeBytes: profile.capabilities.maxStorageBufferBindingSize,
            contextWindow: config.maxContextWindow,
        });

        if (config.engine === 'webgpu') {
            const selected = (this.activeEngine as AbstractInferenceEngine & {
                getResolvedModel?: () => ResolvedWebGPUModel | undefined;
            }).getResolvedModel?.();
            if (selected && discoveryOnWebGPU) {
                const { modelUrl, modelId, ...model } = selected;
                plan.config = {
                    ...config,
                    model,
                    maxContextWindow: model.contextWindow,
                    performanceEstimate: PerformanceEstimator.assess(model, profile, model.contextWindow),
                };
                plan.config.estimatedTokensPerSec = plan.config.performanceEstimate.estimatedTokensPerSec;
                plan.webllmModelId = modelId;
                plan.modelUrl = modelUrl;
                plan.urlSource = 'webllm-catalog';
            }
        }
    }

    private async initializeModelless(
        engine: Engine,
        opts: SmartEngineOptions,
        profile: DeviceProfile,
        platform: RuntimePlatform,
        catalog: ModelCatalog,
        warnings: string[],
    ): Promise<void> {
        if (engine === 'http-api' && !opts.apiConfig) throw new Error("forceEngine 'http-api' requires apiConfig");
        if (engine === 'acp' && !opts.agent) throw new Error("forceEngine 'acp' requires agent, e.g. { name: 'opencode' }");
        if (engine === 'account' && !opts.account) throw new Error("forceEngine 'account' requires account, e.g. { provider: 'openrouter' }");
        const tier = SmartRouter.selectTier(profile, platform, { ...this.options.routing, prioritizeSpeed: opts.prioritizeSpeed });
        const name = engine === 'http-api'
            ? `${opts.apiConfig!.provider}:${opts.apiConfig!.modelName ?? 'default'}`
            : engine === 'acp' ? `agent:${opts.agent!.name ?? opts.agent!.command}`
                : engine === 'account' ? `account:${opts.account!.provider}:${opts.account!.model ?? 'default'}` : 'Built-in browser model';
        if (engine === 'account') warnings.push(`Prompts go to ${opts.account!.provider}; usage is billed to the account the user signed in with.`);
        if (engine === 'acp') {
            const agentName = opts.agent!.name ?? opts.agent!.command;
            warnings.push(agentName === 'on-device'
                ? 'Prompts go to ultimate-ai-connector running on this computer.'
                : agentName === 'byok'
                    ? 'Prompts go to your AI provider with your API key, from this computer.'
                    : `Prompts go to the ${agentName} agent on this computer, which may send them to its own cloud model.`);
        }

        if (!opts.dryRun) {
            // signIn() already created and signed in the account engine (in the user's click); reuse it.
            const pending = engine === 'account' ? this.pendingAccount : null;
            this.pendingAccount = null;
            this.activeEngine = pending ?? this.options.engineFactory(engine);
            try {
                await this.activeEngine.initialize(stripSmartOptions(opts));
            } catch (error) {
                await this.disposeActive();
                throw error;
            }
        }

        this.resolvedConfig = {
            tier,
            tierName: TIER_NAMES[tier],
            engine,
            isCloudFallback: engine === 'http-api' || engine === 'account',
            model: { id: name, name, family: engine, parametersBillion: 0, size: 'remote', nativeContextWindow: 0 },
            maxContextWindow: 0,
            resolvedModelUrl: undefined,
            urlSource: 'none',
            platform,
            catalogVersion: catalog.version,
            warnings,
            routing: { reasons: [], candidates: [] },
            device: deviceSummary(profile, platform),
            state: { isInitialized: !opts.dryRun, isGenerating: false },
            performance: { estimatedTokensPerSec: 0, computePath: platform === 'node' ? 'native-cpu' : 'wasm-cpu', effectiveMemoryRequiredGB: 0, compatibilityPassed: true },
        };
        this.initialized = !opts.dryRun;
    }

    private async resolveCatalog(warnings: string[]): Promise<ModelCatalog> {
        if (this.options.catalog) return this.options.catalog;
        if (!this.options.catalogUrl) return DEFAULT_MODEL_CATALOG;
        try {
            return await loadRemoteCatalog(this.options.catalogUrl);
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            warnings.push(`Remote catalog unavailable (${reason}); using bundled catalog ${DEFAULT_MODEL_CATALOG.version}.`);
            this.logger.warn(`[ultimate-ai-connector] Remote catalog unavailable (${reason}); using bundled catalog.`);
            return DEFAULT_MODEL_CATALOG;
        }
    }

    private buildResolvedConfig(plan: LoadPlan, profile: DeviceProfile, catalog: ModelCatalog, warnings: string[], initialized: boolean): ResolvedConfig {
        const { config } = plan;
        return {
            tier: config.tier,
            tierName: TIER_NAMES[config.tier],
            engine: config.engine,
            isCloudFallback: false,
            model: {
                id: config.model.id,
                name: config.model.name,
                family: config.model.family,
                parametersBillion: config.model.parametersBillion,
                size: formatModelSize(config.model.modelSizeGB),
                nativeContextWindow: config.model.contextWindow,
                license: plan.urlSource === 'catalog' ? config.catalogModel.license : undefined,
            },
            maxContextWindow: config.maxContextWindow,
            resolvedModelUrl: plan.modelUrl ?? plan.webllmModelId,
            urlSource: plan.urlSource,
            platform: config.platform,
            catalogVersion: catalog.version,
            warnings: [...new Set(warnings)],
            routing: { reasons: config.reasons, candidates: config.candidates },
            device: deviceSummary(profile, config.platform),
            state: { isInitialized: initialized, isGenerating: false },
            performance: {
                estimatedTokensPerSec: config.estimatedTokensPerSec,
                computePath: config.performanceEstimate.computePath,
                effectiveMemoryRequiredGB: config.performanceEstimate.effectiveMemoryRequiredGB,
                compatibilityPassed: config.performanceEstimate.canRun,
            },
        };
    }

    // ── Sign in with your account (forceEngine 'account') ─────────────────────────────────────

    private pendingAccount: AccountCapable | null = null;

    /**
     * Sign in with the account provider in `account` (or this engine's options) and use it for text
     * generation. Call it from a click or tap: it opens the provider's sign-in window.
     */
    async signIn(options: InitializeOptions = {}): Promise<AccountInfo | undefined> {
        const opts = { ...this.options, ...options } as SmartEngineOptions;
        if (!opts.account) throw new Error("signIn() needs account, e.g. { provider: 'openrouter' }");
        const engine = isAccountCapable(this.activeEngine) && this.resolvedConfig?.engine === 'account'
            ? this.activeEngine
            : this.pendingAccount ?? this.options.engineFactory('account') as AccountCapable;
        if (!isAccountCapable(engine)) throw new Error('This platform has no account engine.');
        const account = await engine.signIn(stripSmartOptions(opts));
        if (engine !== this.activeEngine) {
            await this.disposeActive();
            this.initialized = false;
            this.pendingAccount = engine;
            await this.initialize({ ...options, forceEngine: 'account' });
        }
        return account;
    }

    /** Sign out of the account in use (forceEngine 'account'). */
    async signOut(): Promise<void> {
        const engine = isAccountCapable(this.activeEngine) ? this.activeEngine : this.pendingAccount;
        if (!engine) return;
        await engine.signOut();
        this.pendingAccount = null;
        if (engine === this.activeEngine) {
            await this.disposeActive();
            this.initialized = false;
        }
    }

    /** Whether a user is signed in with the account engine. */
    isSignedIn(): boolean {
        const engine = isAccountCapable(this.activeEngine) ? this.activeEngine : this.pendingAccount;
        return engine?.isSignedIn() ?? false;
    }

    /** Who is signed in (forceEngine 'account'), when the provider says. */
    getAccount(): AccountInfo | undefined {
        const engine = isAccountCapable(this.activeEngine) ? this.activeEngine : this.pendingAccount;
        return engine?.getAccount();
    }

    /** Models the signed-in account may use, when the provider lists them. */
    async listAccountModels(): Promise<Array<{ id: string; name: string }>> {
        return isAccountCapable(this.activeEngine) ? this.activeEngine.listModels() : [];
    }

    /** The loaded text engine; loads the text model first if needed (one call is enough to start). */
    private async requireEngine(): Promise<AbstractInferenceEngine> {
        if (!this.initialized) await this.initialize();
        if (!this.activeEngine) throw new Error('No text model is loaded.');
        return this.activeEngine;
    }

    async generate(text: string, options: GenerateOptions = {}): Promise<GenerateResponse> {
        const engine = await this.requireEngine();
        this.activeGenerations++;
        try {
            return await engine.generate(text, options);
        } finally {
            this.activeGenerations--;
        }
    }

    async * generateStream(text: string, options: GenerateOptions = {}): AsyncGenerator<string, void, unknown> {
        const engine = await this.requireEngine();
        if (!engine.generateStream) {
            const response = await this.generate(text, options);
            yield response.content;
            return;
        }
        this.activeGenerations++;
        try {
            yield* engine.generateStream(text, options);
        } finally {
            this.activeGenerations--;
        }
    }

    public getLastMetrics() {
        return this.activeEngine ? this.activeEngine.getLastMetrics() : super.getLastMetrics();
    }

    private async disposeActive(): Promise<void> {
        const engine = this.activeEngine;
        this.activeEngine = null;
        if (engine) {
            try {
                await engine.dispose();
            } catch (error) {
                this.logger.warn('[ultimate-ai-connector] Engine dispose failed', error);
            }
        }
    }

    async dispose(): Promise<void> {
        await this.disposeActive();
        this.initialized = false;
        const tasks = [...this.taskEngines.values()];
        this.taskEngines.clear();
        this.taskOptions.clear();
        await Promise.all(tasks.map(engine => engine.dispose().catch(error => this.logger.warn('[ultimate-ai-connector] Task engine dispose failed', error))));
    }

    // ── Speech, vision and image tasks ─────────────────────────────────────────────────────────
    // Each task loads its own model the first time it is used, picked for this device from the
    // task catalog (or `tasks[task]`). The text model is not loaded for them.

    private readonly taskEngines = new Map<ModelTask, TaskEngineMap[ModelTask]>();
    private readonly taskOptions = new Map<ModelTask, TaskEngineOptions>();
    private remoteTaskCatalog?: Promise<TaskCatalog | undefined>;

    /** The `tasks` section of `catalogUrl`, when it has one (fetched once, validated, else ignored with a warning). */
    private taskCatalog(): Promise<TaskCatalog | undefined> {
        if (this.options.taskCatalog || !this.options.catalogUrl) return Promise.resolve(this.options.taskCatalog);
        this.remoteTaskCatalog ??= loadRemoteCatalog(this.options.catalogUrl).then(catalog => {
            const tasks = (catalog as { tasks?: unknown }).tasks;
            if (tasks === undefined) return undefined;
            const errors = validateTaskCatalog(tasks);
            if (errors.length) throw new Error(`its tasks section is invalid: ${errors.slice(0, 3).join('; ')}`);
            return tasks as TaskCatalog;
        }).catch(error => {
            this.logger.warn(`[ultimate-ai-connector] Task models from the remote catalog are unavailable (${error instanceof Error ? error.message : error}); using the bundled ones.`);
            return undefined;
        });
        return this.remoteTaskCatalog;
    }

    /** The engine behind a task (created on first access, not loaded). For advanced use. */
    task<T extends ModelTask>(task: T): TaskEngineMap[T] {
        let engine = this.taskEngines.get(task) as TaskEngineMap[T] | undefined;
        if (!engine) {
            const o = this.options;
            const choice = o.tasks?.[task] ?? {};
            const options: ImageGeneratorOptions & TaskEngineOptions = {
                // Engine-wide settings, then this task's own choices on top.
                mirrorOrg: o.mirrorOrg,
                hubBaseUrl: o.hubBaseUrl,
                storage: o.storage,
                cacheDir: o.taskCacheDir,
                maxTier: o.routing?.maxTier,
                catalog: o.taskCatalog,
                ...choice,
                platform: o.platform ?? 'browser',
                capabilitiesDetector: o.capabilitiesDetector,
                profileOverrides: o.profileOverrides,
                transformers: o.transformers,
            };
            this.taskOptions.set(task, options);
            engine = createTaskEngine(task, options as never) as TaskEngineMap[T];
            this.taskEngines.set(task, engine);
        }
        return engine;
    }

    /**
     * Load a task's model now instead of on first use, or with `dryRun` only decide which model,
     * device and precision it would use. Returns what was chosen.
     */
    async prepare(task: ModelTask, options: TaskInitializeOptions = {}): Promise<TaskResolvedConfig> {
        const engine = this.task(task);
        const taskOptions = this.taskOptions.get(task)!;
        if (!taskOptions.catalog) taskOptions.catalog = await this.taskCatalog();
        const onProgress = options.onProgress ?? this.options.onProgress;
        await engine.initialize({ ...options, onProgress: onProgress && (info => onProgress({ ...info, task })) });
        return engine.getResolvedConfig()!;
    }

    /** What a task resolved to (model, device, download size), or null before `prepare`/first use. */
    getTaskConfig(task: ModelTask): TaskResolvedConfig | null {
        return this.taskEngines.get(task)?.getResolvedConfig() ?? null;
    }

    /** Which tasks this device can run and with which model. Nothing is downloaded. */
    async getTaskSupport(): Promise<Record<ModelTask | UnsupportedTask, TaskSupport>> {
        const profile = applyOverrides(await this.options.capabilitiesDetector.getProfile(), this.options.profileOverrides);
        return TaskRouter.getSupport(profile, { platform: this.options.platform ?? 'browser', catalog: await this.taskCatalog(), maxTier: this.options.routing?.maxTier });
    }

    private async ready<T extends ModelTask>(task: T): Promise<TaskEngineMap[T]> {
        const engine = this.task(task);
        if (!engine.isInitialized()) await this.prepare(task);
        return engine;
    }

    /** Speech → text (Whisper / Moonshine). */
    async transcribe(...args: Parameters<TaskEngineMap['speech-to-text']['transcribe']>) {
        return (await this.ready('speech-to-text')).transcribe(...args);
    }

    /** Text → speech audio. */
    async speak(...args: Parameters<TaskEngineMap['text-to-speech']['speak']>) {
        return (await this.ready('text-to-speech')).speak(...args);
    }

    /** Text → embedding vectors. */
    async embed(...args: Parameters<TaskEngineMap['embeddings']['embed']>) {
        return (await this.ready('embeddings')).embed(...args);
    }

    /** Rank documents by semantic similarity to a query. */
    async rank(...args: Parameters<TaskEngineMap['embeddings']['rank']>) {
        return (await this.ready('embeddings')).rank(...args);
    }

    /** Image → caption. */
    async caption(...args: Parameters<TaskEngineMap['image-to-text']['caption']>) {
        return (await this.ready('image-to-text')).caption(...args);
    }

    /** Ask a question about one or more images. */
    async ask(...args: Parameters<TaskEngineMap['image-text-to-text']['ask']>) {
        return (await this.ready('image-text-to-text')).ask(...args);
    }

    /** Image → labels with scores. */
    async classify(...args: Parameters<TaskEngineMap['image-classification']['classify']>) {
        return (await this.ready('image-classification')).classify(...args);
    }

    /** Image → objects with boxes. */
    async detect(...args: Parameters<TaskEngineMap['object-detection']['detect']>) {
        return (await this.ready('object-detection')).detect(...args);
    }

    /** Image → sharper image, 2× or 4× larger (super-resolution). */
    async upscale(...args: Parameters<TaskEngineMap['image-upscale']['upscale']>) {
        return (await this.ready('image-upscale')).upscale(...args);
    }

    /** Text → image (on-device on capable WebGPU devices, or via `tasks['text-to-image'].apiConfig`). */
    async generateImage(...args: Parameters<TaskEngineMap['text-to-image']['generate']>) {
        return (await this.ready('text-to-image')).generate(...args);
    }

    /** Video (or frames) → description. */
    async describeVideo(...args: Parameters<TaskEngineMap['video-to-text']['describe']>) {
        return (await this.ready('video-to-text')).describe(...args);
    }

    /**
     * One entry point for every task: `run('speech-to-text', audio)`, `run('image-upscale', image)`,
     * `run('text-generation', prompt)`. Same arguments and results as the named methods.
     */
    run<T extends RunnableTask>(task: T, ...args: Parameters<TaskCalls[T]>): ReturnType<TaskCalls[T]> {
        const method = RUN_METHODS[task];
        if (!method) return Promise.reject(new Error(`Unknown task "${task}". Known tasks: ${Object.keys(RUN_METHODS).join(', ')}`)) as ReturnType<TaskCalls[T]>;
        return (this as any)[method](...args);
    }

    async clearCache(): Promise<void> {
        if (this.activeEngine) await this.activeEngine.clearCache();
    }

    getResolvedConfig(): ResolvedConfig | null {
        if (!this.resolvedConfig) return null;
        return {
            ...this.resolvedConfig,
            state: { isInitialized: this.initialized, isGenerating: this.activeGenerations > 0 },
        };
    }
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

const RUN_METHODS: Record<RunnableTask, keyof SmartModeEngine> = {
    'text-generation': 'generate',
    'speech-to-text': 'transcribe',
    'text-to-speech': 'speak',
    embeddings: 'embed',
    'image-to-text': 'caption',
    'image-text-to-text': 'ask',
    'image-classification': 'classify',
    'object-detection': 'detect',
    'image-upscale': 'upscale',
    'text-to-image': 'generateImage',
    'video-to-text': 'describeVideo',
};

/** Options only the smart wrapper understands; never forwarded to the concrete engine. */
function stripSmartOptions(options: SmartEngineOptions): InitializeOptions {
    const {
        capabilitiesDetector: _detector,
        engineFactory: _factory,
        modelResolver: _resolver,
        logger: _logger,
        catalog: _catalog,
        catalogUrl: _catalogUrl,
        modelUrls: _modelUrls,
        modelSource: _modelSource,
        mirrorOrg: _mirrorOrg,
        hubBaseUrl: _hubBaseUrl,
        profileOverrides: _profileOverrides,
        routing: _routing,
        preferredFamily: _preferredFamily,
        family: _family,
        tierModels: _tierModels,
        fallback: _fallback,
        tasks: _tasks,
        taskCatalog: _taskCatalog,
        transformers: _transformers,
        taskCacheDir: _taskCacheDir,
        prioritizeSpeed: _speed,
        engineOverride: _engineOverride,
        platform: _platform,
        ...rest
    } = options;
    return rest;
}

function deviceSummary(profile: DeviceProfile, platform: RuntimePlatform): ResolvedConfig['device'] {
    const usable = profile.usableMemoryGB ?? profile.memoryGB * (platform === 'node' ? 0.7 : 0.75);
    return {
        totalMemoryGB: profile.memoryGB,
        activeMemoryMB: Math.round(usable * 1024),
        logicalCores: profile.logicalCores,
        hasWebGPU: profile.capabilities.hasWebGPU,
        hasWasmSIMD: profile.capabilities.hasWasmSIMD,
        hasSharedArrayBuffer: profile.capabilities.hasSharedArrayBuffer,
        gpu: profile.gpu?.description,
        browser: profile.browser ? `${profile.browser.name}${profile.browser.majorVersion ? ` ${profile.browser.majorVersion}` : ''} on ${profile.browser.os}` : undefined,
        mobile: profile.browser?.mobile,
    };
}

function pinCatalogTo(catalog: ModelCatalog, id: string): ModelCatalog {
    // Only the chosen model: the router checks fit and picks the engine, but never swaps it for another.
    const only = { 0: id, 1: id, 2: id, 3: id, 4: id };
    return { ...catalog, models: catalog.models.filter(model => model.id === id), tiers: { browser: only, node: only }, families: undefined };
}

function applyOverrides(profile: DeviceProfile, overrides?: Partial<DeviceProfile>): DeviceProfile {
    if (!overrides) return profile;
    const merged: DeviceProfile = { ...profile, ...overrides, capabilities: { ...profile.capabilities, ...overrides.capabilities } };
    // A corrected memory size also corrects the derived budget unless that was overridden too.
    if (overrides.memoryGB !== undefined && overrides.usableMemoryGB === undefined && profile.usableMemoryGB !== undefined) {
        merged.usableMemoryGB = overrides.memoryGB * (profile.usableMemoryGB / profile.memoryGB);
    }
    if (overrides.memoryGB !== undefined && merged.browser) merged.browser = { ...merged.browser, memoryReported: true };
    return merged;
}

function formatModelSize(sizeGB: number): string {
    return sizeGB >= 1 ? `~${sizeGB.toFixed(1)}GB` : `~${Math.round(sizeGB * 1000)}MB`;
}
