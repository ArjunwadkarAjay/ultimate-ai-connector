export type DeviceTier = 0 | 1 | 2 | 3 | 4;

/** Where the engine runs. Browser and Node have different memory models, so they have different tiers. */
export type RuntimePlatform = 'browser' | 'node';

/** Metadata for a concrete model (from the catalog or from Hugging Face discovery). */
export interface ModelSpec {
    id: string;
    name: string;
    family: string;
    parametersBillion: number;
    quantizationBits: number;
    modelSizeGB: number;
    contextWindow: number;
}

/** Search bounds used by the opt-in Hugging Face discovery mode. */
export interface ModelSearchSpec {
    family: string;
    minParametersBillion: number;
    maxParametersBillion: number;
    quantizationBits: number;
    maxModelSizeGB: number;
    contextWindow: number;
}

export const TIER_NAMES: Record<DeviceTier, string> = {
    0: 'Tier 0 (Micro/Edge)',
    1: 'Tier 1 (Budget)',
    2: 'Tier 2 (Standard)',
    3: 'Tier 3 (Capable)',
    4: 'Tier 4 (Power User)',
};

/**
 * Upper bound of *usable* memory (GB) for tiers 0–3 per platform. Anything above the last bound is tier 4.
 *
 * Browser: `navigator.deviceMemory` is capped at 8 and rounded (0.25 … 8), and usable = 75% of it,
 * so memory alone can only reach tier 2. Tiers 3–4 additionally require WebGPU (see SmartRouter).
 *
 * Node: usable = 70% of the container/cgroup memory limit (or physical RAM when unlimited).
 */
export const TIER_MEMORY_LIMITS_GB: Record<RuntimePlatform, [number, number, number, number]> = {
    browser: [1.5, 3, 6, 6],
    node: [1, 2, 4, 8],
};

/** Max context window the router allows per tier (further capped by the model's native window). */
export const TIER_CONTEXT_WINDOW: Record<RuntimePlatform, Record<DeviceTier, number>> = {
    browser: { 0: 2048, 1: 4096, 2: 4096, 3: 4096, 4: 4096 },
    node: { 0: 2048, 1: 4096, 2: 4096, 3: 8192, 4: 8192 },
};

/** Memory-only tier for a platform. The browser router may raise it to 3–4 when WebGPU is present. */
export function getDeviceTier(usableMemoryGB: number, platform: RuntimePlatform = 'browser'): DeviceTier {
    const limits = TIER_MEMORY_LIMITS_GB[platform];
    const index = limits.findIndex(limit => usableMemoryGB <= limit);
    return (index === -1 ? 4 : index) as DeviceTier;
}

/** Discovery search bounds derived from a known-good model, so discovery stays close to the catalog choice. */
export function getModelSearchSpec(model: ModelSpec, family: string = model.family): ModelSearchSpec {
    return {
        family: family.toLowerCase(),
        minParametersBillion: Math.round(model.parametersBillion * 0.5 * 100) / 100,
        maxParametersBillion: Math.round(model.parametersBillion * 1.5 * 100) / 100,
        quantizationBits: model.quantizationBits,
        maxModelSizeGB: Math.round(model.modelSizeGB * 1.25 * 100) / 100,
        contextWindow: model.contextWindow,
    };
}
