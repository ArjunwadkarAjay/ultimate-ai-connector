import type { DeviceTier, ModelSpec, RuntimePlatform } from '../utils/ModelRegistry.js';
import { FamilyLineups } from './Lineup.js';
/** A GGUF file on the Hugging Face Hub (used by llama.cpp in Node and wllama in the browser). */
export interface GgufArtifact {
    /** `owner/name` of the Hugging Face repository. */
    repo: string;
    /** Commit SHA (preferred, immutable) or branch name. Release builds must be pinned to a commit. */
    revision: string;
    /** Path of the file inside the repository. */
    file: string;
    /** Size of the file in bytes. Exact once pinned, approximate before. */
    sizeBytes: number;
    /** Hex sha256 of the file (the Git LFS object id). Verified after download when present. */
    sha256?: string;
}
/** A prebuilt WebLLM (MLC) model id, used by the WebGPU engine. */
export interface MlcArtifact {
    /** q4f16 build: needs the GPU's `shader-f16` feature. */
    modelId: string;
    vramRequiredMB: number;
    /** f32 build for GPUs without `shader-f16` (more VRAM, works everywhere WebGPU does). */
    f32ModelId?: string;
    f32VramRequiredMB?: number;
}
export interface CatalogModel {
    id: string;
    name: string;
    family: string;
    parametersBillion: number;
    quantizationBits: number;
    contextWindow: number;
    /** SPDX id or the model's own licence name (e.g. `llama3.2`). */
    license: string;
    gguf?: GgufArtifact;
    mlc?: MlcArtifact;
}
/** The default model for each tier (all five tiers). */
export type CatalogTierMap = Record<DeviceTier, string>;
export interface ModelCatalog {
    version: string;
    models: CatalogModel[];
    /** One default model per tier, per platform. */
    tiers: Record<RuntimePlatform, CatalogTierMap>;
    /**
     * Optional lineups per model family (`family: 'llama'`), per platform. Tiers left out use the
     * family's nearest lower tier.
     */
    families?: Partial<Record<RuntimePlatform, FamilyLineups>>;
}
export declare const DEFAULT_MODEL_CATALOG: ModelCatalog;
export interface CatalogValidationOptions {
    /** Require every GGUF to be pinned to a commit SHA and carry a sha256 (use for releases). */
    requirePinned?: boolean;
}
/**
 * Validate a catalog's structure. Returns a list of human readable problems (empty when valid).
 * Remote catalogs are validated before use, so a malformed file can never select a model.
 */
export declare function validateCatalog(catalog: unknown, options?: CatalogValidationOptions): string[];
export declare function assertValidCatalog(catalog: unknown, options?: CatalogValidationOptions): asserts catalog is ModelCatalog;
/** True when every GGUF in the catalog is pinned to an immutable commit and has a sha256. */
export declare function isCatalogPinned(catalog: ModelCatalog): boolean;
export declare function getCatalogModel(catalog: ModelCatalog, id: string): CatalogModel | undefined;
export interface GgufUrlOptions {
    /**
     * Replace the repository owner with your own Hugging Face organisation, e.g. `ultimate-ai-connector`.
     * Use this after mirroring the catalog's files so downloads only come from accounts you control.
     */
    mirrorOrg?: string;
    /** Hub base URL (default https://huggingface.co). Useful for self-hosted mirrors. */
    hubBaseUrl?: string;
}
export declare function getGgufUrl(artifact: GgufArtifact, options?: GgufUrlOptions): string;
/** Convert a catalog entry into the ModelSpec used by the router and the performance estimator. */
export declare function toModelSpec(model: CatalogModel, format: 'gguf' | 'mlc'): ModelSpec;
/**
 * Fetch, validate and return a catalog hosted at `url` (for example a `models.json` in your own
 * Hugging Face repository). Throws on network errors or invalid content; callers decide whether
 * to fall back to the bundled catalog.
 */
export declare function loadRemoteCatalog(url: string, fetcher?: typeof fetch): Promise<ModelCatalog>;
