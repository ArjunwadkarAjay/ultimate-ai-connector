import { describe, expect, it, vi } from 'vitest';
import { MAX_VERIFY_BYTES, resolveSharedModel } from '../src/utils/sharedModelLoader.js';
import { fakeCaches, fakeCrossOriginStorage, sha256 } from '../../../tests/fixtures/fakeBrowserStorage.js';

const URL_ = 'https://huggingface.co/o/r/resolve/main/m.gguf';

function setup(withCos = true) {
    const cos = fakeCrossOriginStorage();
    const { caches } = fakeCaches();
    const scope = { navigator: withCos ? { crossOriginStorage: cos.api } : {}, location: { origin: 'https://app.example' }, caches, crypto: globalThis.crypto };
    return { cos, scope };
}

describe('resolveSharedModel (Cross-Origin Storage for GGUF)', () => {
    it('never touches shared storage in the default site-only mode', async () => {
        const { cos, scope } = setup();
        const fetcher = vi.fn();
        expect(await resolveSharedModel({ url: URL_, scope, fetcher })).toEqual({ outcome: 'off' });
        expect(await resolveSharedModel({ url: URL_, storage: { sharing: 'site-only' }, scope, fetcher })).toEqual({ outcome: 'off' });
        expect(cos.calls).toEqual([]);
        expect(fetcher).not.toHaveBeenCalled();
    });

    it('falls back when the browser lacks the API or the file has no known hash', async () => {
        expect(await resolveSharedModel({ url: URL_, storage: { sharing: 'shared' }, scope: setup(false).scope })).toEqual({ outcome: 'unavailable' });
        const { scope } = setup();
        const fetcher = vi.fn(async () => new Response('not a pointer'));
        expect(await resolveSharedModel({ url: 'https://cdn.example.com/m.gguf', storage: { sharing: 'shared' }, scope, fetcher })).toEqual({ outcome: 'no-hash' });
    });

    it('reuses a file another allowed site already stored (no download)', async () => {
        const { cos, scope } = setup();
        const sha = await sha256('weights');
        cos.files.set(sha, { blob: new Blob(['weights']), origins: '*' });
        const fetcher = vi.fn();
        const progress = vi.fn();
        const result = await resolveSharedModel({ url: URL_, sha256: sha.toUpperCase(), storage: { sharing: 'shared' }, scope, fetcher, onProgress: progress });
        expect(result.outcome).toBe('hit');
        expect(await result.blob!.text()).toBe('weights');
        expect(fetcher).not.toHaveBeenCalled();
        expect(progress).toHaveBeenCalledWith({ progress: 1, text: expect.stringMatching(/Cross-Origin Storage/) });
    });

    it('downloads, verifies and shares only with the allowed origins', async () => {
        const { cos, scope } = setup();
        const body = 'x'.repeat(1000);
        const sha = await sha256(body);
        const fetcher = vi.fn(async (url: string) => url.includes('/raw/')
            ? new Response(`oid sha256:${sha}\n`)
            : new Response(body, { headers: { 'content-length': '1000' } }));
        const progress = vi.fn();
        const result = await resolveSharedModel({ url: URL_, storage: { sharing: { origins: ['https://docs.example'] } }, scope, fetcher, onProgress: progress });
        expect(result.outcome).toBe('stored');
        expect(cos.files.get(sha)!.origins).toEqual(['https://app.example', 'https://docs.example']);
        expect(progress).toHaveBeenCalled();
    });

    it('rejects a download whose checksum does not match', async () => {
        const { cos, scope } = setup();
        const fetcher = vi.fn(async () => new Response('tampered'));
        await expect(resolveSharedModel({ url: URL_, sha256: 'b'.repeat(64), storage: { sharing: 'shared' }, scope, fetcher })).rejects.toThrow(/checksum mismatch/);
        expect(cos.files.size).toBe(0);
        expect(MAX_VERIFY_BYTES).toBe(512 * 1024 * 1024);
    });

    it('reports download errors and failed writes', async () => {
        const { scope } = setup();
        await expect(resolveSharedModel({ url: URL_, sha256: 'c'.repeat(64), storage: { sharing: 'shared' }, scope, fetcher: vi.fn(async () => new Response('', { status: 500 })) }))
            .rejects.toThrow(/Failed to download model \(500\)/);
        const readOnly = { ...scope, navigator: { crossOriginStorage: { requestFileHandle: async (_d: unknown, o?: { create?: boolean }) => { throw new DOMException(o?.create ? 'denied' : 'missing'); } } } };
        const body = 'ok';
        const result = await resolveSharedModel({ url: URL_, sha256: await sha256(body), storage: { sharing: 'shared' }, scope: readOnly, fetcher: vi.fn(async () => new Response(body)) });
        expect(result.outcome).toBe('unavailable');
        expect(await result.blob!.text()).toBe('ok');
    });

    it('uses the scope\'s fetch, or the global one, when no fetcher is given', async () => {
        const body = 'from-scope';
        const sha = await sha256(body);
        const { scope } = setup();
        const scoped = { ...scope, fetch: vi.fn(async () => new Response(body)) };
        expect((await resolveSharedModel({ url: URL_, sha256: sha, storage: { sharing: 'shared' }, scope: scoped })).outcome).toBe('stored');
        expect(scoped.fetch).toHaveBeenCalledWith(URL_, undefined);

        const globalFetch = vi.fn(async () => new Response(body));
        vi.stubGlobal('fetch', globalFetch);
        try {
            const fresh = setup().scope;
            expect((await resolveSharedModel({ url: URL_, sha256: sha, storage: { sharing: 'shared' }, scope: fresh })).outcome).toBe('stored');
            expect(globalFetch).toHaveBeenCalled();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('defaults to the global scope', async () => {
        expect(await resolveSharedModel({ url: URL_ })).toEqual({ outcome: 'off' });
    });
});
