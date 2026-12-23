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
export declare const TIER_NAMES: Record<DeviceTier, string>;
/**
 * Upper bound of *usable* memory (GB) for tiers 0–3 per platform. Anything above the last bound is tier 4.
 *
 * Browser: `navigator.deviceMemory` is capped at 8 and rounded (0.25 … 8), and usable = 75% of it,
 * so memory alone can only reach tier 2. Tiers 3–4 additionally require WebGPU (see SmartRouter).
 *
 * Node: usable = 70% of the container/cgroup memory limit (or physical RAM when unlimited).
 */
export declare const TIER_MEMORY_LIMITS_GB: Record<RuntimePlatform, [number, number, number, number]>;
/** Max context window the router allows per tier (further capped by the model's native window). */
export declare const TIER_CONTEXT_WINDOW: Record<RuntimePlatform, Record<DeviceTier, number>>;
/** Memory-only tier for a platform. The browser router may raise it to 3–4 when WebGPU is present. */
export declare function getDeviceTier(usableMemoryGB: number, platform?: RuntimePlatform): DeviceTier;
/** Discovery search bounds derived from a known-good model, so discovery stays close to the catalog choice. */
export declare function getModelSearchSpec(model: ModelSpec, family?: string): ModelSearchSpec;
