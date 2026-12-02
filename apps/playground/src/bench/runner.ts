import type { DeviceTier } from '@ultimate-ai-connector/core';
import { BenchCase, BenchMetrics, BenchResult, buildCases, evaluate, Machine, round, skipReason } from './cases';

/** Public sample inputs (11s JFK speech clip, two-cats photo). Override `inputsBaseUrl` to self-host. */
export const DEFAULT_INPUTS_BASE_URL = 'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/';
export const TEXT_PROMPT = 'Write a short paragraph about the ocean.';
export const TTS_TEXT = 'The quick brown fox jumps over the lazy dog. Benchmarks keep us honest.';
const EMBEDDING_TEXTS = Array.from({ length: 64 }, (_, i) => `Sentence number ${i} about ${['cats', 'finance', 'weather', 'sports'][i % 4]} and everyday life.`);

/** Everything the runner touches outside itself, injectable for tests. */
export interface BenchDeps {
    createLLM(options: { model: string; forceEngine: 'wasm' | 'webgpu'; logger: false }): any;
    createTask(task: string, options: { model: string; device: 'wasm' | 'webgpu' }): any;
    detect(): Promise<{ tier: DeviceTier; hasWebGPU: boolean; summary: Record<string, unknown> }>;
    fetchBytes(url: string): Promise<Uint8Array>;
    now(): number;
    memoryMB(): Promise<number | undefined>;
}

export interface BenchOptions {
    inputsBaseUrl?: string;
    cpuThrottle?: number;
    onProgress?: (text: string) => void;
}

export interface MachineInfo extends Machine {
    summary: Record<string, unknown>;
}

export async function detectMachine(deps: BenchDeps, cpuThrottle = 1): Promise<MachineInfo> {
    const { tier, hasWebGPU, summary } = await deps.detect();
    return { tier, hasWebGPU, cpuThrottle, summary };
}

export function listCases(machine: Machine) {
    return buildCases(machine).map(c => ({ ...c, skipReason: skipReason(c, machine) }));
}

async function timed(deps: BenchDeps, work: () => Promise<any>): Promise<{ value: any; ms: number }> {
    const start = deps.now();
    const value = await work();
    return { value, ms: deps.now() - start };
}

/** Load twice: the first load downloads (cold), the second reads the browser cache (warm). */
async function loadTwice(deps: BenchDeps, make: () => any, metrics: BenchMetrics) {
    const first = make();
    metrics.coldLoadMs = round((await timed(deps, () => first.initialize())).ms, 0);
    await first.dispose();
    const engine = make();
    metrics.warmLoadMs = round((await timed(deps, () => engine.initialize())).ms, 0);
    return engine;
}

async function average(deps: BenchDeps, runs: number, work: () => Promise<unknown>): Promise<number> {
    let total = 0;
    for (let i = 0; i < runs; i++) total += (await timed(deps, work)).ms;
    return total / runs;
}

export async function runCase(benchCase: BenchCase, machine: Machine, deps: BenchDeps, options: BenchOptions = {}): Promise<BenchResult> {
    const base: Omit<BenchResult, 'status' | 'failures'> = {
        caseId: benchCase.id, category: benchCase.category, modelId: benchCase.modelId, device: benchCase.device, tiers: benchCase.tiers, metrics: {},
    };
    const skip = skipReason(benchCase, machine);
    if (skip) return { ...base, status: 'skipped', failures: [], reason: skip };

    const inputs = options.inputsBaseUrl ?? DEFAULT_INPUTS_BASE_URL;
    const metrics: BenchMetrics = {};
    let engine: any;
    let correct: boolean | undefined;
    let output: string | undefined;
    const log = (text: string) => options.onProgress?.(`${benchCase.id}: ${text}`);

    try {
        log('loading');
        if (benchCase.category === 'text') {
            engine = await loadTwice(deps, () => deps.createLLM({ model: benchCase.modelId, forceEngine: benchCase.device, logger: false }), metrics);
            log('warming up');
            await engine.generate('Hi', { maxTokens: 4, temperature: 0 });
            log('measuring');
            const result = await engine.generate(TEXT_PROMPT, { maxTokens: 64, temperature: 0 });
            const last = engine.getLastMetrics();
            metrics.tokensPerSecond = round(last?.tokensPerSecond ?? NaN);
            metrics.timeToFirstTokenMs = round(last?.timeToFirstTokenMs ?? NaN, 0);
            metrics.estimatedTokensPerSecond = engine.getResolvedConfig()?.performance?.estimatedTokensPerSec;
            output = result.content;
            correct = result.content.trim().length > 0;
        } else {
            engine = await loadTwice(deps, () => deps.createTask(benchCase.category, { model: benchCase.modelId, device: benchCase.device }), metrics);
            const image = () => deps.fetchBytes(`${inputs}cats.jpg`).then(bytes => new Blob([bytes as BlobPart], { type: 'image/jpeg' }));
            log('measuring');
            switch (benchCase.category) {
                case 'speech-to-text': {
                    const audio = await deps.fetchBytes(`${inputs}jfk.wav`);
                    await engine.transcribe(new Float32Array(16000));
                    const { value, ms } = await timed(deps, () => engine.transcribe(audio));
                    metrics.realtimeFactor = round(value.durationSeconds / (ms / 1000), 2);
                    output = value.text;
                    correct = /country/i.test(value.text);
                    break;
                }
                case 'text-to-speech': {
                    await engine.speak('Hi.');
                    const { value, ms } = await timed(deps, () => engine.speak(TTS_TEXT));
                    metrics.realtimeFactor = round(value.durationSeconds / (ms / 1000), 2);
                    output = `${round(value.durationSeconds)}s of audio`;
                    correct = value.durationSeconds > 1.5;
                    break;
                }
                case 'embeddings': {
                    await engine.embed('warm up');
                    const { ms } = await timed(deps, () => engine.embed(EMBEDDING_TEXTS));
                    metrics.textsPerSecond = round(EMBEDDING_TEXTS.length / (ms / 1000));
                    const [best] = await engine.rank('a pet that purrs', ['Stocks fell sharply today.', 'My cat loves sleeping on the sofa.', 'Heavy rain is expected.']);
                    output = best.document;
                    correct = /cat/i.test(best.document);
                    break;
                }
                case 'image-to-text': {
                    const img = await image();
                    output = await engine.caption(img);
                    metrics.msPerItem = round(await average(deps, 3, () => engine.caption(img)), 0);
                    correct = /cat/i.test(output!);
                    break;
                }
                case 'image-text-to-text': {
                    const img = await image();
                    await engine.ask(img, 'Hi', { maxNewTokens: 4 });
                    const { value, ms } = await timed(deps, () => engine.ask(img, 'What animals are in this picture?', { maxNewTokens: 32 }));
                    metrics.msPerItem = round(ms, 0);
                    output = value;
                    correct = /cat/i.test(value);
                    break;
                }
                case 'image-classification': {
                    const img = await image();
                    const labels = await engine.classify(img, { topK: 3 });
                    metrics.msPerItem = round(await average(deps, 5, () => engine.classify(img, { topK: 3 })), 0);
                    output = labels.map((l: any) => l.label).join(', ');
                    correct = /cat/i.test(output!);
                    break;
                }
                case 'object-detection': {
                    const img = await image();
                    const found = await engine.detect(img);
                    metrics.msPerItem = round(await average(deps, 3, () => engine.detect(img)), 0);
                    output = found.map((d: any) => d.label).join(', ');
                    correct = found.some((d: any) => d.label === 'cat');
                    break;
                }
                case 'image-upscale': {
                    const img = await image();
                    const { value, ms } = await timed(deps, () => engine.upscale(img));
                    metrics.msPerItem = round(ms, 0);
                    output = `${value.width}x${value.height} (x${value.scale})`;
                    correct = value.width > 0 && value.scale >= 2;
                    break;
                }
                case 'video-to-text': {
                    const img = await image();
                    await engine.describe([img], { frames: 1, summary: false });
                    const frames = [0, 1, 2, 3].map(timestamp => ({ image: img, timestamp }));
                    const { value, ms } = await timed(deps, () => engine.describe(frames, { frames: 4, summary: false }));
                    metrics.msPerItem = round(ms / frames.length, 0);
                    output = value.text;
                    correct = /cat/i.test(value.text);
                    break;
                }
                case 'text-to-image': {
                    const { value, ms } = await timed(deps, () => engine.generate('A red apple on a wooden table'));
                    metrics.msPerItem = round(ms, 0);
                    output = `${value.width}x${value.height}`;
                    correct = value.width > 0 && value.height > 0;
                    break;
                }
            }
        }
        metrics.peakMemoryMB = await deps.memoryMB();
        const verdict = evaluate(benchCase, metrics, correct, machine);
        return { ...base, metrics, correct, output: output?.slice(0, 200), ...verdict };
    } catch (error) {
        return { ...base, metrics, status: 'error', failures: [], reason: error instanceof Error ? error.message : String(error) };
    } finally {
        await engine?.dispose?.().catch?.(() => undefined);
    }
}

export async function runAll(machine: Machine, deps: BenchDeps, options: BenchOptions & { only?: string[] } = {}): Promise<BenchResult[]> {
    const results: BenchResult[] = [];
    for (const benchCase of buildCases(machine)) {
        if (options.only && !options.only.includes(benchCase.id)) continue;
        results.push(await runCase(benchCase, machine, deps, options));
    }
    return results;
}
