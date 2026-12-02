import { describe, expect, it, vi } from 'vitest';
import { HuggingFaceModelResolver } from '../../src/utils/HuggingFaceModelResolver.js';
import type { DeviceProfile } from '../../src/utils/AbstractCapabilitiesDetector.js';

const SHA = 'a'.repeat(40);
const file = (path: string, gb: number) => ({ type: 'file', path, lfs: { size: Math.round(gb * 1e9) } });

function hub(tree: unknown[], info: object = {}) {
    return vi.fn(async (url: string) => {
        if (url.includes('/revision/')) return new Response(JSON.stringify({ id: 'o/Model-3B-GGUF', sha: SHA, downloads: 5, ...info }));
        if (url.includes('/tree/')) return new Response(JSON.stringify(tree));
        return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
}

const tree = [
    { type: 'directory', path: 'sub' },
    file('README.md', 0.000001),
    file('Model-3B-Q2_K.gguf', 1.3),
    file('Model-3B-Q4_0.gguf', 1.9),
    file('Model-3B-Q4_K_M.gguf', 2.0),
    file('Model-3B-Q8_0.gguf', 3.4),
    file('Model-3B-F16.gguf', 6.4),
    file('mmproj-Model-3B-f16.gguf', 0.6),
    file('big/Model-3B-Q6_K-00002-of-00002.gguf', 1.5),
];
const profile = (memoryGB: number): DeviceProfile => ({ memoryGB, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } });

describe('HuggingFaceModelResolver.resolveRepository', () => {
    it('picks Q4_K_M by default and pins the URL to the commit', async () => {
        const fetcher = hub(tree);
        const r = await new HuggingFaceModelResolver({ fetcher }).resolveRepository('o/Model-3B-GGUF');
        expect(r).toMatchObject({ file: 'Model-3B-Q4_K_M.gguf', revision: SHA, quantizationBits: 4, sizeBytes: 2e9, source: 'hugging-face' });
        expect(r.url).toBe(`https://huggingface.co/o/Model-3B-GGUF/resolve/${SHA}/Model-3B-Q4_K_M.gguf?download=true`);
        expect(r.model).toMatchObject({ parametersBillion: 3, family: 'model', name: 'o/Model-3B-GGUF' });
        expect(String((fetcher as any).mock.calls[0][0])).toContain('/api/models/o/Model-3B-GGUF/revision/main');
    });

    it('falls back to a smaller quant that fits the device', async () => {
        const r = await new HuggingFaceModelResolver({ fetcher: hub(tree) }).resolveRepository('o/Model-3B-GGUF', { profile: profile(1.9), platform: 'node' });
        expect(r.file).toBe('Model-3B-Q2_K.gguf');
        expect(r.performanceEstimate!.canRun).toBe(true);
    });

    it('uses the smallest file when nothing fits, and assesses browser profiles too', async () => {
        const r = await new HuggingFaceModelResolver({ fetcher: hub(tree) }).resolveRepository('o/Model-3B-GGUF', { profile: profile(0.5) });
        expect(r.file).toBe('Model-3B-Q2_K.gguf');
        expect(r.performanceEstimate!.canRun).toBe(false);
    });

    it('uses an explicit file and revision, and a mirror base URL', async () => {
        const fetcher = hub(tree);
        const r = await new HuggingFaceModelResolver({ fetcher }).resolveRepository('o/Model-3B-GGUF', {
            file: 'Model-3B-Q8_0.gguf', revision: 'v2', hubBaseUrl: 'https://mirror.example/', family: 'Custom', contextWindow: 2048,
        });
        expect(r).toMatchObject({ file: 'Model-3B-Q8_0.gguf', quantizationBits: 8, model: { family: 'custom', contextWindow: 2048 } });
        expect(r.url.startsWith('https://mirror.example/o/Model-3B-GGUF/resolve/')).toBe(true);
        expect(String((fetcher as any).mock.calls[0][0])).toBe('https://mirror.example/api/models/o/Model-3B-GGUF/revision/v2');
    });

    it('takes the first shard of split models and estimates params from size when unnamed', async () => {
        const r = await new HuggingFaceModelResolver({ fetcher: hub([file('weights-00001-of-00003.gguf', 4), file('weights-00002-of-00003.gguf', 4)], { id: 'o/x' }) })
            .resolveRepository('o/x');
        expect(r.file).toBe('weights-00001-of-00003.gguf');
        expect(r.quantizationBits).toBe(16);
        expect(r.model.parametersBillion).toBe(2);
    });

    it('fails clearly for gated repos, missing files and repos without GGUF', async () => {
        await expect(new HuggingFaceModelResolver({ fetcher: hub(tree, { gated: 'auto' }) }).resolveRepository('o/m')).rejects.toThrow(/private or gated/);
        await expect(new HuggingFaceModelResolver({ fetcher: hub(tree) }).resolveRepository('o/m', { file: 'nope.gguf' })).rejects.toThrow(/not found/);
        await expect(new HuggingFaceModelResolver({ fetcher: hub([file('model.safetensors', 1)]) }).resolveRepository('o/m')).rejects.toThrow(/No GGUF files/);
    });

    it('works when the Hub omits the commit sha', async () => {
        const fetcher = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/revision/') ? {} : tree))) as unknown as typeof fetch;
        const r = await new HuggingFaceModelResolver({ fetcher }).resolveRepository('o/Model-3B-GGUF', { revision: 'dev' });
        expect(r.revision).toBe('dev');
    });
});
