import fs from 'fs';
import path from 'path';
import os from 'os';
import { createHash } from 'crypto';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import type { ReadableStream as WebReadableStream } from 'stream/web';
import { InitializeProgress } from '@ultimate-ai-connector/core';

export interface ModelDownloadOptions {
    onProgress?: (info: InitializeProgress) => void;
    /** Expected hex sha256. The download is rejected (and deleted) if it does not match. */
    sha256?: string;
    /** Expected size in bytes, used to detect truncated downloads. */
    sizeBytes?: number;
    /** Cache directory. Default: $ULTIMATE_AI_CONNECTOR_CACHE_DIR or ~/.cache/ultimate-ai-connector/models */
    cacheDir?: string;
    /** Allow plain http:// URLs (off by default; only for local mirrors and tests). */
    allowInsecureHttp?: boolean;
    /** fetch implementation (injectable for tests). */
    fetcher?: typeof fetch;
    signal?: AbortSignal;
}

export function defaultModelCacheDir(): string {
    return process.env.ULTIMATE_AI_CONNECTOR_CACHE_DIR || path.join(os.homedir(), '.cache', 'ultimate-ai-connector', 'models');
}

/** Concurrent callers asking for the same file share one download. */
const inflight = new Map<string, Promise<string>>();

export class ModelDownloader {
    /** Cache file path for a model URL (stable per repository + revision + file). */
    static getCachePath(modelUrl: string, cacheDir: string = defaultModelCacheDir()): string {
        const parsedUrl = new URL(modelUrl);
        const fileName = path.basename(decodeURIComponent(parsedUrl.pathname)) || 'model.bin';
        const extension = path.extname(fileName);
        const name = path.basename(fileName, extension).replace(/[^A-Za-z0-9._-]/g, '_');
        const sourceHash = createHash('sha256')
            .update(`${parsedUrl.origin}${parsedUrl.pathname}`)
            .digest('hex')
            .slice(0, 12);
        return path.join(cacheDir, `${name}-${sourceHash}${extension}`);
    }

    /**
     * Ensure the model is on local disk and return its path. Local paths are returned unchanged.
     * Downloads go to `<file>.part`, are size- and (when known) sha256-verified, then atomically renamed,
     * so an interrupted download can never be mistaken for a complete model.
     */
    static async ensureLocalModel(
        modelUrl: string,
        optionsOrProgress?: ModelDownloadOptions | ((info: InitializeProgress) => void),
    ): Promise<string> {
        const options: ModelDownloadOptions = typeof optionsOrProgress === 'function'
            ? { onProgress: optionsOrProgress }
            : optionsOrProgress ?? {};

        if (!/^https?:\/\//i.test(modelUrl)) {
            if (!fs.existsSync(modelUrl)) throw new Error(`Model file not found: ${modelUrl}`);
            return modelUrl;
        }
        if (/^http:\/\//i.test(modelUrl) && !options.allowInsecureHttp) {
            throw new Error(`Refusing to download a model over plain http: ${modelUrl}. Use https or set allowInsecureHttp.`);
        }

        const localPath = ModelDownloader.getCachePath(modelUrl, options.cacheDir);
        const pending = inflight.get(localPath);
        if (pending) return pending;
        const job = ModelDownloader.fetchToCache(modelUrl, localPath, options).finally(() => inflight.delete(localPath));
        inflight.set(localPath, job);
        return job;
    }

    private static async fetchToCache(modelUrl: string, localPath: string, options: ModelDownloadOptions): Promise<string> {
        const { onProgress } = options;
        const expectedSha = options.sha256?.toLowerCase();

        if (fs.existsSync(localPath) && ModelDownloader.isCachedCopyValid(localPath, options)) {
            onProgress?.({ progress: 1, text: `Found cached model at ${localPath}` });
            return localPath;
        }

        await fs.promises.mkdir(path.dirname(localPath), { recursive: true });
        const partPath = `${localPath}.part`;
        onProgress?.({ progress: 0, text: `Downloading model to ${localPath}...` });

        const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
        const response = await fetcher(modelUrl, { redirect: 'follow', signal: options.signal });
        if (!response.ok || !response.body) {
            throw new Error(`Failed to download model, status code: ${response.status}`);
        }

        const headerLength = Number(response.headers.get('content-length') ?? 0);
        const totalBytes = options.sizeBytes ?? (headerLength > 0 ? headerLength : 0);
        const hash = createHash('sha256');
        let downloadedBytes = 0;
        let lastReported = 0;

        const source = Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>);
        const meter = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
                hash.update(chunk);
                downloadedBytes += chunk.length;
                if (totalBytes > 0 && onProgress) {
                    const progress = Math.min(downloadedBytes / totalBytes, 1);
                    if (progress - lastReported >= 0.01) {
                        lastReported = progress;
                        onProgress({ progress, text: `Downloading... ${(progress * 100).toFixed(1)}%` });
                    }
                }
                callback(null, chunk);
            },
        });

        try {
            await pipeline(source, meter, fs.createWriteStream(partPath));
            if (totalBytes > 0 && downloadedBytes !== totalBytes) {
                throw new Error(`Model download incomplete: got ${downloadedBytes} of ${totalBytes} bytes`);
            }
            const actualSha = hash.digest('hex');
            if (expectedSha && actualSha !== expectedSha) {
                throw new Error(`Model checksum mismatch: expected sha256 ${expectedSha}, got ${actualSha}`);
            }
            await fs.promises.writeFile(`${localPath}.sha256`, actualSha);
            await fs.promises.rename(partPath, localPath);
        } catch (error) {
            await fs.promises.rm(partPath, { force: true });
            throw error;
        }

        onProgress?.({ progress: 1, text: `Download complete: ${localPath}` });
        return localPath;
    }

    /** A cached file is valid when its recorded hash (written after a verified download) and size match. */
    private static isCachedCopyValid(localPath: string, options: ModelDownloadOptions): boolean {
        if (options.sizeBytes !== undefined && fs.statSync(localPath).size !== options.sizeBytes) return false;
        if (!options.sha256) return true;
        try {
            return fs.readFileSync(`${localPath}.sha256`, 'utf8').trim() === options.sha256.toLowerCase();
        } catch {
            return false;
        }
    }
}
