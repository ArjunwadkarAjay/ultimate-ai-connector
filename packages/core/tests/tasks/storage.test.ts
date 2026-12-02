import { describe, expect, it, vi } from 'vitest';
import { MODEL_CACHE_NAMES } from '@ultimate-ai-connector/core';
import { createTaskModelCache } from '../../src/tasks/storage.js';
import { createTaskEngine } from '../../src/tasks/index.js';
import { fakeCaches, fakeCrossOriginStorage, sha256 } from '../../../../tests/fixtures/fakeBrowserStorage.js';
import { detector, fakeTransformers } from './fakeTransformers.js';

const LFS_URL = 'https://huggingface.co/Xenova/whisper-base/resolve/main/onnx/encoder_model_quantized.onnx';
const CONFIG_URL = 'https://huggingface.co/Xenova/whisper-base/resolve/main/config.json';

async function scopeWith(body: string) {
    const sha = await sha256(body);
    const { caches, stores } = fakeCaches();
    const cos = fakeCrossOriginStorage();
    const fetcher = vi.fn(async (url: string) => new Response(url.includes('/raw/') && url.endsWith('.onnx') ? `oid sha256:${sha}\n` : '{"not":"lfs"}'));
    return { sha, stores, cos, fetcher, scope: { caches, navigator: { crossOriginStorage: cos.api }, crypto: globalThis.crypto } };
}

describe('task model cache (transformers.js custom cache)', () => {
    it('site-only: keeps everything in ultimate-ai-connector\'s own Cache Storage', async () => {
        const { scope, stores, cos, fetcher } = await scopeWith('weights');
        const cache = createTaskModelCache({ mode: 'site-only' }, scope, fetcher);
        await cache.put(LFS_URL, new Response('weights'));
        expect(await (await cache.match(LFS_URL))!.text()).toBe('weights');
        expect(stores.get(MODEL_CACHE_NAMES.tasks)!.size).toBe(1);
        expect(cos.calls).toEqual([]);
        expect(fetcher).not.toHaveBeenCalled();
        expect(await cache.delete({ url: LFS_URL })).toBe(true);
        expect(await cache.match(LFS_URL)).toBeUndefined();
    });

    it('shared: stores LFS weights in Cross-Origin Storage with the allowed origins, small files locally', async () => {
        const { scope, stores, cos, fetcher, sha } = await scopeWith('weights');
        const cache = createTaskModelCache({ mode: 'shared', origins: ['https://app.example'] }, scope, fetcher);
        await cache.put(LFS_URL, new Response('weights'));
        expect(cos.files.get(sha)!.origins).toEqual(['https://app.example']);
        expect(stores.get(MODEL_CACHE_NAMES.tasks)?.size ?? 0).toBe(0);
        expect(await (await cache.match({ url: LFS_URL }))!.text()).toBe('weights');

        await cache.put(CONFIG_URL, new Response('{}'));
        expect(stores.get(MODEL_CACHE_NAMES.tasks)!.has(CONFIG_URL)).toBe(true);
        expect(await (await cache.match(CONFIG_URL))!.text()).toBe('{}');
    });

    it('shared: keeps a local copy when the hash does not match or the browser refuses the write', async () => {
        const { scope, stores, cos, fetcher } = await scopeWith('expected');
        const cache = createTaskModelCache({ mode: 'shared', origins: '*' }, scope, fetcher);
        await cache.put(LFS_URL, new Response('tampered'));
        expect(cos.files.size).toBe(0);
        expect(await (await stores.get(MODEL_CACHE_NAMES.tasks)!.get(LFS_URL)!.clone()).text()).toBe('tampered');
    });
});

describe('task engines: storage settings', () => {
    it('browser default: private cache name, never transformers.js\' own sharing, persistence requested', async () => {
        const fake = fakeTransformers();
        const persist = vi.fn(async () => true);
        vi.stubGlobal('navigator', { storage: { persist, persisted: async () => false }, userAgent: 'Chrome' });
        try {
            const engine = createTaskEngine('embeddings', { transformers: fake.module, capabilitiesDetector: detector() as any });
            await engine.initialize();
            expect(fake.pipelines[0].env).toMatchObject({ cacheKey: 'ultimate-ai-connector/tasks', experimental_useCrossOriginStorage: false, useCustomCache: false });
            expect(fake.module.env.cacheKey).toBeUndefined();
            expect(engine.getResolvedConfig()!.storage).toEqual({ sharing: 'site-only', persisted: true });
            expect(persist).toHaveBeenCalled();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('shared and allowlist modes install the sharing cache only during the load', async () => {
        const fake = fakeTransformers();
        vi.stubGlobal('caches', fakeCaches().caches);
        vi.stubGlobal('location', { origin: 'https://app.example' });
        try {
            const shared = createTaskEngine('embeddings', { transformers: fake.module, capabilitiesDetector: detector() as any, storage: { sharing: { origins: ['https://b.example'] }, persist: false } });
            await shared.initialize();
            expect(fake.pipelines[0].env.useCustomCache).toBe(true);
            expect(typeof (fake.pipelines[0].env.customCache as any).match).toBe('function');
            expect(fake.module.env.useCustomCache).toBeUndefined();
            expect(shared.getResolvedConfig()!.storage).toMatchObject({ sharing: 'allowlist' });

            const open = createTaskEngine('embeddings', { transformers: fake.module, capabilitiesDetector: detector() as any, storage: { sharing: 'shared', persist: false } });
            await open.initialize();
            expect(open.getResolvedConfig()!.storage).toMatchObject({ sharing: 'shared' });
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('cache: false disables caching (browser and Node)', async () => {
        const fake = fakeTransformers();
        const browser = createTaskEngine('embeddings', { transformers: fake.module, capabilitiesDetector: detector() as any, storage: { cache: false } });
        await browser.initialize();
        expect(fake.pipelines[0].env).toMatchObject({ useBrowserCache: false, useCustomCache: false });
        const node = createTaskEngine('embeddings', { transformers: fake.module, capabilitiesDetector: detector() as any, platform: 'node', storage: { cache: false }, cacheDir: '/tmp/x' });
        await node.initialize();
        expect(fake.pipelines[1].env).toMatchObject({ useFSCache: false, cacheDir: '/tmp/x' });
    });

    it('Node defaults to ~/.cache/ultimate-ai-connector/tasks (or ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR), not node_modules', async () => {
        const fake = fakeTransformers();
        const engine = createTaskEngine('embeddings', { transformers: fake.module, capabilitiesDetector: detector() as any, platform: 'node' });
        await engine.initialize();
        expect(String(fake.pipelines[0].env.cacheDir)).toMatch(/\.cache[\\/]ultimate-ai-connector[\\/]tasks$/);
        process.env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR = '/srv/models';
        try {
            const custom = createTaskEngine('embeddings', { transformers: fake.module, capabilitiesDetector: detector() as any, platform: 'node' });
            await custom.initialize();
            expect(fake.pipelines[1].env.cacheDir).toBe('/srv/models');
            expect(custom.getResolvedConfig()!.storage).toEqual({ sharing: 'site-only', cacheDir: '/srv/models' });
        } finally {
            delete process.env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR;
        }
    });
});
