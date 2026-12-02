import { describe, expect, it, vi } from 'vitest';
import type { ModelSearchSpec } from '../../src/utils/ModelRegistry.js';
import { HuggingFaceModelResolver } from '../../src/utils/HuggingFaceModelResolver.js';

const qwenModel: ModelSearchSpec = {
    family: 'qwen',
    minParametersBillion: 0.3,
    maxParametersBillion: 1.5,
    quantizationBits: 4,
    maxModelSizeGB: 0.65,
    contextWindow: 4096,
};
const repository = 'bartowski/Qwen2.5-0.5B-Instruct-GGUF';
const revision = '0123456789abcdef0123456789abcdef01234567';
const ggufFile = 'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf';

function jsonResponse(data: unknown, status = 200): Response {
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function hubFetcher(options: { gated?: boolean | string; private?: boolean; file?: string } = {}) {
    return vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/models?')) {
            return jsonResponse([{
                id: repository,
                sha: revision,
                gated: options.gated,
                private: options.private,
                downloads: 1200,
                siblings: [{ rfilename: options.file ?? ggufFile }],
            }]);
        }
        return jsonResponse([{
            type: 'file',
            path: options.file ?? ggufFile,
            size: 340_000_000,
        }]);
    });
}

describe('HuggingFaceModelResolver', () => {
    it('resolves a compatible public GGUF to an exact revision-pinned URL', async () => {
        const resolver = new HuggingFaceModelResolver({ fetcher: hubFetcher(), maxRetries: 0 });

        const result = await resolver.resolveGguf(qwenModel);

        expect(result.repository).toBe(repository);
        expect(result.revision).toBe(revision);
        expect(result.file).toBe(ggufFile);
        expect(result.url).toBe(`https://huggingface.co/${repository}/resolve/${revision}/${ggufFile}?download=true`);
        expect(result.quantizationBits).toBe(4);
        expect(result.model.parametersBillion).toBe(0.5);
        expect(result.model.modelSizeGB).toBeCloseTo(0.34);
        expect(result.source).toBe('hugging-face');
    });

    it('rejects repositories outside the tier parameter range', async () => {
        const fetcher = vi.fn(async (input: RequestInfo | URL) => {
            if (String(input).includes('/api/models?')) {
                return jsonResponse([{
                    id: 'Qwen/Qwen2.5-3B-Instruct-GGUF',
                    sha: revision,
                    downloads: 1200,
                    siblings: [{ rfilename: 'Qwen2.5-3B-Instruct-Q4_K_M.gguf' }],
                }]);
            }
            return jsonResponse([{
                type: 'file',
                path: 'Qwen2.5-3B-Instruct-Q4_K_M.gguf',
                size: 340_000_000,
            }]);
        });
        const resolver = new HuggingFaceModelResolver({ fetcher, maxRetries: 0 });

        await expect(resolver.resolveGguf(qwenModel)).rejects.toThrow('No compatible public GGUF file');
    });

    it('prefers a K_M GGUF variant over a smaller Q4_0 file at the same bit width', async () => {
        const fetcher = vi.fn(async (input: RequestInfo | URL) => {
            if (String(input).includes('/api/models?')) {
                return jsonResponse([{
                    id: repository,
                    sha: revision,
                    downloads: 1200,
                    siblings: [{ rfilename: ggufFile }],
                }]);
            }
            return jsonResponse([
                { type: 'file', path: 'qwen2.5-0.5b-Q4_0.gguf', size: 320_000_000 },
                { type: 'file', path: ggufFile, size: 340_000_000 },
            ]);
        });
        const resolver = new HuggingFaceModelResolver({ fetcher, maxRetries: 0 });

        const result = await resolver.resolveGguf(qwenModel);

        expect(result.file).toBe(ggufFile);
    });

    it.each([
        ['gated', { gated: 'auto' }],
        ['private', { private: true }],
        ['wrong format', { file: 'model.safetensors' }],
    ])('rejects %s candidates', async (_label, candidateOptions) => {
        const resolver = new HuggingFaceModelResolver({ fetcher: hubFetcher(candidateOptions), maxRetries: 0 });

        await expect(resolver.resolveGguf(qwenModel)).rejects.toThrow('No compatible public GGUF file');
    });

        it('rejects models that exceed the current device memory budget', async () => {
            const resolver = new HuggingFaceModelResolver({ fetcher: hubFetcher(), maxRetries: 0 });
            const constrainedProfile = {
                memoryGB: 0.5,
                logicalCores: 2,
                capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true },
            };

            await expect(resolver.resolveGguf(qwenModel, { profile: constrainedProfile })).rejects.toThrow(
                'No compatible public GGUF file'
            );
        });

    it('uses the previously validated resolution if a later Hub request fails', async () => {
        let failSearch = false;
        const fetcher = vi.fn(async (input: RequestInfo | URL) => {
            if (failSearch) return new Response('', { status: 503 });
            return hubFetcher()(input);
        });
        const resolver = new HuggingFaceModelResolver({ fetcher, maxRetries: 0 });

        const first = await resolver.resolveGguf(qwenModel);
        failSearch = true;
        const cached = await resolver.resolveGguf(qwenModel);

        expect(first.source).toBe('hugging-face');
        expect(cached.source).toBe('cache');
        expect(cached.url).toBe(first.url);
    });

    it('retries a rate-limited Hub request once', async () => {
        const succeedingFetcher = hubFetcher();
        const fetcher = vi.fn()
            .mockResolvedValueOnce(new Response('', { status: 429 }))
            .mockImplementation(succeedingFetcher);
        const resolver = new HuggingFaceModelResolver({ fetcher, retryDelayMs: 0, maxRetries: 1 });

        await expect(resolver.resolveGguf(qwenModel)).resolves.toMatchObject({ source: 'hugging-face' });
        expect(fetcher).toHaveBeenCalledTimes(3);
    });

    it('does not retry permanent client errors', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 404 }));
        const resolver = new HuggingFaceModelResolver({ fetcher, maxRetries: 2, retryDelayMs: 0 });

        await expect(resolver.resolveGguf(qwenModel)).rejects.toThrow('(404)');
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
});