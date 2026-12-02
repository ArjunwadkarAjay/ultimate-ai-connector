import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import {
    DeviceTier,
    getDeviceTier,
    getModelSearchSpec,
    ModelSearchSpec,
    ModelSpec,
    RuntimePlatform,
    TIER_CONTEXT_WINDOW,
} from './ModelRegistry.js';
import { PerformanceEstimator, PerformanceEstimate } from './PerformanceEstimator.js';
import { CatalogModel, DEFAULT_MODEL_CATALOG, getCatalogModel, ModelCatalog, toModelSpec } from '../catalog/ModelCatalog.js';
import { familyNames, lineupCandidates } from '../catalog/Lineup.js';
import { Engine } from '../engine.js';

export interface RouterOptions {
    platform?: RuntimePlatform;
    /**
     * Use a model family's lineup (`qwen`, `llama`, `smollm`, `phi`, … as listed in the catalog's
     * `families`) instead of the default one-model-per-tier lineup.
     */
    family?: string;
    /** @deprecated Use `family`. */
    preferredFamily?: string;
    /** Pick from tier 0 for the fastest possible responses. */
    prioritizeSpeed?: boolean;
    /** Force a specific engine instead of choosing one from the device's capabilities. */
    engine?: Engine;
    catalog?: ModelCatalog;
    /** Never go above this tier (e.g. to cap download size for your audience). */
    maxTier?: DeviceTier;
    /** Skip models estimated slower than this (soft: used only if nothing faster fits). Default 4 tokens/s. */
    minTokensPerSecond?: number;
    /** Largest model download allowed, in GB (soft). Defaults from Save-Data / connection type. */
    maxDownloadGB?: number;
    /** Respect Save-Data and slow connections when no maxDownloadGB is given. Default true. */
    respectDataSaver?: boolean;
    /** Step down one tier on low battery (< 20%, not charging). Default true. */
    respectBattery?: boolean;
}

export interface CandidateReport {
    id: string;
    engine: Engine;
    accepted: boolean;
    /** Why the candidate was rejected (hard limits first). Empty when accepted. */
    rejectedBecause: string[];
    estimatedTokensPerSec: number;
    memoryRequiredGB: number;
    downloadGB: number;
}

export interface SmartConfig {
    platform: RuntimePlatform;
    engine: Engine;
    model: ModelSpec;
    /** The catalog entry the model came from. */
    catalogModel: CatalogModel;
    /** WebLLM model id to load on WebGPU (f16 or f32 build depending on the GPU). */
    mlcModelId?: string;
    /** Bounds for opt-in Hugging Face discovery, derived from the catalog model. */
    modelSearch: ModelSearchSpec;
    maxContextWindow: number;
    tier: DeviceTier;
    estimatedTokensPerSec: number;
    performanceEstimate: PerformanceEstimate;
    /** Non-fatal problems, e.g. "no model fits this device, using the smallest". */
    warnings: string[];
    /** How the tier was decided, in plain language. */
    reasons: string[];
    /** Every candidate that was considered, in order, with the verdict. */
    candidates: CandidateReport[];
}

/** GPU bandwidth (GB/s) from which a WebGPU browser is treated as a high-end tier-4 device. */
export const HIGH_END_GPU_BANDWIDTH_GBS = 400;
/** Highest tier used on phones and tablets (thermal limits and aggressive tab killing). */
export const MOBILE_MAX_TIER: DeviceTier = 2;
export const DEFAULT_MIN_TOKENS_PER_SECOND = 4;

const GGUF_ENGINES: Engine[] = ['wasm', 'node-native'];

interface Evaluated {
    catalogModel: CatalogModel;
    engine: Engine;
    model: ModelSpec;
    mlcModelId?: string;
    maxContextWindow: number;
    performanceEstimate: PerformanceEstimate;
    servable: boolean;
    hard: string[];
    soft: string[];
    downloadGB: number;
}

export class SmartRouter {
    /** Work out the device tier from memory and (in the browser) WebGPU, form factor and battery. */
    static selectTier(profile: DeviceProfile, platform: RuntimePlatform = 'browser', options: RouterOptions = {}): DeviceTier {
        return SmartRouter.decideTier(profile, platform, options).tier;
    }

    static decideTier(profile: DeviceProfile, platform: RuntimePlatform = 'browser', options: RouterOptions = {}): { tier: DeviceTier; reasons: string[] } {
        const reasons: string[] = [];
        if (options.prioritizeSpeed) return { tier: 0, reasons: ['prioritizeSpeed: always tier 0'] };

        const usableMemoryGB = profile.usableMemoryGB ?? profile.memoryGB * (platform === 'node' ? 0.7 : 0.75);
        let tier = getDeviceTier(usableMemoryGB, platform);
        reasons.push(`${usableMemoryGB.toFixed(1)}GB usable memory → tier ${tier}`);
        if (platform === 'browser' && profile.browser && !profile.browser.memoryReported) {
            reasons.push(`browser hides device memory; assumed ${profile.memoryGB}GB (pass profileOverrides.memoryGB if you know better)`);
        }

        if (platform === 'browser') {
            // Memory alone never goes past tier 2 in a browser: without a GPU the 4GB WASM heap and CPU
            // speed are the limit, however much RAM is reported (newer Chromium reports above 8GB).
            if (tier > 2) {
                tier = 2;
                reasons.push('memory alone is capped at tier 2 in browsers (tiers 3–4 need WebGPU)');
            }
            if (profile.gpu?.isFallbackAdapter) reasons.push(`WebGPU adapter is a software renderer (${profile.gpu.description ?? 'fallback'}); ignoring it`);
            if (tier >= 2 && profile.capabilities.hasWebGPU && profile.memoryGB >= 8) {
                const bandwidth = profile.gpuMemoryBandwidthGBs ?? 0;
                const vram = profile.vramGB ?? 0;
                tier = bandwidth >= HIGH_END_GPU_BANDWIDTH_GBS || vram >= 8 ? 4 : 3;
                reasons.push(`WebGPU (${profile.gpu?.description ?? 'unknown GPU'}, ~${bandwidth || '?'}GB/s${vram ? `, ${vram}GB VRAM` : ''}) → tier ${tier}`);
            }
            if (profile.browser?.mobile && tier > MOBILE_MAX_TIER) {
                tier = MOBILE_MAX_TIER;
                reasons.push(`mobile device → capped at tier ${MOBILE_MAX_TIER}`);
            }
        }

        const power = profile.power;
        if ((options.respectBattery ?? true) && power && power.charging === false && (power.level ?? 1) < 0.2 && tier > 0) {
            tier = (tier - 1) as DeviceTier;
            reasons.push(`battery at ${Math.round((power.level ?? 0) * 100)}% and not charging → tier ${tier}`);
        }
        if (options.maxTier !== undefined && tier > options.maxTier) {
            tier = options.maxTier;
            reasons.push(`maxTier option → tier ${tier}`);
        }
        return { tier, reasons };
    }

    /** Download cap from options or from Save-Data / connection quality (undefined = no cap). */
    static downloadLimitGB(profile: DeviceProfile, options: RouterOptions = {}): number | undefined {
        if (options.maxDownloadGB !== undefined) return options.maxDownloadGB;
        if (options.respectDataSaver === false || !profile.network) return undefined;
        const { saveData, effectiveType } = profile.network;
        if (effectiveType === 'slow-2g' || effectiveType === '2g') return 0.3;
        if (saveData) return 0.5;
        if (effectiveType === '3g') return 1;
        return undefined;
    }

    static async selectBestConfiguration(profile: DeviceProfile, options: RouterOptions = {}): Promise<SmartConfig | null> {
        const platform = options.platform ?? 'browser';
        const catalog = options.catalog ?? DEFAULT_MODEL_CATALOG;
        const { tier, reasons } = SmartRouter.decideTier(profile, platform, options);
        const family = (options.family ?? options.preferredFamily)?.toLowerCase();
        const warnings: string[] = [];

        const { models: candidates, familyIds } = SmartRouter.lineupFor(catalog, platform, tier, family);
        if (candidates.length === 0) return null;

        const hasF16 = profile.gpu?.hasF16 ?? profile.capabilities.webgpuFeatures?.includes('shader-f16') ?? true;
        const mlcFor = (model: CatalogModel) => {
            if (!model.mlc) return undefined;
            if (hasF16) return { id: model.mlc.modelId, vramMB: model.mlc.vramRequiredMB };
            return model.mlc.f32ModelId ? { id: model.mlc.f32ModelId, vramMB: model.mlc.f32VramRequiredMB! } : undefined;
        };
        const engineFor = (model: CatalogModel): Engine => {
            if (options.engine) return options.engine;
            if (platform === 'node') return 'node-native';
            return profile.capabilities.hasWebGPU && mlcFor(model) ? 'webgpu' : 'wasm';
        };

        const contextCap = TIER_CONTEXT_WINDOW[platform][tier];
        const downloadCap = SmartRouter.downloadLimitGB(profile, options);
        const freeStorageGB = profile.storage?.quotaGB !== undefined
            ? Math.max(0, profile.storage.quotaGB - (profile.storage.usageGB ?? 0)) * 0.8
            : undefined;
        const minSpeed = options.minTokensPerSecond ?? DEFAULT_MIN_TOKENS_PER_SECOND;

        const evaluated: Evaluated[] = candidates.map(catalogModel => {
            const engine = engineFor(catalogModel);
            const mlc = engine === 'webgpu' ? mlcFor(catalogModel) : undefined;
            const model = toModelSpec(catalogModel, engine === 'webgpu' ? 'mlc' : 'gguf');
            const maxContextWindow = Math.min(contextCap, model.contextWindow);
            const performanceEstimate = SmartRouter.assess(model, profile, engine, maxContextWindow);
            const hard: string[] = [];
            const soft: string[] = [];

            const servable = SmartRouter.canServe(catalogModel, engine, Boolean(mlc));
            if (!servable) {
                hard.push(engine === 'webgpu' ? 'no WebGPU build for this GPU (needs shader-f16)' : `no ${engine} artifact`);
            }
            if (!performanceEstimate.canRun) hard.push(performanceEstimate.incompatibilityReason ?? 'does not fit in memory');
            if (mlc && platform === 'browser') {
                const gpuBudgetGB = profile.vramGB && profile.gpu?.integrated === false
                    ? profile.vramGB * 0.9
                    : (profile.usableMemoryGB ?? profile.memoryGB * 0.75);
                if (mlc.vramMB / 1024 > gpuBudgetGB) hard.push(`needs ${(mlc.vramMB / 1024).toFixed(1)}GB GPU memory, budget ${gpuBudgetGB.toFixed(1)}GB`);
            }

            const downloadGB = engine === 'webgpu' ? model.modelSizeGB : (catalogModel.gguf?.sizeBytes ?? 0) / 1e9 || model.modelSizeGB;
            if (platform === 'browser' && freeStorageGB !== undefined && downloadGB > freeStorageGB) {
                hard.push(`${downloadGB.toFixed(2)}GB download exceeds free browser storage (${freeStorageGB.toFixed(2)}GB)`);
            }
            if (downloadCap !== undefined && downloadGB > downloadCap) {
                soft.push(`${downloadGB.toFixed(2)}GB download exceeds the ${downloadCap}GB limit for this connection`);
            }
            if (performanceEstimate.estimatedTokensPerSec < minSpeed) {
                soft.push(`estimated ${performanceEstimate.estimatedTokensPerSec} tokens/s is below the ${minSpeed} tokens/s target`);
            }
            return { catalogModel, engine, model, mlcModelId: mlc?.id, maxContextWindow, performanceEstimate, servable, hard, soft, downloadGB };
        });

        let chosen = evaluated.find(entry => entry.hard.length === 0 && entry.soft.length === 0);
        if (!chosen) {
            chosen = evaluated.find(entry => entry.hard.length === 0);
            if (chosen) warnings.push(`No model met every preference; using ${chosen.model.name} (${chosen.soft.join('; ')}).`);
        }
        if (!chosen && platform === 'browser' && !options.engine && profile.capabilities.hasWebGPU) {
            // WebGPU is present but too limited for any model: plan as a CPU-only device instead.
            const cpu = await SmartRouter.selectBestConfiguration(
                { ...profile, capabilities: { ...profile.capabilities, hasWebGPU: false } },
                options
            );
            if (cpu) cpu.warnings.unshift('WebGPU is available but cannot fit any catalog model; using WASM (CPU).');
            return cpu;
        }
        if (!chosen) {
            const servable = evaluated.filter(entry => entry.servable);
            if (servable.length === 0) return null;
            chosen = [...servable].sort((a, b) => a.model.modelSizeGB - b.model.modelSizeGB)[0];
            warnings.push(`No catalog model passed the memory check for this device; using the smallest (${chosen.model.name}). ${chosen.hard.join('; ')}`.trim());
        }

        if (family && familyIds.size && !familyIds.has(chosen.catalogModel.id) && chosen.catalogModel.family.toLowerCase() !== family) {
            warnings.push(`No ${family} model fits this device (tier ${tier}); using ${chosen.model.name} from the default lineup.`);
        }

        return {
            platform,
            engine: chosen.engine,
            model: chosen.model,
            catalogModel: chosen.catalogModel,
            mlcModelId: chosen.mlcModelId,
            modelSearch: getModelSearchSpec(chosen.model, family ?? chosen.model.family),
            maxContextWindow: chosen.maxContextWindow,
            tier,
            estimatedTokensPerSec: chosen.performanceEstimate.estimatedTokensPerSec,
            performanceEstimate: chosen.performanceEstimate,
            warnings,
            reasons,
            candidates: evaluated.map(entry => ({
                id: entry.catalogModel.id,
                engine: entry.engine,
                accepted: entry === chosen,
                rejectedBecause: entry === chosen ? [] : [...entry.hard, ...entry.soft],
                estimatedTokensPerSec: entry.performanceEstimate.estimatedTokensPerSec,
                memoryRequiredGB: entry.performanceEstimate.effectiveMemoryRequiredGB,
                downloadGB: Math.round(entry.downloadGB * 100) / 100,
            })),
        };
    }

    /**
     * Candidate order for a tier: the lineup's model for that tier, then each lower tier's model,
     * then the catalog's smaller models (largest first) as a last resort for very small devices.
     * With a family, that family's lineup comes first and the default lineup after it.
     */
    static candidatesFor(catalog: ModelCatalog, platform: RuntimePlatform, tier: DeviceTier, family?: string): CatalogModel[] {
        return SmartRouter.lineupFor(catalog, platform, tier, family?.toLowerCase()).models;
    }

    private static lineupFor(catalog: ModelCatalog, platform: RuntimePlatform, tier: DeviceTier, family?: string): { models: CatalogModel[]; familyIds: Set<string> } {
        const lineups = catalog.families?.[platform];
        const familyModels = family && !lineups?.[family]
            ? catalog.models.filter(model => model.family.toLowerCase() === family).sort((a, b) => b.parametersBillion - a.parametersBillion).map(model => model.id)
            : [];
        if (family && !lineups?.[family] && familyModels.length === 0) {
            const known = [...new Set([...familyNames(lineups), ...catalog.models.map(model => model.family.toLowerCase())])].sort();
            throw new Error(`Unknown model family "${family}". Available: ${known.join(', ')}`);
        }
        const { ids, familyIds } = lineupCandidates(catalog.tiers[platform], lineups, tier, family, familyModels);
        const models = ids.map(id => getCatalogModel(catalog, id)).filter((model): model is CatalogModel => Boolean(model));
        if (models.length === 0) return { models, familyIds };
        const smallest = Math.min(...models.map(model => model.parametersBillion));
        const smaller = catalog.models
            .filter(model => !ids.includes(model.id) && model.parametersBillion < smallest)
            .sort((a, b) => b.parametersBillion - a.parametersBillion);
        return { models: [...models, ...smaller], familyIds };
    }

    private static canServe(model: CatalogModel, engine: Engine, hasMlcBuild: boolean): boolean {
        if (engine === 'webgpu') return hasMlcBuild;
        if (GGUF_ENGINES.includes(engine)) return Boolean(model.gguf);
        return true;
    }

    private static assess(model: ModelSpec, profile: DeviceProfile, engine: Engine, contextWindow: number): PerformanceEstimate {
        if (engine === 'node-native' || engine === 'node-rwkv') return PerformanceEstimator.assessNode(model, profile, contextWindow);
        const gpu = engine === 'webgpu';
        return PerformanceEstimator.assess(
            model,
            { ...profile, capabilities: { ...profile.capabilities, hasWebGPU: gpu && profile.capabilities.hasWebGPU } },
            contextWindow
        );
    }
}
