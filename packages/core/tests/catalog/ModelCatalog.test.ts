import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import {
    assertValidCatalog,
    DEFAULT_MODEL_CATALOG,
    getCatalogModel,
    getGgufUrl,
    isCatalogPinned,
    loadRemoteCatalog,
    ModelCatalog,
    toModelSpec,
    validateCatalog,
} from '../../src/catalog/ModelCatalog.js';

const clone = (): any => JSON.parse(JSON.stringify(DEFAULT_MODEL_CATALOG));

describe('ModelCatalog', () => {
    it('bundled catalog is valid', () => {
        expect(validateCatalog(DEFAULT_MODEL_CATALOG)).toEqual([]);
    });

    it('generated defaultCatalog.ts is in sync with catalog/models.json', () => {
        const json = JSON.parse(readFileSync(path.resolve(__dirname, '../../catalog/models.json'), 'utf8'));
        delete json.$comment;
        expect(DEFAULT_MODEL_CATALOG).toEqual(json);
    });

    it('every model has a GGUF so CPU fallback is always possible', () => {
        for (const model of DEFAULT_MODEL_CATALOG.models) expect(model.gguf, model.id).toBeDefined();
    });

    it('only ships licences that allow commercial use', () => {
        const allowed = new Set(['apache-2.0', 'mit', 'llama3.1', 'llama3.2']);
        for (const model of DEFAULT_MODEL_CATALOG.models) expect(allowed.has(model.license), `${model.id}: ${model.license}`).toBe(true);
    });

    it('has one default model per tier, never smaller than the tier below', () => {
        for (const platform of ['browser', 'node'] as const) {
            const lineup = DEFAULT_MODEL_CATALOG.tiers[platform];
            const sizes = ([0, 1, 2, 3, 4] as const).map(tier => {
                expect(typeof lineup[tier]).toBe('string');
                return getCatalogModel(DEFAULT_MODEL_CATALOG, lineup[tier])!.gguf!.sizeBytes;
            });
            expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
        }
    });

    it('offers family lineups whose models belong to that family and grow with the tier', () => {
        for (const platform of ['browser', 'node'] as const) {
            const families = DEFAULT_MODEL_CATALOG.families![platform]!;
            expect(Object.keys(families).sort()).toEqual(['llama', 'phi', 'qwen', 'smollm']);
            for (const [family, lineup] of Object.entries(families)) {
                const models = Object.entries(lineup).sort(([a], [b]) => Number(a) - Number(b)).map(([, id]) => getCatalogModel(DEFAULT_MODEL_CATALOG, id!)!);
                for (const model of models) expect(model.family).toBe(family);
                const sizes = models.map(model => model.parametersBillion);
                expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
            }
        }
    });

    it('validates family lineups', () => {
        const bad = clone();
        bad.families = { browser: { Qwen: { 0: 'missing-model' }, llama: { 9: 'llama-3.2-1b-instruct', 1: ['llama-3.2-1b-instruct'] } }, tv: {} };
        expect(validateCatalog(bad)).toEqual([
            'catalog.families.browser.Qwen: family names must be lower case',
            'catalog.families.browser.Qwen.0: references unknown model "missing-model"',
            'catalog.families.browser.llama has an unknown tier "9"',
            'catalog.families.browser.llama.1 must be one model id (lists are no longer supported: keep one model per tier)',
            'catalog.families has an unknown platform "tv"',
        ]);
        bad.families = [];
        expect(validateCatalog(bad)).toEqual(['catalog.families must be an object']);
        bad.families = { node: 'x' };
        expect(validateCatalog(bad)).toEqual(['catalog.families.node must be an object of family lineups']);
    });

    it('rejects non-objects and empty catalogs', () => {
        expect(validateCatalog(null)).toEqual(['catalog must be an object']);
        expect(validateCatalog({ version: '', models: [] })).toEqual([
            'catalog.version must be a non-empty string',
            'catalog.models must be a non-empty array',
        ]);
    });

    it('reports field-level problems', () => {
        const bad = clone();
        bad.models[0].id = bad.models[1].id;
        bad.models[2] = 'nope';
        bad.models[3].name = '';
        bad.models[3].contextWindow = -1;
        bad.models[4].gguf = { repo: 'no-slash', file: '../evil.bin', revision: '', sizeBytes: 0, sha256: 'XYZ' };
        bad.models[5].mlc = { modelId: '' };
        bad.models[6].mlc = { modelId: 'x', vramRequiredMB: 0 };
        delete bad.models[7].gguf;
        delete bad.models[7].mlc;
        bad.models[8].gguf = 'str';
        bad.tiers.browser['0'] = [];
        bad.tiers.node['1'] = 'missing-model';
        delete bad.tiers.node['2'];
        const errors = validateCatalog(bad);
        expect(errors).toEqual(expect.arrayContaining([
            expect.stringContaining('is duplicated'),
            'models[2] must be an object',
            'models[3].name must be a non-empty string',
            'models[3].contextWindow must be a positive number',
            'models[4].gguf.repo must look like owner/name',
            'models[4].gguf.file must be a relative .gguf path',
            'models[4].gguf.revision must be a non-empty string',
            'models[4].gguf.sizeBytes must be a positive number',
            expect.stringContaining('sha256 must be a 64-char'),
            'models[5].mlc.modelId must be a non-empty string',
            'models[6].mlc.vramRequiredMB must be a positive number',
            'models[7] must define at least one of gguf or mlc',
            'models[8].gguf must be an object',
            'catalog.tiers.browser.0 must be one model id (lists are no longer supported: keep one model per tier)',
            'catalog.tiers.node.1: references unknown model "missing-model"',
            'catalog.tiers.node.2 is missing (every tier needs one model id)',
        ]));
    });

    it('requires tier maps for both platforms', () => {
        const bad = clone();
        delete bad.tiers.node;
        expect(validateCatalog(bad)).toEqual(['catalog.tiers.node must be an object mapping tiers 0-4 to one model id']);
        bad.tiers = { browser: ['smollm2-360m-instruct'], node: bad.tiers.browser };
        expect(validateCatalog(bad)).toEqual(['catalog.tiers.browser must be an object mapping tiers 0-4 to one model id (lists are no longer supported: keep one model per tier)']);
        bad.tiers = null;
        expect(validateCatalog(bad)).toEqual(['catalog.tiers must be an object']);
    });

    it('ships a fully pinned catalog (the release gate)', () => {
        expect(isCatalogPinned(DEFAULT_MODEL_CATALOG)).toBe(true);
        expect(validateCatalog(DEFAULT_MODEL_CATALOG, { requirePinned: true })).toEqual([]);
        for (const model of DEFAULT_MODEL_CATALOG.models) expect(model.gguf!.revision).toMatch(/^[0-9a-f]{40}$/);
    });

    it('requires commit SHAs and sha256 in strict (release) mode', () => {
        const catalog = clone();
        for (const model of catalog.models) {
            model.gguf.revision = 'main';
            delete model.gguf.sha256;
        }
        expect(isCatalogPinned(catalog)).toBe(false);
        expect(validateCatalog(catalog, { requirePinned: true })).toEqual(expect.arrayContaining([
            'models[0].gguf.revision must be a 40-char commit SHA',
            'models[0].gguf.sha256 is required for a pinned catalog',
        ]));
        for (const model of catalog.models) {
            model.gguf.revision = 'a'.repeat(40);
            model.gguf.sha256 = 'b'.repeat(64);
        }
        expect(isCatalogPinned(catalog)).toBe(true);
    });

    it('assertValidCatalog throws a readable error', () => {
        expect(() => assertValidCatalog({})).toThrow(/Invalid model catalog:\n - catalog.version/);
        expect(() => assertValidCatalog(DEFAULT_MODEL_CATALOG)).not.toThrow();
    });

    it('builds revision-pinned download URLs and supports a mirror organisation', () => {
        const gguf = { repo: 'Qwen/Qwen2.5-0.5B-Instruct-GGUF', revision: 'abc', file: 'sub dir/model q4.gguf', sizeBytes: 1 };
        expect(getGgufUrl(gguf)).toBe('https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/abc/sub%20dir/model%20q4.gguf?download=true');
        expect(getGgufUrl(gguf, { mirrorOrg: 'ultimate-ai-connector', hubBaseUrl: 'https://hf-mirror.example/' }))
            .toBe('https://hf-mirror.example/ultimate-ai-connector/Qwen2.5-0.5B-Instruct-GGUF/resolve/abc/sub%20dir/model%20q4.gguf?download=true');
    });

    it('converts catalog entries to ModelSpecs for each format', () => {
        const model = getCatalogModel(DEFAULT_MODEL_CATALOG, 'llama-3.2-3b-instruct')!;
        expect(toModelSpec(model, 'gguf').modelSizeGB).toBeCloseTo(2.02, 2);
        expect(toModelSpec(model, 'mlc').modelSizeGB).toBeCloseTo((3.21 * 4) / 8, 2);
        expect(toModelSpec({ ...model, gguf: undefined }, 'gguf').modelSizeGB).toBeCloseTo((3.21 * 4) / 8, 2);
        expect(getCatalogModel(DEFAULT_MODEL_CATALOG, 'nope')).toBeUndefined();
    });

    describe('loadRemoteCatalog', () => {
        const ok = (body: unknown) => vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });

        it('fetches and validates a remote catalog', async () => {
            const fetcher = ok(DEFAULT_MODEL_CATALOG);
            const catalog: ModelCatalog = await loadRemoteCatalog('https://huggingface.co/ultimate-ai-connector/catalog/resolve/main/models.json', fetcher);
            expect(catalog.version).toBe(DEFAULT_MODEL_CATALOG.version);
            expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('models.json'), { headers: { Accept: 'application/json' } });
        });

        it('refuses non-https URLs, HTTP errors and invalid content', async () => {
            await expect(loadRemoteCatalog('http://example.com/c.json', ok({}))).rejects.toThrow(/must use https/);
            await expect(loadRemoteCatalog('https://x/c.json', vi.fn().mockResolvedValue({ ok: false, status: 404 }))).rejects.toThrow(/404/);
            await expect(loadRemoteCatalog('https://x/c.json', ok({ version: 'x' }))).rejects.toThrow(/Invalid model catalog/);
        });
    });
});
