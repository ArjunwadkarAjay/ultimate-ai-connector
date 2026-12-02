import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createHash } from 'crypto';
import { AddressInfo } from 'net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultModelCacheDir, ModelDownloader } from '../src/utils/ModelDownloader.js';

const payload = Buffer.alloc(256 * 1024, 7);
const payloadSha = createHash('sha256').update(payload).digest('hex');

let server: http.Server;
let base = '';
let hits: Record<string, number> = {};
let cacheDir = '';

beforeAll(async () => {
    server = http.createServer((req, res) => {
        const url = req.url ?? '/';
        hits[url] = (hits[url] ?? 0) + 1;
        if (url.startsWith('/redirect')) {
            res.writeHead(302, { Location: '/ok/model.gguf' });
            res.end();
        } else if (url.startsWith('/ok/') || url.startsWith('/slow/')) {
            res.writeHead(200, { 'Content-Length': payload.length });
            res.end(payload);
        } else if (url.startsWith('/truncated/')) {
            // Promise more bytes than we send, then close: an interrupted download.
            res.writeHead(200, { 'Content-Length': payload.length * 2 });
            res.write(payload, () => res.destroy());
        } else {
            res.writeHead(404);
            res.end();
        }
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

beforeEach(() => {
    hits = {};
    cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ultimate-ai-connector-dl-'));
});

const opts = (extra = {}) => ({ cacheDir, allowInsecureHttp: true, ...extra });

describe('ModelDownloader', () => {
    it('uses distinct cache paths for same-named files from different repos/revisions', () => {
        const file = 'ggml-model-Q4_K_M.gguf';
        const a = ModelDownloader.getCachePath(`https://huggingface.co/org/first/resolve/rev-a/${file}?download=true`, cacheDir);
        const b = ModelDownloader.getCachePath(`https://huggingface.co/org/second/resolve/rev-b/${file}?download=true`, cacheDir);
        expect(a).not.toBe(b);
        expect(path.basename(a)).toMatch(/^ggml-model-Q4_K_M-[0-9a-f]{12}\.gguf$/);
        expect(path.dirname(a)).toBe(cacheDir);
        expect(path.basename(ModelDownloader.getCachePath('https://h/', cacheDir))).toMatch(/^model-[0-9a-f]{12}\.bin$/);
    });

    it('returns existing local paths unchanged and rejects missing ones', async () => {
        const local = path.join(cacheDir, 'local.gguf');
        fs.writeFileSync(local, 'x');
        await expect(ModelDownloader.ensureLocalModel(local)).resolves.toBe(local);
        await expect(ModelDownloader.ensureLocalModel(path.join(cacheDir, 'nope.gguf'))).rejects.toThrow(/Model file not found/);
    });

    it('refuses plain http unless explicitly allowed', async () => {
        await expect(ModelDownloader.ensureLocalModel(`${base}/ok/model.gguf`, { cacheDir })).rejects.toThrow(/Refusing to download a model over plain http/);
    });

    it('downloads, verifies sha256 and size, reports progress and caches', async () => {
        const progress: number[] = [];
        const onProgress = vi.fn(({ progress: p }: { progress: number }) => progress.push(p));
        const file = await ModelDownloader.ensureLocalModel(`${base}/ok/model.gguf`, opts({ sha256: payloadSha.toUpperCase(), sizeBytes: payload.length, onProgress }));

        expect(fs.readFileSync(file).equals(payload)).toBe(true);
        expect(fs.existsSync(`${file}.part`)).toBe(false);
        expect(fs.readFileSync(`${file}.sha256`, 'utf8')).toBe(payloadSha);
        expect(progress[0]).toBe(0);
        expect(progress.at(-1)).toBe(1);
        expect(progress.some(p => p > 0 && p < 1)).toBe(true);

        // Second call is served from cache without a request.
        await ModelDownloader.ensureLocalModel(`${base}/ok/model.gguf`, opts({ sha256: payloadSha, sizeBytes: payload.length, onProgress }));
        expect(hits['/ok/model.gguf']).toBe(1);
        expect(onProgress).toHaveBeenLastCalledWith({ progress: 1, text: expect.stringContaining('Found cached model') });
    });

    it('accepts a bare progress callback (legacy signature) and follows redirects', async () => {
        process.env.ULTIMATE_AI_CONNECTOR_CACHE_DIR = cacheDir;
        try {
            expect(defaultModelCacheDir()).toBe(cacheDir);
            const onProgress = vi.fn();
            const fetcher: typeof fetch = (input, init) => fetch(String(input).replace('https://models.test', base), init);
            const file = await ModelDownloader.ensureLocalModel(`https://models.test/redirect/model.gguf`, { onProgress, fetcher });
            expect(path.dirname(file)).toBe(cacheDir);
            expect(fs.readFileSync(file).length).toBe(payload.length);
            expect(hits['/ok/model.gguf']).toBe(1);
        } finally {
            delete process.env.ULTIMATE_AI_CONNECTOR_CACHE_DIR;
        }
        expect(defaultModelCacheDir()).toContain(path.join('.cache', 'ultimate-ai-connector', 'models'));
    });

    it('deletes the partial file and fails on a checksum mismatch', async () => {
        const url = `${base}/ok/bad-sha.gguf`;
        await expect(ModelDownloader.ensureLocalModel(url, opts({ sha256: 'a'.repeat(64) }))).rejects.toThrow(/checksum mismatch/);
        const target = ModelDownloader.getCachePath(url, cacheDir);
        expect(fs.existsSync(target)).toBe(false);
        expect(fs.existsSync(`${target}.part`)).toBe(false);
    });

    it('never caches an interrupted download', async () => {
        const url = `${base}/truncated/model.gguf`;
        await expect(ModelDownloader.ensureLocalModel(url, opts())).rejects.toThrow();
        const target = ModelDownloader.getCachePath(url, cacheDir);
        expect(fs.existsSync(target)).toBe(false);
        expect(fs.existsSync(`${target}.part`)).toBe(false);
    });

    it('detects a size mismatch against the catalog size', async () => {
        await expect(ModelDownloader.ensureLocalModel(`${base}/ok/size.gguf`, opts({ sizeBytes: payload.length + 1 })))
            .rejects.toThrow(/incomplete: got 262144 of 262145 bytes/);
    });

    it('re-downloads a cached file whose size or recorded hash does not match', async () => {
        const url = `${base}/ok/stale.gguf`;
        const target = ModelDownloader.getCachePath(url, cacheDir);
        fs.writeFileSync(target, 'stale');
        await ModelDownloader.ensureLocalModel(url, opts({ sizeBytes: payload.length }));
        expect(hits['/ok/stale.gguf']).toBe(1);

        fs.writeFileSync(`${target}.sha256`, 'something-else');
        await ModelDownloader.ensureLocalModel(url, opts({ sha256: payloadSha }));
        expect(hits['/ok/stale.gguf']).toBe(2);

        fs.rmSync(`${target}.sha256`);
        await ModelDownloader.ensureLocalModel(url, opts({ sha256: payloadSha }));
        expect(hits['/ok/stale.gguf']).toBe(3);
    });

    it('shares one download between concurrent callers', async () => {
        const url = `${base}/slow/model.gguf`;
        const [a, b] = await Promise.all([
            ModelDownloader.ensureLocalModel(url, opts()),
            ModelDownloader.ensureLocalModel(url, opts()),
        ]);
        expect(a).toBe(b);
        expect(hits['/slow/model.gguf']).toBe(1);
    });

    it('reports HTTP errors', async () => {
        await expect(ModelDownloader.ensureLocalModel(`${base}/missing.gguf`, opts())).rejects.toThrow(/status code: 404/);
    });
});
