import { describe, expect, it, vi } from 'vitest';
import {
    isCrossOriginStorageAvailable, MODEL_CACHE_NAMES, ModelStorage, readSharedFile, repoOf, resolveHubSha256, resolveSharing, sha256Hex, writeSharedFile,
} from '../../src/index.js';
import { fakeCaches, fakeCrossOriginStorage, fakeOpfs, sha256 } from '../../../../tests/fixtures/fakeBrowserStorage.js';

const SHA = 'a'.repeat(64);

describe('resolveSharing (who may reuse models)', () => {
    it('keeps models private to the site by default', () => {
        expect(resolveSharing(undefined)).toEqual({ mode: 'site-only' });
        expect(resolveSharing({})).toEqual({ mode: 'site-only' });
        expect(resolveSharing({ sharing: 'site-only' })).toEqual({ mode: 'site-only' });
        expect(resolveSharing({ sharing: 'shared', cache: false })).toEqual({ mode: 'site-only' });
    });

    it('shares with every site or only the listed origins (always including your own)', () => {
        expect(resolveSharing({ sharing: 'shared' })).toEqual({ mode: 'shared', origins: '*' });
        expect(resolveSharing({ sharing: { origins: ['https://docs.example.com/path', 'https://app.example.com'] } }, 'https://app.example.com'))
            .toEqual({ mode: 'shared', origins: ['https://app.example.com', 'https://docs.example.com'] });
        expect(resolveSharing({ sharing: { origins: [] } })).toEqual({ mode: 'shared', origins: [] });
    });

    it('rejects invalid settings', () => {
        expect(() => resolveSharing({ sharing: { origins: ['example.com'] } })).toThrow(/full origins/);
        expect(() => resolveSharing({ sharing: 'everyone' as any })).toThrow(/Invalid storage.sharing/);
    });
});

describe('Cross-Origin Storage wrapper', () => {
    it('reads, writes with the given origins, and treats errors as misses', async () => {
        const cos = fakeCrossOriginStorage();
        const scope = { navigator: { crossOriginStorage: cos.api } };
        expect(isCrossOriginStorageAvailable(scope)).toBe(true);
        expect(await readSharedFile(SHA, scope)).toBeUndefined();
        expect(await writeSharedFile(SHA.toUpperCase(), new Blob(['model']), ['https://a.example'], scope)).toBe(true);
        expect(cos.files.get(SHA)!.origins).toEqual(['https://a.example']);
        expect(await (await readSharedFile(SHA, scope))!.text()).toBe('model');
        expect(cos.calls.at(-1)).toEqual({ value: SHA, options: undefined });
    });

    it('is a no-op where the browser does not support it', async () => {
        const scope = { navigator: {} };
        expect(isCrossOriginStorageAvailable(scope)).toBe(false);
        expect(isCrossOriginStorageAvailable(undefined)).toBe(false);
        expect(await readSharedFile(SHA, scope)).toBeUndefined();
        expect(await writeSharedFile(SHA, new Blob([]), '*', scope)).toBe(false);
        const throwing = { navigator: { crossOriginStorage: { requestFileHandle: async () => { throw new Error('denied'); } } } };
        expect(await writeSharedFile(SHA, new Blob([]), '*', throwing)).toBe(false);
    });

    it('hashes data', async () => {
        expect(await sha256Hex(new Blob(['abc']))).toBe(await sha256('abc'));
        expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(await sha256('abc'));
    });

    it('resolves a Hugging Face file hash from its LFS pointer and caches it', async () => {
        const { caches } = fakeCaches();
        const fetcher = vi.fn(async () => new Response(`version https://git-lfs.github.com/spec/v1\noid sha256:${SHA}\nsize 123\n`));
        const url = 'https://huggingface.co/owner/repo/resolve/abc/sub/model.gguf?download=true';
        expect(await resolveHubSha256(url, fetcher, { caches })).toBe(SHA);
        expect(fetcher).toHaveBeenCalledWith('https://huggingface.co/owner/repo/raw/abc/sub/model.gguf');
        expect(await resolveHubSha256(url, fetcher, { caches })).toBe(SHA);
        expect(fetcher).toHaveBeenCalledTimes(1);

        expect(await resolveHubSha256('https://cdn.example.com/m.gguf', fetcher, {})).toBeUndefined();
        expect(await resolveHubSha256('https://huggingface.co/o/r/resolve/main/config.json', vi.fn(async () => new Response('{"a":1}')), {})).toBeUndefined();
        expect(await resolveHubSha256('https://huggingface.co/o/r/resolve/main/x.bin', vi.fn(async () => new Response('', { status: 404 })), {})).toBeUndefined();
        expect(await resolveHubSha256('https://huggingface.co/o/r/resolve/main/x.bin', vi.fn(async () => { throw new Error('offline'); }), {})).toBeUndefined();
    });
});

function browserScope(extra: Record<string, unknown> = {}) {
    const { caches, stores } = fakeCaches();
    const opfs = fakeOpfs({
        [`${'1'.repeat(40)}_qwen2.5-1.5b-instruct-q4_k_m.gguf`]: { size: 1_120_000_000, url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf?download=true' },
        [`${'2'.repeat(40)}_custom.gguf`]: { size: 5 },
        'unrelated.txt': { size: 1 },
    });
    const navigator = {
        userAgent: 'Mozilla/5.0 Chrome/131',
        storage: {
            getDirectory: async () => opfs.root,
            estimate: async () => ({ usage: 2e9, quota: 10e9 }),
            persisted: vi.fn(async () => false),
            persist: vi.fn(async () => true),
        },
        ...extra,
    };
    return { scope: { caches, navigator }, stores, opfs, navigator };
}

async function seed(caches: any) {
    const webllm = await caches.open('webllm/model');
    await webllm.put('https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC/resolve/main/params_shard_0.bin', new Response('x'.repeat(30), { headers: { 'content-length': '300' } }));
    await webllm.put('https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC/resolve/main/params_shard_1.bin', new Response('y'.repeat(20)));
    const tasks = await caches.open(MODEL_CACHE_NAMES.tasks);
    await tasks.put('https://huggingface.co/Xenova/whisper-base/resolve/main/onnx/encoder_model_quantized.onnx', new Response('z'.repeat(40)));
    const other = await caches.open('app-shell');
    await other.put('https://app.example/index.html', new Response('keep me'));
}

describe('ModelStorage (browser)', () => {
    it('lists every stored model across WebLLM, transformers.js and wllama, mapped to catalog ids', async () => {
        const { scope } = browserScope();
        await seed(scope.caches);
        const storage = new ModelStorage({ scope });
        const models = await storage.list();
        expect(models.map(m => [m.id, m.stores, m.sizeBytes])).toEqual([
            ['qwen2.5-1.5b-instruct', ['wllama-opfs'], 1_120_000_000],
            ['llama-3.2-3b-instruct', ['webllm'], 320],
            ['whisper-base', ['tasks'], 40],
            ['opfs:2222222222222222222222222222222222222222_custom.gguf', ['wllama-opfs'], 5],
        ]);
        const report = await storage.report();
        expect(report).toMatchObject({ modelsBytes: 1_120_000_365, usageBytes: 2e9, quotaBytes: 10e9, persisted: false, crossOriginStorageAvailable: false });
    });

    it('deletes one model, or all of ultimate-ai-connector\'s, without touching the app\'s own caches', async () => {
        const { scope, stores, opfs } = browserScope();
        await seed(scope.caches);
        const storage = new ModelStorage({ scope });
        expect(await storage.delete('llama-3.2-3b-instruct')).toBe(320);
        expect(stores.get('webllm/model')!.size).toBe(0);
        expect(await storage.delete('Qwen/Qwen2.5-1.5B-Instruct-GGUF')).toBe(1_120_000_000);
        expect([...opfs.entries.keys()].some(n => n.includes('qwen'))).toBe(false);
        expect(await storage.delete('nothing')).toBe(0);
        expect(await storage.clear()).toBe(45);
        expect([...stores.keys()]).toEqual(['app-shell']);
        expect([...opfs.entries.keys()]).toEqual(['unrelated.txt']);
    });

    it('works without Cache Storage or OPFS', async () => {
        const storage = new ModelStorage({ scope: { navigator: { storage: { getDirectory: async () => ({ getDirectoryHandle: async () => { throw new Error('none'); } }) } } } });
        expect(await storage.list()).toEqual([]);
        expect(await new ModelStorage({ scope: {} }).report()).toMatchObject({ modelsBytes: 0, models: [] });
        expect(await new ModelStorage({ scope: {} }).clear()).toBe(0);
    });

    it('requests persistence according to the setting', async () => {
        const { scope, navigator } = browserScope();
        const storage = new ModelStorage({ scope });
        expect(await storage.requestPersistence(false)).toEqual({ persisted: false, requested: false, reason: 'persistence disabled' });
        expect(navigator.storage.persist).not.toHaveBeenCalled();
        expect(await storage.requestPersistence()).toEqual({ persisted: true, requested: true });
        navigator.storage.persist.mockResolvedValueOnce(false);
        expect(await storage.requestPersistence(true)).toMatchObject({ persisted: false, requested: true, reason: expect.stringMatching(/declined/) });
        navigator.storage.persisted.mockResolvedValueOnce(true);
        expect(await storage.requestPersistence(true)).toEqual({ persisted: true, requested: false });

        const firefox = browserScope({ userAgent: 'Mozilla/5.0 Firefox/133.0' });
        expect(await new ModelStorage({ scope: firefox.scope }).requestPersistence('auto')).toMatchObject({ requested: false, reason: expect.stringMatching(/Firefox/) });
        expect(await new ModelStorage({ scope: firefox.scope }).requestPersistence(true)).toMatchObject({ requested: true, persisted: true });
        expect(await new ModelStorage({ scope: {} }).requestPersistence()).toMatchObject({ requested: false, reason: 'Storage API not available' });
    });

    it('extracts repos from Hub URLs', () => {
        expect(repoOf('https://huggingface.co/a/b/resolve/main/x')).toBe('a/b');
        expect(repoOf('https://hf-mirror.example/a/b/raw/v1/x')).toBe('a/b');
        expect(repoOf('https://cdn.example.com/model.gguf')).toBeUndefined();
    });
});
