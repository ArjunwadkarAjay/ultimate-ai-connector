import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { DeviceTier, ModelSearchSpec, ModelSpec, RuntimePlatform } from './ModelRegistry.js';
import { PerformanceEstimate } from './PerformanceEstimator.js';
import { CatalogModel, ModelCatalog } from '../catalog/ModelCatalog.js';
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
export declare const HIGH_END_GPU_BANDWIDTH_GBS = 400;
/** Highest tier used on phones and tablets (thermal limits and aggressive tab killing). */
export declare const MOBILE_MAX_TIER: DeviceTier;
export declare const DEFAULT_MIN_TOKENS_PER_SECOND = 4;
export declare class SmartRouter {
    /** Work out the device tier from memory and (in the browser) WebGPU, form factor and battery. */
    static selectTier(profile: DeviceProfile, platform?: RuntimePlatform, options?: RouterOptions): DeviceTier;
    static decideTier(profile: DeviceProfile, platform?: RuntimePlatform, options?: RouterOptions): {
        tier: DeviceTier;
        reasons: string[];
    };
    /** Download cap from options or from Save-Data / connection quality (undefined = no cap). */
    static downloadLimitGB(profile: DeviceProfile, options?: RouterOptions): number | undefined;
    static selectBestConfiguration(profile: DeviceProfile, options?: RouterOptions): Promise<SmartConfig | null>;
    /**
     * Candidate order for a tier: the lineup's model for that tier, then each lower tier's model,
     * then the catalog's smaller models (largest first) as a last resort for very small devices.
     * With a family, that family's lineup comes first and the default lineup after it.
     */
    static candidatesFor(catalog: ModelCatalog, platform: RuntimePlatform, tier: DeviceTier, family?: string): CatalogModel[];
    private static lineupFor;
    private static canServe;
    private static assess;
}
