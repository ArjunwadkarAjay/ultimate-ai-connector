import type { DeviceTier, ModelSpec, RuntimePlatform } from '../utils/ModelRegistry.js';
import { DEFAULT_MODEL_CATALOG_DATA } from './defaultCatalog.js';
import { FamilyLineups, validateLineup } from './Lineup.js';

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

export const DEFAULT_MODEL_CATALOG: ModelCatalog = DEFAULT_MODEL_CATALOG_DATA as unknown as ModelCatalog;

const TIERS: DeviceTier[] = [0, 1, 2, 3, 4];
const PLATFORMS: RuntimePlatform[] = ['browser', 'node'];
const COMMIT_SHA = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export interface CatalogValidationOptions {
    /** Require every GGUF to be pinned to a commit SHA and carry a sha256 (use for releases). */
    requirePinned?: boolean;
}

/**
 * Validate a catalog's structure. Returns a list of human readable problems (empty when valid).
 * Remote catalogs are validated before use, so a malformed file can never select a model.
 */
export function validateCatalog(catalog: unknown, options: CatalogValidationOptions = {}): string[] {
    const errors: string[] = [];
    if (!isObject(catalog)) return ['catalog must be an object'];
    const { version, models, tiers } = catalog as Record<string, unknown>;
    if (typeof version !== 'string' || !version) errors.push('catalog.version must be a non-empty string');
    if (!Array.isArray(models) || models.length === 0) {
        errors.push('catalog.models must be a non-empty array');
        return errors;
    }

    const ids = new Set<string>();
    models.forEach((model, index) => {
        const where = `models[${index}]`;
        if (!isObject(model)) {
            errors.push(`${where} must be an object`);
            return;
        }
        const m = model as Record<string, any>;
        if (typeof m.id !== 'string' || !m.id) errors.push(`${where}.id must be a non-empty string`);
        else if (ids.has(m.id)) errors.push(`${where}.id "${m.id}" is duplicated`);
        else ids.add(m.id);
        for (const key of ['name', 'family', 'license']) {
            if (typeof m[key] !== 'string' || !m[key]) errors.push(`${where}.${key} must be a non-empty string`);
        }
        for (const key of ['parametersBillion', 'quantizationBits', 'contextWindow']) {
            if (!isPositive(m[key])) errors.push(`${where}.${key} must be a positive number`);
        }
        if (!m.gguf && !m.mlc) errors.push(`${where} must define at least one of gguf or mlc`);
        if (m.gguf !== undefined) {
            const g = m.gguf;
            if (!isObject(g)) errors.push(`${where}.gguf must be an object`);
            else {
                if (typeof g.repo !== 'string' || !REPO.test(g.repo)) errors.push(`${where}.gguf.repo must look like owner/name`);
                if (typeof g.file !== 'string' || !g.file.toLowerCase().endsWith('.gguf') || g.file.includes('..')) {
                    errors.push(`${where}.gguf.file must be a relative .gguf path`);
                }
                if (typeof g.revision !== 'string' || !g.revision) errors.push(`${where}.gguf.revision must be a non-empty string`);
                else if (options.requirePinned && !COMMIT_SHA.test(g.revision)) errors.push(`${where}.gguf.revision must be a 40-char commit SHA`);
                if (!isPositive(g.sizeBytes)) errors.push(`${where}.gguf.sizeBytes must be a positive number`);
                if (g.sha256 !== undefined && (typeof g.sha256 !== 'string' || !SHA256.test(g.sha256))) {
                    errors.push(`${where}.gguf.sha256 must be a 64-char lowercase hex string`);
                } else if (options.requirePinned && g.sha256 === undefined) {
                    errors.push(`${where}.gguf.sha256 is required for a pinned catalog`);
                }
            }
        }
        if (m.mlc !== undefined) {
            if (!isObject(m.mlc) || typeof m.mlc.modelId !== 'string' || !m.mlc.modelId) errors.push(`${where}.mlc.modelId must be a non-empty string`);
            else if (!isPositive(m.mlc.vramRequiredMB)) errors.push(`${where}.mlc.vramRequiredMB must be a positive number`);
            else if (m.mlc.f32ModelId !== undefined && (typeof m.mlc.f32ModelId !== 'string' || !isPositive(m.mlc.f32VramRequiredMB))) {
                errors.push(`${where}.mlc.f32ModelId needs a string id and a positive f32VramRequiredMB`);
            }
        }
    });

    if (!isObject(tiers)) {
        errors.push('catalog.tiers must be an object');
        return errors;
    }
    const known = (id: string) => (ids.has(id) ? undefined : `references unknown model "${id}"`);
    for (const platform of PLATFORMS) {
        errors.push(...validateLineup((tiers as Record<string, unknown>)[platform], `catalog.tiers.${platform}`, known, true));
    }
    const { families } = catalog as Record<string, unknown>;
    if (families !== undefined) {
        if (!isObject(families)) errors.push('catalog.families must be an object');
        else {
            for (const [platform, lineups] of Object.entries(families)) {
                if (!PLATFORMS.includes(platform as RuntimePlatform)) {
                    errors.push(`catalog.families has an unknown platform "${platform}"`);
                    continue;
                }
                if (!isObject(lineups)) {
                    errors.push(`catalog.families.${platform} must be an object of family lineups`);
                    continue;
                }
                for (const [family, lineup] of Object.entries(lineups)) {
                    if (family !== family.toLowerCase()) errors.push(`catalog.families.${platform}.${family}: family names must be lower case`);
                    errors.push(...validateLineup(lineup, `catalog.families.${platform}.${family}`, known, false));
                }
            }
        }
    }
    return errors;
}

export function assertValidCatalog(catalog: unknown, options?: CatalogValidationOptions): asserts catalog is ModelCatalog {
    const errors = validateCatalog(catalog, options);
    if (errors.length) throw new Error(`Invalid model catalog:\n - ${errors.join('\n - ')}`);
}

/** True when every GGUF in the catalog is pinned to an immutable commit and has a sha256. */
export function isCatalogPinned(catalog: ModelCatalog): boolean {
    return validateCatalog(catalog, { requirePinned: true }).length === 0;
}

export function getCatalogModel(catalog: ModelCatalog, id: string): CatalogModel | undefined {
    return catalog.models.find(model => model.id === id);
}

export interface GgufUrlOptions {
    /**
     * Replace the repository owner with your own Hugging Face organisation, e.g. `ultimate-ai-connector`.
     * Use this after mirroring the catalog's files so downloads only come from accounts you control.
     */
    mirrorOrg?: string;
    /** Hub base URL (default https://huggingface.co). Useful for self-hosted mirrors. */
    hubBaseUrl?: string;
}

export function getGgufUrl(artifact: GgufArtifact, options: GgufUrlOptions = {}): string {
    const base = (options.hubBaseUrl ?? 'https://huggingface.co').replace(/\/+$/, '');
    const [owner, name] = artifact.repo.split('/');
    const repo = `${options.mirrorOrg ?? owner}/${name}`;
    const file = artifact.file.split('/').map(encodeURIComponent).join('/');
    return `${base}/${repo}/resolve/${encodeURIComponent(artifact.revision)}/${file}?download=true`;
}

/** Convert a catalog entry into the ModelSpec used by the router and the performance estimator. */
export function toModelSpec(model: CatalogModel, format: 'gguf' | 'mlc'): ModelSpec {
    const sizeBytes = model.gguf?.sizeBytes;
    const modelSizeGB = format === 'mlc' || sizeBytes === undefined
        ? (model.parametersBillion * model.quantizationBits) / 8
        : sizeBytes / 1e9;
    return {
        id: model.id,
        name: model.name,
        family: model.family,
        parametersBillion: model.parametersBillion,
        quantizationBits: model.quantizationBits,
        modelSizeGB,
        contextWindow: model.contextWindow,
    };
}

/**
 * Fetch, validate and return a catalog hosted at `url` (for example a `models.json` in your own
 * Hugging Face repository). Throws on network errors or invalid content; callers decide whether
 * to fall back to the bundled catalog.
 */
export async function loadRemoteCatalog(url: string, fetcher: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<ModelCatalog> {
    if (!/^https:\/\//i.test(url)) throw new Error(`Catalog URL must use https: ${url}`);
    const response = await fetcher(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Failed to fetch model catalog (${response.status}) from ${url}`);
    const catalog: unknown = await response.json();
    assertValidCatalog(catalog);
    return catalog;
}

function isObject(value: unknown): value is Record<string, any> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositive(value: unknown): boolean {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
