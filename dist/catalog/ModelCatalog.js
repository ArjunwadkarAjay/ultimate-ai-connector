import { DEFAULT_MODEL_CATALOG_DATA } from './defaultCatalog.js';
import { validateLineup } from './Lineup.js';
export const DEFAULT_MODEL_CATALOG = DEFAULT_MODEL_CATALOG_DATA;
const TIERS = [0, 1, 2, 3, 4];
const PLATFORMS = ['browser', 'node'];
const COMMIT_SHA = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;
/**
 * Validate a catalog's structure. Returns a list of human readable problems (empty when valid).
 * Remote catalogs are validated before use, so a malformed file can never select a model.
 */
export function validateCatalog(catalog, options = {}) {
    const errors = [];
    if (!isObject(catalog))
        return ['catalog must be an object'];
    const { version, models, tiers } = catalog;
    if (typeof version !== 'string' || !version)
        errors.push('catalog.version must be a non-empty string');
    if (!Array.isArray(models) || models.length === 0) {
        errors.push('catalog.models must be a non-empty array');
        return errors;
    }
    const ids = new Set();
    models.forEach((model, index) => {
        const where = `models[${index}]`;
        if (!isObject(model)) {
            errors.push(`${where} must be an object`);
            return;
        }
        const m = model;
        if (typeof m.id !== 'string' || !m.id)
            errors.push(`${where}.id must be a non-empty string`);
        else if (ids.has(m.id))
            errors.push(`${where}.id "${m.id}" is duplicated`);
        else
            ids.add(m.id);
        for (const key of ['name', 'family', 'license']) {
            if (typeof m[key] !== 'string' || !m[key])
                errors.push(`${where}.${key} must be a non-empty string`);
        }
        for (const key of ['parametersBillion', 'quantizationBits', 'contextWindow']) {
            if (!isPositive(m[key]))
                errors.push(`${where}.${key} must be a positive number`);
        }
        if (!m.gguf && !m.mlc)
            errors.push(`${where} must define at least one of gguf or mlc`);
        if (m.gguf !== undefined) {
            const g = m.gguf;
            if (!isObject(g))
                errors.push(`${where}.gguf must be an object`);
            else {
                if (typeof g.repo !== 'string' || !REPO.test(g.repo))
                    errors.push(`${where}.gguf.repo must look like owner/name`);
                if (typeof g.file !== 'string' || !g.file.toLowerCase().endsWith('.gguf') || g.file.includes('..')) {
                    errors.push(`${where}.gguf.file must be a relative .gguf path`);
                }
                if (typeof g.revision !== 'string' || !g.revision)
                    errors.push(`${where}.gguf.revision must be a non-empty string`);
                else if (options.requirePinned && !COMMIT_SHA.test(g.revision))
                    errors.push(`${where}.gguf.revision must be a 40-char commit SHA`);
                if (!isPositive(g.sizeBytes))
                    errors.push(`${where}.gguf.sizeBytes must be a positive number`);
                if (g.sha256 !== undefined && (typeof g.sha256 !== 'string' || !SHA256.test(g.sha256))) {
                    errors.push(`${where}.gguf.sha256 must be a 64-char lowercase hex string`);
                }
                else if (options.requirePinned && g.sha256 === undefined) {
                    errors.push(`${where}.gguf.sha256 is required for a pinned catalog`);
                }
            }
        }
        if (m.mlc !== undefined) {
            if (!isObject(m.mlc) || typeof m.mlc.modelId !== 'string' || !m.mlc.modelId)
                errors.push(`${where}.mlc.modelId must be a non-empty string`);
            else if (!isPositive(m.mlc.vramRequiredMB))
                errors.push(`${where}.mlc.vramRequiredMB must be a positive number`);
            else if (m.mlc.f32ModelId !== undefined && (typeof m.mlc.f32ModelId !== 'string' || !isPositive(m.mlc.f32VramRequiredMB))) {
                errors.push(`${where}.mlc.f32ModelId needs a string id and a positive f32VramRequiredMB`);
            }
        }
    });
    if (!isObject(tiers)) {
        errors.push('catalog.tiers must be an object');
        return errors;
    }
    const known = (id) => (ids.has(id) ? undefined : `references unknown model "${id}"`);
    for (const platform of PLATFORMS) {
        errors.push(...validateLineup(tiers[platform], `catalog.tiers.${platform}`, known, true));
    }
    const { families } = catalog;
    if (families !== undefined) {
        if (!isObject(families))
            errors.push('catalog.families must be an object');
        else {
            for (const [platform, lineups] of Object.entries(families)) {
                if (!PLATFORMS.includes(platform)) {
                    errors.push(`catalog.families has an unknown platform "${platform}"`);
                    continue;
                }
                if (!isObject(lineups)) {
                    errors.push(`catalog.families.${platform} must be an object of family lineups`);
                    continue;
                }
                for (const [family, lineup] of Object.entries(lineups)) {
                    if (family !== family.toLowerCase())
                        errors.push(`catalog.families.${platform}.${family}: family names must be lower case`);
                    errors.push(...validateLineup(lineup, `catalog.families.${platform}.${family}`, known, false));
                }
            }
        }
    }
    return errors;
}
export function assertValidCatalog(catalog, options) {
    const errors = validateCatalog(catalog, options);
    if (errors.length)
        throw new Error(`Invalid model catalog:\n - ${errors.join('\n - ')}`);
}
/** True when every GGUF in the catalog is pinned to an immutable commit and has a sha256. */
export function isCatalogPinned(catalog) {
    return validateCatalog(catalog, { requirePinned: true }).length === 0;
}
export function getCatalogModel(catalog, id) {
    return catalog.models.find(model => model.id === id);
}
export function getGgufUrl(artifact, options = {}) {
    const base = (options.hubBaseUrl ?? 'https://huggingface.co').replace(/\/+$/, '');
    const [owner, name] = artifact.repo.split('/');
    const repo = `${options.mirrorOrg ?? owner}/${name}`;
    const file = artifact.file.split('/').map(encodeURIComponent).join('/');
    return `${base}/${repo}/resolve/${encodeURIComponent(artifact.revision)}/${file}?download=true`;
}
/** Convert a catalog entry into the ModelSpec used by the router and the performance estimator. */
export function toModelSpec(model, format) {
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
export async function loadRemoteCatalog(url, fetcher = globalThis.fetch.bind(globalThis)) {
    if (!/^https:\/\//i.test(url))
        throw new Error(`Catalog URL must use https: ${url}`);
    const response = await fetcher(url, { headers: { Accept: 'application/json' } });
    if (!response.ok)
        throw new Error(`Failed to fetch model catalog (${response.status}) from ${url}`);
    const catalog = await response.json();
    assertValidCatalog(catalog);
    return catalog;
}
function isObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isPositive(value) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
//# sourceMappingURL=ModelCatalog.js.map