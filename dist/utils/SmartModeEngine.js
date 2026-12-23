import { AbstractInferenceEngine, } from '../engine.js';
import { SmartRouter } from './SmartRouter.js';
import { HuggingFaceModelResolver } from './HuggingFaceModelResolver.js';
import { PerformanceEstimator } from './PerformanceEstimator.js';
import { TIER_NAMES } from './ModelRegistry.js';
import { parseModelReference } from '../catalog/ModelReference.js';
import { ModelStorage } from '../storage/ModelStorage.js';
import { resolveSharing } from '../storage/StorageOptions.js';
import { DEFAULT_MODEL_CATALOG, getGgufUrl, loadRemoteCatalog } from '../catalog/ModelCatalog.js';
import { validateTaskCatalog } from '../catalog/TaskCatalog.js';
import { TaskRouter } from './TaskRouter.js';
import { createTaskEngine } from '../tasks/index.js';
import { errorReason, GpuResetError, isGpuFailure, webgpuFallbackWarning, withoutWebGPU } from './webgpuFallback.js';
import { AccountManager } from '../account/AccountManager.js';
import { KNOWN_ACCOUNTS } from '../account/registry.js';
import { MemoryAccountStore } from '../account/store.js';
import { SignInRequiredError } from '../account/errors.js';
import { findInstalledAgents, KNOWN_AGENTS } from '../acp/registry.js';
import { findLocalBridge } from '@ultimate-ai-connector/bridge-client';
import { repoOf } from '../storage/ModelStorage.js';
import { listApiModels } from '../engines/HttpApiEngine.js';
import { addUsage, Conversation, emptyUsageTotals, estimatePromptTokens, estimateTokens } from '../connector/conversation.js';
import { isCachedInBrowser } from '../connector/cache.js';
import { describeSource, sourceFromOptions, sourceToOptions } from '../connector/sources.js';
import { DownloadDeclinedError, DownloadNotAllowedError, KEY_PROVIDERS, } from '../connector/types.js';
const CONSENT_KEY = 'download-consent';
/** How long 'ask' waits for a UI to subscribe before it fails for want of anyone to ask. */
const CONSENT_SUBSCRIBE_GRACE_MS = 500;
/** Engines that run a model without the catalog (provider-hosted or built into the browser). */
const MODELLESS_ENGINES = ['native', 'http-api', 'acp', 'account'];
function isAccountCapable(engine) {
    return typeof engine?.signIn === 'function';
}
const silentLogger = { info: () => undefined, warn: () => undefined };
/**
 * Profiles the device, picks a tier, model and engine, then loads it.
 * The platform wrappers (BrowserEngine, NodeEngine) supply the detector and engine factory.
 */
export class SmartModeEngine extends AbstractInferenceEngine {
    activeEngine = null;
    options;
    modelResolver;
    logger;
    resolvedConfig = null;
    activeGenerations = 0;
    initializing = null;
    /** A use() in progress: the old backend is being released and the new one is not set yet. */
    switching = null;
    constructor(options) {
        super();
        this.options = options;
        this.modelResolver = options.modelResolver ?? new HuggingFaceModelResolver();
        this.logger = options.logger === false ? silentLogger : options.logger ?? console;
    }
    async initialize(options) {
        if (this.initialized)
            return;
        // Concurrent initialize() calls share one load instead of downloading twice.
        if (!this.initializing) {
            const dryRun = Boolean(options?.dryRun);
            // initialize({ forceEngine, apiConfig… }) picks the source too: remember it for getSource().
            if (!dryRun && options) {
                const picked = sourcePicks(options);
                if (Object.keys(picked).length)
                    this.initSource = picked;
            }
            if (!dryRun)
                this.setState({ status: 'loading', progress: undefined, download: undefined, error: undefined, source: this.getSource() });
            this.initializing = this.initializeWithFallback(options)
                .then(() => {
                if (!dryRun)
                    this.setState({ status: 'ready', progress: undefined, download: undefined, error: undefined, config: this.resolvedConfig, source: this.getSource(), ...this.accountState() });
            }, error => {
                if (!dryRun)
                    this.setState(stateForError(error));
                throw error;
            })
                .finally(() => {
                this.initializing = null;
            });
        }
        return this.initializing;
    }
    /** Try the requested backend, then each `fallback` in order (e.g. local agent → your API key → on-device). */
    async initializeWithFallback(options = {}) {
        const chain = options.fallback ?? this.sourceOptions?.fallback ?? this.options.fallback ?? [];
        try {
            await this.doInitialize(options);
            return;
        }
        catch (error) {
            if (chain.length === 0)
                throw error;
            // The user said no to a download: do not quietly download or send prompts elsewhere instead.
            if (error instanceof DownloadDeclinedError)
                throw error;
            const failures = [`${options.forceEngine ?? this.merged().forceEngine ?? 'device'}: ${error?.message ?? error}`];
            for (const next of chain) {
                try {
                    await this.doInitialize({ ...options, forceEngine: next === 'device' ? undefined : next });
                    this.resolvedConfig?.warnings.unshift(`Fell back to ${next} (${failures.join('; ')}).`);
                    this.logger.warn(`[ultimate-ai-connector] Fell back to ${next}: ${failures.join('; ')}`);
                    return;
                }
                catch (nextError) {
                    failures.push(`${next}: ${nextError?.message ?? nextError}`);
                }
            }
            throw new Error(`No backend could be started. ${failures.join(' | ')}`);
        }
    }
    async doInitialize(options = {}) {
        let opts = { ...this.merged(), ...options };
        if (!opts.dryRun)
            opts = { ...opts, onProgress: this.progressReporter(opts.onProgress) };
        const platform = this.options.platform ?? 'browser';
        const warnings = [];
        let catalog = await this.resolveCatalog(warnings);
        const detectedProfile = applyOverrides(await this.options.capabilitiesDetector.getProfile(), this.options.profileOverrides);
        // After the GPU was lost twice, plan as for a device without WebGPU (the CPU).
        const profile = this.gpuDisabled ? withoutWebGPU(detectedProfile) : detectedProfile;
        if (this.gpuDisabled)
            warnings.push(this.gpuDisabled);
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
        let hfReference;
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
        if (tierPicked && plan.urlSource !== 'webllm-catalog')
            plan = { ...plan, urlSource: 'tier-override' };
        this.logger.info(`[ultimate-ai-connector] ${TIER_NAMES[plan.config.tier]} → ${plan.config.model.name} on ${plan.config.engine}`);
        const download = downloadRequestFor(plan);
        if (opts.dryRun) {
            this.resolvedConfig = this.buildResolvedConfig(plan, profile, catalog, warnings, false);
            this.plannedDownload = { ...download, cached: await this.isCached(download, catalog) };
            return;
        }
        await this.confirmDownload(download, opts, catalog);
        const persisted = await this.ensurePersistence(opts, platform, warnings);
        try {
            await this.load(plan, opts, profile);
        }
        catch (error) {
            const canFallBack = plan.config.engine === 'webgpu' && opts.forceEngine !== 'webgpu';
            await this.disposeActive();
            if (!canFallBack)
                throw error;
            const warning = webgpuFallbackWarning(plan.config.model.name, error);
            this.logger.warn(`[ultimate-ai-connector] ${warning}`);
            warnings.push(warning);
            plan = await this.plan(withoutWebGPU(profile), platform, catalog, opts, 'wasm', warnings, hfReference);
            await this.load(plan, opts, profile);
        }
        this.resolvedConfig = this.buildResolvedConfig(plan, profile, catalog, warnings, true);
        this.resolvedConfig.storage = this.storageSummary(opts, platform, plan.config.engine, persisted, warnings);
        this.resolvedConfig.warnings = [...new Set(warnings)];
        this.initialized = true;
    }
    /** Ask the browser to keep downloaded models (Storage API persistence); never throws. */
    async ensurePersistence(opts, platform, warnings) {
        if (platform !== 'browser' || opts.storage?.cache === false)
            return undefined;
        try {
            const result = await new ModelStorage().requestPersistence(opts.storage?.persist ?? 'auto');
            if (!result.persisted && result.requested)
                warnings.push(`Persistent storage not granted (${result.reason}); the browser may evict downloaded models when space runs low.`);
            return result.persisted;
        }
        catch {
            return undefined;
        }
    }
    storageSummary(opts, platform, engine, persisted, warnings) {
        const sharing = resolveSharing(opts.storage, globalThis.location?.origin);
        const label = sharing.mode === 'site-only' ? 'site-only' : sharing.origins === '*' ? 'shared' : 'allowlist';
        if (platform !== 'browser')
            return { sharing: label, crossOriginStorage: 'not-applicable' };
        const reported = this.activeEngine.getStorageInfo?.();
        if (reported?.cached === false && opts.storage?.cache !== false) {
            warnings.push('Not enough browser storage to cache the model (storage full, or a private window), so it was loaded without caching and will download again next time.');
        }
        if (sharing.mode === 'site-only')
            return { sharing: label, persisted, crossOriginStorage: 'off', ...(reported?.cached === false ? { cached: false } : {}) };
        if (!reported) {
            warnings.push(`${engine} models cannot use Cross-Origin Storage yet; this model stays private to this site.`);
            return { sharing: label, persisted, crossOriginStorage: 'unsupported-engine' };
        }
        return { sharing: label, persisted, crossOriginStorage: (reported.crossOriginStorage ?? 'off'), ...(reported.cached === false ? { cached: false } : {}) };
    }
    /** Route to a model and work out exactly what to download. */
    async plan(profile, platform, catalog, opts, engine, warnings, hfReference) {
        const route = async (forced) => withRequestedContext(await SmartRouter.selectBestConfiguration(profile, {
            ...this.options.routing,
            platform,
            family: opts.family ?? opts.preferredFamily,
            prioritizeSpeed: opts.prioritizeSpeed,
            engine: forced,
            catalog,
        }), opts.contextWindow);
        let config = await route(engine);
        if (!config) {
            throw new Error(`No model in catalog ${catalog.version} matches family "${opts.family ?? opts.preferredFamily ?? 'any'}" for engine ${engine ?? 'auto'}`);
        }
        warnings.push(...config.warnings);
        if (hfReference) {
            if (config.engine === 'webgpu') {
                if (opts.forceEngine === 'webgpu')
                    throw new Error('Hugging Face GGUF repositories cannot be loaded by the WebGPU engine; use a WebLLM "-MLC" id instead');
                config = (await route('wasm'));
            }
            const resolver = this.modelResolver.resolveRepository
                ? this.modelResolver
                : new HuggingFaceModelResolver();
            const resolution = await resolver.resolveRepository(hfReference.repo, {
                revision: hfReference.revision,
                file: hfReference.file,
                profile: platform === 'node' ? profile : withoutWebGPU(profile),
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
                if (opts.forceEngine === 'webgpu')
                    throw new Error('modelUrl/modelUrls point to GGUF files, which the WebGPU engine cannot load');
                config = (await route('wasm'));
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
                webllmModelId: userModelId ?? config.mlcModelId ?? config.catalogModel.mlc.modelId,
                urlSource: userModelId ? 'user-override' : 'catalog',
            };
        }
        if (opts.modelSource === 'hugging-face-search') {
            try {
                const resolution = await this.modelResolver.resolveGguf(config.modelSearch, {
                    profile: withoutWebGPU(profile),
                    contextWindow: config.maxContextWindow,
                });
                const performanceEstimate = platform === 'node'
                    ? PerformanceEstimator.assessNode(resolution.model, profile, config.maxContextWindow)
                    : PerformanceEstimator.assess(resolution.model, withoutWebGPU(profile), config.maxContextWindow);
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
            }
            catch (error) {
                const reason = error instanceof Error ? error.message : String(error);
                warnings.push(`Hugging Face search failed (${reason}); used the catalog model instead.`);
                this.logger.warn(`[ultimate-ai-connector] Hugging Face search failed (${reason}); using catalog model.`);
            }
        }
        const gguf = config.catalogModel.gguf;
        return {
            config,
            modelUrl: getGgufUrl(gguf, { mirrorOrg: opts.mirrorOrg, hubBaseUrl: opts.hubBaseUrl }),
            modelSha256: gguf.sha256,
            modelSizeBytes: gguf.sha256 ? gguf.sizeBytes : undefined,
            urlSource: 'catalog',
        };
    }
    async load(plan, opts, profile) {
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
            const selected = this.activeEngine.getResolvedModel?.();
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
    async initializeModelless(engine, opts, profile, platform, catalog, warnings) {
        if (engine === 'http-api' && !opts.apiConfig)
            throw new Error("forceEngine 'http-api' requires apiConfig");
        if (engine === 'acp' && !opts.agent)
            throw new Error("forceEngine 'acp' requires agent, e.g. { name: 'opencode' }");
        if (engine === 'account' && !opts.account)
            throw new Error("forceEngine 'account' requires account, e.g. { provider: 'openrouter' }");
        const tier = SmartRouter.selectTier(profile, platform, { ...this.options.routing, prioritizeSpeed: opts.prioritizeSpeed });
        const name = engine === 'http-api'
            ? `${opts.apiConfig.provider}:${opts.apiConfig.modelName ?? 'default'}`
            : engine === 'acp' ? `agent:${opts.agent.name ?? opts.agent.command}`
                : engine === 'account' ? `account:${opts.account.provider}:${opts.account.model ?? 'default'}` : 'Built-in browser model';
        if (engine === 'account')
            warnings.push(`Prompts go to ${opts.account.provider}; usage is billed to the account the user signed in with.`);
        if (engine === 'acp') {
            const agentName = opts.agent.name ?? opts.agent.command;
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
            }
            catch (error) {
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
    async resolveCatalog(warnings) {
        if (this.options.catalog)
            return this.options.catalog;
        if (!this.options.catalogUrl)
            return DEFAULT_MODEL_CATALOG;
        try {
            return await loadRemoteCatalog(this.options.catalogUrl);
        }
        catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            warnings.push(`Remote catalog unavailable (${reason}); using bundled catalog ${DEFAULT_MODEL_CATALOG.version}.`);
            this.logger.warn(`[ultimate-ai-connector] Remote catalog unavailable (${reason}); using bundled catalog.`);
            return DEFAULT_MODEL_CATALOG;
        }
    }
    buildResolvedConfig(plan, profile, catalog, warnings, initialized) {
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
    // ── Sources, state and download consent ─────────────────────────────────────────────────
    /** The source chosen with use(); layered over the constructor options. */
    sourceOptions = null;
    chosenSource = null;
    listeners = new Set();
    state = null;
    plannedDownload;
    consent = null;
    downloadsAllowed = false;
    usageTotals = emptyUsageTotals();
    /** Context windows learned from the providers' model lists, by model id. */
    knownWindows = new Map();
    /** Constructor options with the source chosen by use() on top. */
    merged() {
        return this.sourceOptions ? { ...this.options, ...this.sourceOptions } : this.options;
    }
    /** Source options from an `initialize({ forceEngine, … })` call (cleared by `use()`). */
    initSource = null;
    /** Constructor options, the use() source and initialize()'s source choice, in that order. */
    sourceSettings() {
        return this.initSource ? { ...this.merged(), ...this.initSource } : this.merged();
    }
    /** The text source in use (or that the next request will load). */
    getSource() {
        if (this.chosenSource)
            return this.chosenSource;
        const opts = this.sourceSettings();
        // Once loaded, the engine that runs says (a fallback may have landed elsewhere).
        return sourceFromOptions(opts, this.initialized && this.resolvedConfig ? this.resolvedConfig.engine : opts.forceEngine);
    }
    /**
     * Switch where text generation runs, at any time: on the device, the browser's built-in AI, the
     * user's key, their account or their local agent. The current text backend is released (task
     * models stay loaded) and the new one is loaded now, unless `{ load: false }`.
     * Resolves with the new state: 'needs-sign-in' (call `signIn()` from a click) and a declined
     * download ('idle', with `error`) are states, not errors; other failures reject.
     */
    async use(source, options = {}) {
        // A message sent while the old backend is still being released waits for the switch, instead of
        // finding no engine (releasing a worker can take seconds, and people type right after picking).
        const switching = this.switchSource(source, options);
        const settled = switching.then(() => undefined, () => undefined);
        this.switching = settled;
        try {
            return await switching;
        }
        finally {
            if (this.switching === settled)
                this.switching = null;
        }
    }
    async switchSource(source, options) {
        // A load waiting for download consent ends as declined; any other load finishes first.
        this.cancelConsent();
        await this.initializing?.catch(() => undefined);
        this.sourceOptions = { ...sourceToOptions(source, this.options), ...(options.fallback ? { fallback: options.fallback } : {}) };
        this.chosenSource = source;
        this.initSource = null;
        if (source.kind !== 'account' && this.pendingAccount) {
            await this.pendingAccount.dispose().catch(() => undefined);
            this.pendingAccount = null;
        }
        await this.disposeActive();
        this.initialized = false;
        this.resolvedConfig = null;
        this.setState({ status: 'idle', source, config: null, progress: undefined, download: undefined, error: undefined, account: undefined, accountId: undefined, lastTurn: undefined });
        if (options.load === false)
            return this.getState();
        try {
            await this.initialize();
        }
        catch (error) {
            if (!(error instanceof SignInRequiredError) && !(error instanceof DownloadDeclinedError))
                throw error;
        }
        return this.getState();
    }
    /** A snapshot of everything a UI shows: status, source, progress, pending download, config, account. */
    getState() {
        this.state ??= {
            status: this.initialized ? 'ready' : 'idle',
            source: this.getSource(),
            config: this.resolvedConfig,
            generating: false,
            tasks: {},
        };
        return this.state;
    }
    /** Call `listener` with every new state. Returns the function that unsubscribes. */
    subscribe(listener) {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }
    setState(patch) {
        this.state = { ...this.getState(), ...patch };
        for (const listener of [...this.listeners]) {
            try {
                listener(this.state);
            }
            catch (error) {
                this.logger.warn('[ultimate-ai-connector] State listener failed', error);
            }
        }
    }
    setTaskState(task, state) {
        this.setState({ tasks: { ...this.getState().tasks, [task]: state } });
    }
    progressReporter(user) {
        return info => {
            if (!this.initialized)
                this.setState({ status: 'loading', progress: info });
            user?.(info);
        };
    }
    startGenerating() {
        if (this.activeGenerations++ === 0)
            this.setState({ generating: true });
    }
    stopGenerating() {
        if (--this.activeGenerations === 0)
            this.setState({ generating: false });
    }
    policyOverride;
    policy() {
        return this.policyOverride ?? this.merged().downloadPolicy ?? 'auto';
    }
    /** The download policy in effect ('auto' unless set in the options or with setDownloadPolicy). */
    getDownloadPolicy() {
        return this.policy();
    }
    /** Change the download policy for the next model load, e.g. 'ask' while a chat screen is open. `undefined` restores the option. */
    setDownloadPolicy(policy) {
        this.policyOverride = policy;
    }
    async isCached(request, catalog) {
        const probe = this.options.isModelCached
            ?? ((this.options.platform ?? 'browser') === 'browser' ? (r) => isCachedInBrowser(r, { catalog }) : undefined);
        if (!probe)
            return false;
        try {
            return await probe(request);
        }
        catch {
            return false;
        }
    }
    /** Apply the download policy before a model is downloaded. Throws when the download may not happen. */
    async confirmDownload(download, opts, catalog, task) {
        const policy = this.policyOverride ?? opts.downloadPolicy ?? 'auto';
        // Nothing to download: a file on this computer.
        if (policy === 'auto' || (download.url !== undefined && !/^https?:/i.test(download.url)))
            return;
        const request = { ...download, cached: await this.isCached(download, catalog) };
        if (request.cached)
            return;
        if (policy === 'never')
            throw new DownloadNotAllowedError(request);
        if (this.downloadsAllowed || await this.options.consentStore?.get(CONSENT_KEY).catch(() => undefined) === 'always')
            return;
        let allowed;
        if (opts.onDownloadRequest) {
            allowed = await opts.onDownloadRequest(request);
        }
        else {
            // A UI that creates the engine and renders its consent prompt subscribes a moment later.
            for (let waited = 0; this.listeners.size === 0 && waited < CONSENT_SUBSCRIBE_GRACE_MS; waited += 25) {
                await new Promise(resolve => setTimeout(resolve, 25));
            }
            if (this.listeners.size === 0) {
                throw new Error(`downloadPolicy 'ask' needs onDownloadRequest, or a UI subscribed to the engine state, to ask before downloading ${request.modelName}.`);
            }
            this.cancelConsent();
            allowed = await new Promise(resolve => {
                this.consent = { request, resolve };
                if (task)
                    this.setTaskState(task, { status: 'needs-consent' });
                this.setState({ status: task ? this.getState().status : 'needs-consent', download: request, progress: undefined });
            });
        }
        if (!allowed) {
            const error = new DownloadDeclinedError(request);
            if (!task)
                this.setState({ status: 'idle', download: undefined, error });
            throw error;
        }
        this.setState({ download: undefined, ...(task ? {} : { status: 'loading' }) });
    }
    /** The download waiting for the user's answer, if any. */
    getPendingDownload() {
        return this.consent?.request;
    }
    /** Allow the pending download. `remember`: never ask again on this site (or for this engine without a consent store). */
    async approveDownload(options = {}) {
        if (options.remember) {
            this.downloadsAllowed = true;
            await this.options.consentStore?.set(CONSENT_KEY, 'always').catch(() => undefined);
        }
        const pending = this.consent;
        this.consent = null;
        pending?.resolve(true);
    }
    /** Decline the pending download: the load stops with DownloadDeclinedError and nothing is downloaded. */
    declineDownload() {
        const pending = this.consent;
        this.consent = null;
        pending?.resolve(false);
    }
    /** Ask again before downloads (undoes `approveDownload({ remember: true })`). */
    async forgetDownloadConsent() {
        this.downloadsAllowed = false;
        await this.options.consentStore?.remove(CONSENT_KEY).catch(() => undefined);
    }
    cancelConsent() {
        this.declineDownload();
    }
    /**
     * What this user can use, for a source picker. Nothing is downloaded: the device model is only
     * planned, the bridge or installed agents are looked up, and saved accounts are listed.
     */
    async detectSources() {
        const platform = this.options.platform ?? 'browser';
        const [device, browser, agent, accounts] = await Promise.all([
            this.detectDevice(),
            detectBuiltInAI(platform),
            this.detectAgent(platform),
            this.accountManager().list().catch(() => []),
        ]);
        const accountProviders = KNOWN_ACCOUNTS
            .filter(p => !(platform === 'node' && p.runsIn === 'browser'))
            .map(p => ({ name: p.name, displayName: p.displayName, runsIn: p.runsIn }));
        return { device, browser, agent, accounts, accountProviders, keyProviders: [...KEY_PROVIDERS] };
    }
    /** One device check at a time: overlapping checks (two components, React StrictMode) share it. */
    deviceDetection;
    detectDevice() {
        this.deviceDetection ??= this.runDeviceDetection().finally(() => { this.deviceDetection = undefined; });
        return this.deviceDetection;
    }
    async runDeviceDetection() {
        // The dry run writes resolvedConfig / plannedDownload; read its result at once and put back what was
        // there, unless a real load replaced it meanwhile (then that load's result stays).
        const saved = { resolvedConfig: this.resolvedConfig, planned: this.plannedDownload };
        let dry = { config: null, planned: undefined };
        try {
            const device = sourceToOptions({ kind: 'device' }, this.options);
            await this.doInitialize({ ...this.options, ...device, dryRun: true });
            dry = { config: this.resolvedConfig, planned: this.plannedDownload };
            const config = dry.config;
            if (!config)
                return { available: false, reason: 'Could not check this device.' };
            return { available: config.performance.compatibilityPassed, download: dry.planned, tierName: config.tierName, engine: config.engine, ...(config.performance.compatibilityPassed ? {} : { reason: config.warnings[0] ?? 'No model fits this device.' }) };
        }
        catch (error) {
            dry = { config: this.resolvedConfig, planned: this.plannedDownload };
            return { available: false, reason: error?.message ?? String(error) };
        }
        finally {
            if (this.resolvedConfig === dry.config)
                this.resolvedConfig = saved.resolvedConfig;
            if (this.plannedDownload === dry.planned)
                this.plannedDownload = saved.planned;
        }
    }
    async detectAgent(platform) {
        const agent = this.merged().agent;
        if (platform === 'browser') {
            const status = await findLocalBridge({ bridgeUrl: agent?.bridgeUrl, pairingCode: agent?.pairingCode });
            return { available: status.available, paired: status.paired, agents: status.agents, ...(status.reason ? { reason: status.reason } : {}) };
        }
        try {
            const found = await findInstalledAgents();
            const agents = found.map(a => ({ name: a.name, displayName: a.displayName }));
            return { available: agents.length > 0, paired: true, agents, ...(agents.length ? {} : { reason: `None of ${KNOWN_AGENTS.map(a => a.displayName).join(', ')} is installed.` }) };
        }
        catch (error) {
            return { available: false, paired: false, agents: [], reason: error?.message ?? String(error) };
        }
    }
    /** A short label for the source in use, e.g. "On this device" or "openai key". */
    describeSource() {
        return describeSource(this.getSource());
    }
    // ── Sign in with your account (forceEngine 'account') ─────────────────────────────────────
    pendingAccount = null;
    /**
     * Sign in with the account provider in `account` (or this engine's options) and use it for text
     * generation. Call it from a click or tap: it opens the provider's sign-in window.
     */
    async signIn(options = {}) {
        const opts = { ...this.merged(), ...options };
        // Before the first await, so the sign-in window opens inside the click (Safari blocks it later).
        const release = this.prepareSignIn(opts.account?.provider);
        try {
            return await this.runSignIn(opts, options);
        }
        finally {
            release();
        }
    }
    /**
     * Get ready for a sign-in from a click, synchronously, before any await: in browsers this opens the
     * sign-in window now (Safari and Firefox block popups opened after the click). `signIn()` and
     * `addAccount()` call it for you; call it yourself when you await something else first, and call the
     * returned function if you end up not signing in. Does nothing where no window is needed.
     */
    prepareSignIn(_provider) {
        return () => undefined;
    }
    async runSignIn(opts, options) {
        if (!opts.account)
            throw new Error("signIn() needs account, e.g. { provider: 'openrouter' }");
        const engine = isAccountCapable(this.activeEngine) && this.resolvedConfig?.engine === 'account'
            ? this.activeEngine
            : this.pendingAccount ?? this.options.engineFactory('account');
        if (!isAccountCapable(engine))
            throw new Error('This platform has no account engine.');
        const account = await engine.signIn(stripSmartOptions(opts));
        if (engine !== this.activeEngine) {
            await this.disposeActive();
            this.initialized = false;
            this.pendingAccount = engine;
            await this.initialize({ ...options, forceEngine: 'account' });
        }
        this.setState(this.accountState());
        return account;
    }
    /** Sign in with another account of the same provider and use it, keeping the current one saved. Call from a click. */
    async addAccount(options = {}) {
        const account = { ...this.merged().account, ...options.account };
        if (!account?.provider)
            throw new Error("addAccount() needs account, e.g. { provider: 'openrouter' }");
        return this.signIn({ ...options, account: { ...account, addAccount: true } });
    }
    /** The accounts saved on this device: for one provider, or every provider when left out. */
    async listAccounts(provider) {
        const engine = this.accountEngine();
        if (engine === this.activeEngine && engine.listAccounts && (!provider || provider === this.merged().account?.provider))
            return engine.listAccounts();
        return this.accountManager().list(provider);
    }
    /** Use another saved account (no window opens). Switches the text source to that account's provider when needed. */
    async switchAccount(id, provider = this.merged().account?.provider) {
        if (!provider)
            throw new Error('switchAccount() needs the provider of the account.');
        const engine = this.accountEngine();
        if (engine === this.activeEngine && this.merged().account?.provider === provider && engine.switchAccount) {
            const account = await engine.switchAccount(id);
            this.setState(this.accountState());
            return account;
        }
        await this.accountManager().setActive(provider, id);
        await this.use({ kind: 'account', provider, accountId: id });
        return this.getAccount();
    }
    /** Sign out of a saved account and forget it on this device. */
    async removeAccount(id, provider = this.merged().account?.provider) {
        if (!provider)
            throw new Error('removeAccount() needs the provider of the account.');
        const engine = this.accountEngine();
        if (engine === this.activeEngine && this.merged().account?.provider === provider && engine.removeAccount) {
            const inUse = engine.getAccountId?.() === id;
            await engine.removeAccount(id);
            if (inUse) {
                await this.disposeActive();
                this.initialized = false;
                this.setState({ status: 'needs-sign-in', ...this.accountState(), config: null });
                this.resolvedConfig = null;
            }
            return;
        }
        await this.accountManager().remove(provider, id);
    }
    /** The saved accounts store (several accounts per provider). */
    accountManager() {
        const engine = this.accountEngine();
        return engine.accounts ?? new AccountManager(new MemoryAccountStore());
    }
    accountEngine() {
        if (isAccountCapable(this.activeEngine))
            return this.activeEngine;
        this.pendingAccount ??= this.options.engineFactory('account');
        return this.pendingAccount;
    }
    accountState() {
        const engine = isAccountCapable(this.activeEngine) ? this.activeEngine : this.pendingAccount;
        if (!engine || !engine.isSignedIn())
            return { account: undefined, accountId: undefined };
        return { account: engine.getAccount(), accountId: engine.getAccountId?.() };
    }
    /** Sign out of the account in use (forceEngine 'account'). */
    async signOut() {
        const engine = isAccountCapable(this.activeEngine) ? this.activeEngine : this.pendingAccount;
        if (!engine)
            return;
        await engine.signOut();
        this.pendingAccount = null;
        if (engine === this.activeEngine) {
            await this.disposeActive();
            this.initialized = false;
            this.resolvedConfig = null;
            this.setState({ status: 'needs-sign-in', config: null, account: undefined, accountId: undefined });
        }
    }
    /** Whether a user is signed in with the account engine. */
    isSignedIn() {
        const engine = isAccountCapable(this.activeEngine) ? this.activeEngine : this.pendingAccount;
        return engine?.isSignedIn() ?? false;
    }
    /** Who is signed in (forceEngine 'account'), when the provider says. */
    getAccount() {
        const engine = isAccountCapable(this.activeEngine) ? this.activeEngine : this.pendingAccount;
        return engine?.getAccount();
    }
    /** Models the signed-in account may use, when the provider lists them. */
    async listAccountModels() {
        return isAccountCapable(this.activeEngine) ? this.activeEngine.listModels() : [];
    }
    /**
     * Models the current source can use, for a model picker: the key's models from the provider
     * (`GET /models`), the signed-in account's models, or, on the device, the catalog's models for
     * this platform. Pick one with `use({ ...source, model })`.
     */
    async listModels(options = {}) {
        const engine = this.activeEngine;
        const remember = (models) => {
            for (const model of models)
                if (model.contextWindow)
                    this.knownWindows.set(model.id, model.contextWindow);
            return models;
        };
        const active = this.resolvedConfig?.engine;
        if (engine?.listModels && (active === 'http-api' || active === 'account' || active === 'acp'))
            return remember(await engine.listModels(options));
        const opts = this.sourceSettings();
        const kind = this.getSource().kind;
        if (kind === 'key')
            return opts.apiConfig ? remember(await listApiModels(opts.apiConfig, options)) : [];
        if (kind === 'account')
            return this.listAccountModels();
        if (kind === 'agent' || kind === 'browser')
            return [];
        const node = (opts.platform ?? 'browser') === 'node';
        const catalog = opts.catalog ?? DEFAULT_MODEL_CATALOG;
        return catalog.models
            .filter(model => (node ? model.gguf : model.gguf || model.mlc))
            .map(model => ({ id: model.id, name: model.name, contextWindow: model.contextWindow }));
    }
    /** The loaded text engine; loads the text model first if needed (one call is enough to start). */
    async requireEngine() {
        // Only the release step is waited for: with load: false the new model loads here, once.
        while (this.switching)
            await this.switching;
        if (!this.initialized)
            await this.initialize();
        if (!this.activeEngine)
            throw new Error('No text model is loaded.');
        return this.activeEngine;
    }
    async generate(text, options = {}) {
        let engine = await this.requireEngine();
        const track = this.trackFinish(text, options);
        this.startGenerating();
        try {
            let response;
            try {
                response = await engine.generate(text, track.options);
            }
            catch (error) {
                if (!this.isGpuLoss(error, options))
                    throw error;
                // The GPU went away under the model: load it again (on the CPU after a second loss) and ask once more.
                await this.recoverFromGpuLoss(error);
                engine = await this.requireEngine();
                response = await engine.generate(text, track.options);
            }
            const finish = track.done(response.content, response);
            return { ...response, ...(finish.usage && !response.usage ? { usage: finish.usage } : {}) };
        }
        finally {
            this.stopGenerating();
        }
    }
    async *generateStream(text, options = {}) {
        const engine = await this.requireEngine();
        if (!engine.generateStream) {
            const response = await this.generate(text, options);
            yield response.content;
            return;
        }
        const track = this.trackFinish(text, options);
        let reply = '';
        let completed = false;
        let current = engine;
        this.startGenerating();
        try {
            for (let attempt = 0;; attempt++) {
                try {
                    if (current.generateStream) {
                        for await (const chunk of current.generateStream(text, track.options)) {
                            reply += chunk;
                            yield chunk;
                        }
                    }
                    else {
                        const response = await current.generate(text, track.options);
                        reply += response.content;
                        yield response.content;
                    }
                    completed = true;
                    break;
                }
                catch (error) {
                    if (attempt > 0 || !this.isGpuLoss(error, options))
                        throw error;
                    // The GPU went away under the model: load it again (on the CPU after a second loss). Ask again only
                    // if nothing was shown yet; a reply cut off half-way is not repeated.
                    const cpu = await this.recoverFromGpuLoss(error);
                    if (reply)
                        throw new GpuResetError(errorReason(error), cpu);
                    current = await this.requireEngine();
                }
            }
        }
        finally {
            this.stopGenerating();
            // A stopped reply still used tokens: count it.
            if (completed || reply)
                track.done(reply);
        }
    }
    /**
     * Every request reports how it finished, whatever the engine: cloud APIs and agents report
     * their counts; on-device engines get estimates. The counts add up in `getUsage()` and the state.
     */
    trackFinish(text, options) {
        let reported;
        return {
            options: { ...options, onFinish: info => { reported = info; } },
            done: (reply, response) => {
                const info = { ...reported };
                if (!info.stopReason && response?.stopReason)
                    info.stopReason = response.stopReason;
                if (!info.usage) {
                    info.usage = response?.usage ?? { inputTokens: estimatePromptTokens(text, options), outputTokens: estimateTokens(reply) };
                    if (!response?.usage)
                        info.estimated = true;
                }
                const contextWindow = info.context?.contextWindow ?? this.getContextWindow();
                const usedTokens = info.context?.usedTokens ?? (info.usage.inputTokens ?? 0) + (info.usage.outputTokens ?? 0);
                info.context = { usedTokens, ...(contextWindow ? { contextWindow } : {}) };
                this.usageTotals = addUsage(this.usageTotals, info);
                this.setState({ usage: this.usageTotals, lastTurn: info });
                options.onFinish?.(info);
                return info;
            },
        };
    }
    /** Tokens used by every request since the engine was created (or `resetUsage()`). Estimates where an engine reports no counts. */
    getUsage() {
        return { ...this.usageTotals };
    }
    /** Times the GPU was lost under the text model, and the note kept once it is no longer used. */
    gpuLosses = 0;
    gpuDisabled;
    /** A GPU failure under a WebGPU text model (not a cancelled request, not a cloud or CPU engine). */
    isGpuLoss(error, options) {
        if (options.signal?.aborted)
            return false;
        return this.resolvedConfig?.engine === 'webgpu' && isGpuFailure(error);
    }
    /**
     * Load the text model again after the GPU was lost under it. A second loss in the same session moves it
     * to the CPU (WASM) for good, as a GPU that keeps resetting (phones) would only fail again. Returns
     * whether the model now runs on the CPU.
     */
    async recoverFromGpuLoss(error) {
        this.gpuLosses++;
        const reason = errorReason(error);
        if (this.gpuLosses > 1)
            this.gpuDisabled = `The GPU was reset again (${reason}); using the CPU (WASM) from now on.`;
        const note = this.gpuDisabled ?? `The GPU was reset (${reason}); the model was loaded again.`;
        this.logger.warn(`[ultimate-ai-connector] ${note}`);
        await this.disposeActive();
        this.initialized = false;
        this.resolvedConfig = null;
        await this.initialize();
        const config = this.resolvedConfig;
        if (config && !config.warnings.includes(note))
            config.warnings.push(note);
        return config?.engine !== 'webgpu';
    }
    resetUsage() {
        this.usageTotals = emptyUsageTotals();
        this.setState({ usage: this.usageTotals, lastTurn: undefined });
    }
    /**
     * The context window of the text model in use, when known: the device model's window as the
     * router capped it, the window an agent reports, or a cloud model's from `listModels()`.
     */
    getContextWindow() {
        const config = this.resolvedConfig;
        const reported = this.getState().lastTurn?.context?.contextWindow;
        if (config?.engine === 'acp')
            return reported;
        if (config?.engine === 'http-api' || config?.engine === 'account') {
            const model = this.currentModelId();
            return (model ? this.knownWindows.get(model) : undefined) ?? reported;
        }
        const kv = this.sourceSettings().webllmKvCache?.contextWindow;
        if (config?.engine === 'webgpu' && kv && kv > 0)
            return kv;
        return config?.maxContextWindow && config.maxContextWindow > 0 ? config.maxContextWindow : reported;
    }
    currentModelId() {
        const source = this.getSource();
        return source.kind === 'key' || source.kind === 'account' ? source.model : undefined;
    }
    /**
     * A conversation with memory over this engine: keeps the turns, tracks how full the context is
     * and what each turn used, and drops the oldest turns when the next would not fit.
     */
    conversation(options = {}) {
        return new Conversation(this, options);
    }
    /** The connected agent's own settings (model, mode, reasoning level…), forceEngine 'acp'. */
    async getAgentConfigOptions() {
        const engine = await this.requireEngine();
        return engine.getConfigOptions ? engine.getConfigOptions() : [];
    }
    /** Choose one of the agent's settings, e.g. `setAgentConfigOption('model', 'sonnet')`. */
    async setAgentConfigOption(id, value) {
        const engine = await this.requireEngine();
        if (!engine.setConfigOption)
            throw new Error('The current source has no agent settings; connect an agent first (forceEngine \'acp\').');
        return engine.setConfigOption(id, value);
    }
    getLastMetrics() {
        return this.activeEngine ? this.activeEngine.getLastMetrics() : super.getLastMetrics();
    }
    async disposeActive() {
        const engine = this.activeEngine;
        this.activeEngine = null;
        if (engine) {
            try {
                await engine.dispose();
            }
            catch (error) {
                this.logger.warn('[ultimate-ai-connector] Engine dispose failed', error);
            }
        }
    }
    async dispose() {
        this.cancelConsent();
        await this.disposeActive();
        this.initialized = false;
        this.resolvedConfig = null;
        this.setState({ status: 'idle', progress: undefined, download: undefined, error: undefined, config: null, tasks: {}, generating: false });
        const tasks = [...this.taskEngines.values()];
        this.taskEngines.clear();
        this.taskOptions.clear();
        await Promise.all(tasks.map(engine => engine.dispose().catch(error => this.logger.warn('[ultimate-ai-connector] Task engine dispose failed', error))));
    }
    // ── Speech, vision and image tasks ─────────────────────────────────────────────────────────
    // Each task loads its own model the first time it is used, picked for this device from the
    // task catalog (or `tasks[task]`). The text model is not loaded for them.
    taskEngines = new Map();
    taskOptions = new Map();
    remoteTaskCatalog;
    /** The `tasks` section of `catalogUrl`, when it has one (fetched once, validated, else ignored with a warning). */
    taskCatalog() {
        if (this.options.taskCatalog || !this.options.catalogUrl)
            return Promise.resolve(this.options.taskCatalog);
        this.remoteTaskCatalog ??= loadRemoteCatalog(this.options.catalogUrl).then(catalog => {
            const tasks = catalog.tasks;
            if (tasks === undefined)
                return undefined;
            const errors = validateTaskCatalog(tasks);
            if (errors.length)
                throw new Error(`its tasks section is invalid: ${errors.slice(0, 3).join('; ')}`);
            return tasks;
        }).catch(error => {
            this.logger.warn(`[ultimate-ai-connector] Task models from the remote catalog are unavailable (${error instanceof Error ? error.message : error}); using the bundled ones.`);
            return undefined;
        });
        return this.remoteTaskCatalog;
    }
    /** The engine behind a task (created on first access, not loaded). For advanced use. */
    task(task) {
        let engine = this.taskEngines.get(task);
        if (!engine) {
            const o = this.options;
            const choice = o.tasks?.[task] ?? {};
            const options = {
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
            engine = createTaskEngine(task, options);
            this.taskEngines.set(task, engine);
        }
        return engine;
    }
    /**
     * Load a task's model now instead of on first use, or with `dryRun` only decide which model,
     * device and precision it would use. Returns what was chosen.
     */
    async prepare(task, options = {}) {
        const engine = this.task(task);
        const taskOptions = this.taskOptions.get(task);
        if (!taskOptions.catalog)
            taskOptions.catalog = await this.taskCatalog();
        const onProgress = options.onProgress ?? this.options.onProgress;
        if (options.dryRun || engine.isInitialized()) {
            await engine.initialize({ ...options, onProgress: onProgress && (info => onProgress({ ...info, task })) });
            return engine.getResolvedConfig();
        }
        this.setTaskState(task, { status: 'loading' });
        try {
            if (this.policy() !== 'auto') {
                await engine.initialize({ dryRun: true });
                const planned = engine.getResolvedConfig();
                if (planned && planned.device !== 'cloud' && !planned.model.localPath) {
                    await this.confirmDownload(taskDownloadRequest(planned), this.merged(), undefined, task);
                    this.setTaskState(task, { status: 'loading' });
                }
            }
            await engine.initialize({ ...options, onProgress: info => {
                    this.setTaskState(task, { status: 'loading', progress: { ...info, task } });
                    onProgress?.({ ...info, task });
                } });
            this.setTaskState(task, { status: 'ready' });
        }
        catch (error) {
            this.setTaskState(task, { status: error instanceof DownloadDeclinedError ? 'idle' : 'error', error: error });
            throw error;
        }
        return engine.getResolvedConfig();
    }
    /** What a task resolved to (model, device, download size), or null before `prepare`/first use. */
    getTaskConfig(task) {
        return this.taskEngines.get(task)?.getResolvedConfig() ?? null;
    }
    /** Which tasks this device can run and with which model. Nothing is downloaded. */
    async getTaskSupport() {
        const profile = applyOverrides(await this.options.capabilitiesDetector.getProfile(), this.options.profileOverrides);
        return TaskRouter.getSupport(profile, { platform: this.options.platform ?? 'browser', catalog: await this.taskCatalog(), maxTier: this.options.routing?.maxTier });
    }
    async ready(task) {
        const engine = this.task(task);
        if (!engine.isInitialized())
            await this.prepare(task);
        return engine;
    }
    /** Speech → text (Whisper / Moonshine). */
    async transcribe(...args) {
        return (await this.ready('speech-to-text')).transcribe(...args);
    }
    /** Text → speech audio. */
    async speak(...args) {
        return (await this.ready('text-to-speech')).speak(...args);
    }
    /** Text → embedding vectors. */
    async embed(...args) {
        return (await this.ready('embeddings')).embed(...args);
    }
    /** Rank documents by semantic similarity to a query. */
    async rank(...args) {
        return (await this.ready('embeddings')).rank(...args);
    }
    /** Image → caption. */
    async caption(...args) {
        return (await this.ready('image-to-text')).caption(...args);
    }
    /** Ask a question about one or more images. */
    async ask(...args) {
        return (await this.ready('image-text-to-text')).ask(...args);
    }
    /** Image → labels with scores. */
    async classify(...args) {
        return (await this.ready('image-classification')).classify(...args);
    }
    /** Image → objects with boxes. */
    async detect(...args) {
        return (await this.ready('object-detection')).detect(...args);
    }
    /** Image → sharper image, 2× or 4× larger (super-resolution). */
    async upscale(...args) {
        return (await this.ready('image-upscale')).upscale(...args);
    }
    /** Text → image (on-device on capable WebGPU devices, or via `tasks['text-to-image'].apiConfig`). */
    async generateImage(...args) {
        return (await this.ready('text-to-image')).generate(...args);
    }
    /** Video (or frames) → description. */
    async describeVideo(...args) {
        return (await this.ready('video-to-text')).describe(...args);
    }
    /**
     * One entry point for every task: `run('speech-to-text', audio)`, `run('image-upscale', image)`,
     * `run('text-generation', prompt)`. Same arguments and results as the named methods.
     */
    run(task, ...args) {
        const method = RUN_METHODS[task];
        if (!method)
            return Promise.reject(new Error(`Unknown task "${task}". Known tasks: ${Object.keys(RUN_METHODS).join(', ')}`));
        return this[method](...args);
    }
    async clearCache() {
        if (this.activeEngine)
            await this.activeEngine.clearCache();
    }
    getResolvedConfig() {
        if (!this.resolvedConfig)
            return null;
        return {
            ...this.resolvedConfig,
            state: { isInitialized: this.initialized, isGenerating: this.activeGenerations > 0 },
        };
    }
}
const RUN_METHODS = {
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
/**
 * A context size the app asked for (`contextWindow`) replaces the tier's default, up to what the
 * model takes; above the tier's default it is allowed, with a warning (it uses more memory).
 */
function withRequestedContext(config, requested) {
    if (!config || !requested || requested <= 0)
        return config;
    const window = Math.min(Math.floor(requested), config.model.contextWindow);
    if (window === config.maxContextWindow)
        return config;
    const warnings = window > config.maxContextWindow
        ? [...config.warnings, `Context of ${window} tokens is above the ${config.maxContextWindow} this device tier uses: it takes more memory.`]
        : config.warnings;
    return { ...config, maxContextWindow: window, warnings };
}
/** The fields of initialize() options that choose the text source. */
function sourcePicks(options) {
    const picked = {};
    for (const key of ['forceEngine', 'apiConfig', 'account', 'agent', 'model', 'family', 'contextWindow', 'kvCacheDtype', 'webllmKvCache']) {
        if (options[key] !== undefined)
            picked[key] = options[key];
    }
    return picked;
}
function stripSmartOptions(options) {
    const { capabilitiesDetector: _detector, engineFactory: _factory, modelResolver: _resolver, logger: _logger, catalog: _catalog, catalogUrl: _catalogUrl, modelUrls: _modelUrls, modelSource: _modelSource, mirrorOrg: _mirrorOrg, hubBaseUrl: _hubBaseUrl, profileOverrides: _profileOverrides, routing: _routing, preferredFamily: _preferredFamily, family: _family, tierModels: _tierModels, fallback: _fallback, tasks: _tasks, taskCatalog: _taskCatalog, transformers: _transformers, taskCacheDir: _taskCacheDir, prioritizeSpeed: _speed, engineOverride: _engineOverride, platform: _platform, ...rest } = options;
    return rest;
}
function deviceSummary(profile, platform) {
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
function pinCatalogTo(catalog, id) {
    // Only the chosen model: the router checks fit and picks the engine, but never swaps it for another.
    const only = { 0: id, 1: id, 2: id, 3: id, 4: id };
    return { ...catalog, models: catalog.models.filter(model => model.id === id), tiers: { browser: only, node: only }, families: undefined };
}
function applyOverrides(profile, overrides) {
    if (!overrides)
        return profile;
    const merged = { ...profile, ...overrides, capabilities: { ...profile.capabilities, ...overrides.capabilities } };
    // A corrected memory size also corrects the derived budget unless that was overridden too.
    if (overrides.memoryGB !== undefined && overrides.usableMemoryGB === undefined && profile.usableMemoryGB !== undefined) {
        merged.usableMemoryGB = overrides.memoryGB * (profile.usableMemoryGB / profile.memoryGB);
    }
    if (overrides.memoryGB !== undefined && merged.browser)
        merged.browser = { ...merged.browser, memoryReported: true };
    return merged;
}
function formatModelSize(sizeGB) {
    return sizeGB >= 1 ? `~${sizeGB.toFixed(1)}GB` : `~${Math.round(sizeGB * 1000)}MB`;
}
/** The download a text-model plan needs. */
function downloadRequestFor(plan) {
    const { config } = plan;
    const bytes = plan.modelSizeBytes ?? (config.model.modelSizeGB ?? 0) * 1024 ** 3;
    const url = plan.modelUrl;
    return {
        task: 'text-generation',
        modelId: plan.urlSource === 'catalog' || plan.urlSource === 'tier-override' ? config.catalogModel?.id ?? config.model.id : url ?? plan.webllmModelId ?? config.model.id,
        modelName: config.model.name,
        downloadMB: Math.round(bytes / 1024 ** 2),
        license: plan.urlSource === 'catalog' ? config.catalogModel?.license : undefined,
        engine: config.engine,
        ...(url ? { url } : {}),
        ...(url && repoOf(url) ? { repo: repoOf(url) } : {}),
        cached: false,
    };
}
function taskDownloadRequest(config) {
    return {
        task: config.task,
        modelId: config.model.id,
        modelName: config.model.name,
        downloadMB: Math.round(config.downloadMB),
        license: config.model.license,
        engine: String(config.device),
        repo: config.model.repo,
        cached: false,
    };
}
function stateForError(error) {
    if (error instanceof SignInRequiredError)
        return { status: 'needs-sign-in', progress: undefined, download: undefined, error: undefined };
    if (error instanceof DownloadDeclinedError)
        return { status: 'idle', progress: undefined, download: undefined, error };
    return { status: 'error', progress: undefined, download: undefined, error: error instanceof Error ? error : new Error(String(error)) };
}
/** The browser's built-in model (Chrome / Edge Prompt API), without creating a session. */
async function detectBuiltInAI(platform) {
    if (platform !== 'browser')
        return { available: false, reason: 'Only in browsers.' };
    const g = globalThis;
    const api = g.LanguageModel ?? g.ai?.languageModel;
    if (!api)
        return { available: false, reason: 'This browser has no built-in AI (Chrome or Edge with the on-device model).' };
    try {
        const availability = await (api.availability?.() ?? api.capabilities?.().then((c) => c.available));
        if (availability === 'unavailable' || availability === 'no')
            return { available: false, reason: 'The built-in AI is not available on this device.' };
        return { available: true };
    }
    catch {
        return { available: true };
    }
}
//# sourceMappingURL=SmartModeEngine.js.map