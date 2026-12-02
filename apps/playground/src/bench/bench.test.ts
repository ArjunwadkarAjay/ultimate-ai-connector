import { describe, expect, it, vi } from 'vitest';
import { BENCH_CATEGORIES, budgetFor, buildCases, evaluate, skipReason, BenchCase } from './cases';
import { BenchDeps, detectMachine, listCases, runAll, runCase } from './runner';

describe('benchmark cases', () => {
    it('covers every tier × category that has a model', () => {
        const cases = buildCases({ hasWebGPU: true });
        for (const tier of [0, 1, 2, 3, 4] as const) {
            for (const category of BENCH_CATEGORIES) {
                const covered = cases.some(c => c.category === category && c.tiers.includes(tier));
                // On-device image generation only exists for tiers 3–4.
                expect(covered, `${category} tier ${tier}`).toBe(category !== 'text-to-image' || tier >= 3);
            }
        }
    });

    it('measures each tier on the compute it represents, once per distinct model/device', () => {
        const cpu = buildCases({ hasWebGPU: false });
        const text = cpu.filter(c => c.category === 'text').map(c => [c.id, c.tiers]);
        expect(text).toEqual([
            ['text:smollm2-360m-instruct:wasm', [0]],
            ['text:qwen2.5-0.5b-instruct:wasm', [1]],
            ['text:qwen2.5-1.5b-instruct:wasm', [2]],
            ['text:llama-3.2-3b-instruct:webgpu', [3]],
            ['text:phi-3.5-mini-instruct:webgpu', [4]],
        ]);
        expect(cpu.find(c => c.id === 'text-to-speech:speecht5-tts:wasm')!.tiers).toEqual([0, 1, 2, 3, 4]);
        expect(cpu.find(c => c.id === 'speech-to-text:whisper-small:webgpu')!.tiers).toEqual([3, 4]);
        expect(new Set(cpu.map(c => c.id)).size).toBe(cpu.length);

        const gpu = buildCases({ hasWebGPU: true });
        expect(new Set(gpu.filter(c => c.category === 'text' && c.device === 'webgpu').map(c => c.modelId))).toEqual(new Set([
            'smollm2-360m-instruct', 'qwen2.5-0.5b-instruct', 'qwen2.5-1.5b-instruct', 'llama-3.2-3b-instruct', 'phi-3.5-mini-instruct',
        ]));
    });

    it('skips cases the machine cannot run, with the reason', () => {
        const gpuCase: BenchCase = { id: 'x', category: 'text', modelId: 'm', device: 'webgpu', tiers: [3] };
        expect(skipReason(gpuCase, { tier: 4, hasWebGPU: false })).toMatch(/needs hardware WebGPU/);
        expect(skipReason(gpuCase, { tier: 2, hasWebGPU: true })).toMatch(/tier 3\+, this machine is tier 2/);
        expect(skipReason(gpuCase, { tier: 3, hasWebGPU: true })).toBeUndefined();
        expect(listCases({ tier: 2, hasWebGPU: false }).filter(c => !c.skipReason).every(c => c.device === 'wasm' && Math.min(...c.tiers) <= 2)).toBe(true);
    });

    it('uses the strictest budget for shared text cases and device budgets for tasks', () => {
        expect(budgetFor({ id: 'a', category: 'text', modelId: 'm', device: 'wasm', tiers: [2, 3] })).toEqual({ tokensPerSecond: { min: 6 }, timeToFirstTokenMs: { max: 5000 } });
        expect(budgetFor({ id: 'b', category: 'embeddings', modelId: 'm', device: 'webgpu', tiers: [3] })).toEqual({ textsPerSecond: { min: 20 } });
        expect(budgetFor({ id: 'c', category: 'embeddings', modelId: 'm', device: 'wasm', tiers: [0] })).toEqual({ textsPerSecond: { min: 10 } });
    });

    it('evaluates metrics, correctness, and never fails throttled runs', () => {
        const c: BenchCase = { id: 'c', category: 'speech-to-text', modelId: 'm', device: 'wasm', tiers: [0] };
        const machine = { tier: 2 as const, hasWebGPU: false };
        expect(evaluate(c, { realtimeFactor: 2 }, true, machine)).toEqual({ status: 'passed', failures: [] });
        expect(evaluate(c, { realtimeFactor: 0.2 }, true, machine)).toEqual({ status: 'failed', failures: ['realtimeFactor 0.2 < 0.5'] });
        expect(evaluate(c, {}, false, machine).failures).toEqual(['realtimeFactor was not measured', 'output was not correct']);
        expect(evaluate(c, { realtimeFactor: 0.2 }, true, { ...machine, cpuThrottle: 4 })).toEqual({ status: 'passed', failures: ['realtimeFactor 0.2 < 0.5'] });
        const vision: BenchCase = { ...c, category: 'image-to-text' };
        expect(evaluate(vision, { msPerItem: 9000 }, true, machine).failures).toEqual(['msPerItem 9000 > 8000']);
    });
});

/** Fake engines + a clock that advances a fixed amount per measured call. */
function fakeDeps(step = 500): BenchDeps & { clock: { t: number } } {
    const clock = { t: 0 };
    const tick = <T>(value: T, ms = step) => { clock.t += ms; return Promise.resolve(value); };
    const task = (category: string) => ({
        initialize: vi.fn(() => tick(undefined, 1000)),
        dispose: vi.fn(async () => undefined),
        transcribe: vi.fn(() => tick({ text: 'ask not what your country can do for you', durationSeconds: 11 })),
        speak: vi.fn(() => tick({ durationSeconds: 4 })),
        embed: vi.fn(() => tick([[1, 0]])),
        rank: vi.fn(async () => [{ document: 'My cat loves sleeping on the sofa.' }]),
        caption: vi.fn(() => tick('two cats on a couch')),
        ask: vi.fn(() => tick('Two cats.')),
        classify: vi.fn(() => tick([{ label: 'tabby cat' }])),
        detect: vi.fn(() => tick([{ label: 'cat' }, { label: 'remote' }])),
        describe: vi.fn(() => tick({ text: 'cats resting' })),
        upscale: vi.fn(() => tick({ width: 1280, height: 960, scale: 2 })),
        generate: vi.fn(() => tick({ width: 384, height: 384 })),
        category,
    });
    return {
        clock,
        createLLM: vi.fn(() => ({
            initialize: vi.fn(() => tick(undefined, 2000)),
            dispose: vi.fn(async () => undefined),
            generate: vi.fn(() => tick({ content: 'The ocean is vast.' })),
            getLastMetrics: () => ({ tokensPerSecond: 12.34, timeToFirstTokenMs: 321 }),
            getResolvedConfig: () => ({ performance: { estimatedTokensPerSec: 20 } }),
        })),
        createTask: vi.fn((category: string) => task(category)),
        detect: vi.fn(async () => ({ tier: 2 as const, hasWebGPU: false, summary: { browser: 'chrome' } })),
        fetchBytes: vi.fn(async () => new Uint8Array([1, 2, 3])),
        now: () => clock.t,
        memoryMB: vi.fn(async () => 321),
    };
}

describe('benchmark runner', () => {
    const machine = { tier: 4 as const, hasWebGPU: true };
    const run = (id: string, deps = fakeDeps()) => {
        const benchCase = buildCases(machine).find(c => c.id === id)!;
        expect(benchCase, id).toBeDefined();
        return runCase(benchCase, machine, deps, { inputsBaseUrl: 'https://inputs/' });
    };

    it('measures text generation, cold vs cached load, and compares with the estimate', async () => {
        const deps = fakeDeps();
        const result = await run('text:qwen2.5-1.5b-instruct:wasm', deps);
        expect(result).toMatchObject({
            status: 'passed', correct: true, output: 'The ocean is vast.',
            metrics: { coldLoadMs: 2000, warmLoadMs: 2000, tokensPerSecond: 12.3, timeToFirstTokenMs: 321, estimatedTokensPerSecond: 20, peakMemoryMB: 321 },
        });
        expect(deps.createLLM).toHaveBeenCalledWith({ model: 'qwen2.5-1.5b-instruct', forceEngine: 'wasm', logger: false });
        expect(deps.createLLM).toHaveBeenCalledTimes(2);
    });

    it.each([
        ['speech-to-text:whisper-tiny:wasm', { realtimeFactor: 22 }, 'country'],
        ['text-to-speech:speecht5-tts:wasm', { realtimeFactor: 8 }, '4s of audio'],
        ['embeddings:all-minilm-l6-v2:wasm', { textsPerSecond: 128 }, 'My cat loves sleeping on the sofa.'],
        ['image-to-text:vit-gpt2-captioning:wasm', { msPerItem: 500 }, 'two cats on a couch'],
        ['image-text-to-text:smolvlm-500m:webgpu', { msPerItem: 500 }, 'Two cats.'],
        ['image-classification:vit-base-patch16-224:wasm', { msPerItem: 500 }, 'tabby cat'],
        ['object-detection:detr-resnet-50:wasm', { msPerItem: 500 }, 'cat, remote'],
        ['video-to-text:smolvlm-500m:webgpu', { msPerItem: 125 }, 'cats resting'],
        ['image-upscale:swin2sr-realworld-x4:webgpu', { msPerItem: 500 }, '1280x960 (x2)'],
        ['image-upscale:swin2sr-lightweight-x2:wasm', { msPerItem: 500 }, '1280x960'],
        ['text-to-image:janus-pro-1b:webgpu', { msPerItem: 500 }, '384x384'],
    ])('%s', async (id, metrics, output) => {
        const deps = fakeDeps();
        const result = await run(id, deps);
        expect(result.status).toBe('passed');
        expect(result.correct).toBe(true);
        expect(result.metrics).toMatchObject({ coldLoadMs: 1000, warmLoadMs: 1000, ...metrics });
        expect(result.output).toContain(output);
        const [category, model, device] = id.split(':');
        expect(deps.createTask).toHaveBeenCalledWith(category, { model, device });
    });

    it('fetches inputs from the configured base URL', async () => {
        const deps = fakeDeps();
        await run('speech-to-text:whisper-tiny:wasm', deps);
        expect(deps.fetchBytes).toHaveBeenCalledWith('https://inputs/jfk.wav');
    });

    it('flags slow or wrong results', async () => {
        const slow = await run('image-to-text:vit-gpt2-captioning:wasm', fakeDeps(9000));
        expect(slow.status).toBe('failed');
        expect(slow.failures).toEqual(['msPerItem 9000 > 8000']);
        const deps = fakeDeps();
        deps.createTask = vi.fn(() => ({ initialize: async () => undefined, dispose: async () => undefined, classify: async () => [{ label: 'banana' }] }));
        const wrong = await run('image-classification:vit-base-patch16-224:wasm', deps);
        expect(wrong.failures).toContain('output was not correct');
    });

    it('reports errors and skips without throwing', async () => {
        const deps = fakeDeps();
        deps.createTask = vi.fn(() => ({ initialize: async () => { throw new Error('download blocked'); }, dispose: async () => undefined }));
        expect(await run('embeddings:all-minilm-l6-v2:wasm', deps)).toMatchObject({ status: 'error', reason: 'download blocked' });

        const noGpu = buildCases({ hasWebGPU: false }).find(c => c.device === 'webgpu')!;
        expect(await runCase(noGpu, { tier: 2, hasWebGPU: false }, fakeDeps())).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/WebGPU/) });
    });

    it('runs all or a subset, and reports progress', async () => {
        const deps = fakeDeps();
        const progress = vi.fn();
        const results = await runAll({ tier: 2, hasWebGPU: false }, deps, { only: ['embeddings:all-minilm-l6-v2:wasm', 'text:llama-3.2-3b-instruct:webgpu'], onProgress: progress });
        expect(results.map(r => r.status)).toEqual(['passed', 'skipped']);
        expect(progress).toHaveBeenCalledWith('embeddings:all-minilm-l6-v2:wasm: measuring');
        expect((await runAll({ tier: 2, hasWebGPU: false }, deps)).length).toBe(buildCases({ hasWebGPU: false }).length);
        expect(await detectMachine(deps, 4)).toEqual({ tier: 2, hasWebGPU: false, cpuThrottle: 4, summary: { browser: 'chrome' } });
    });
});
