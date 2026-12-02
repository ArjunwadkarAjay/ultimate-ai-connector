/**
 * Benchmark cases and budgets: which model to measure for every tier × category, and the
 * minimum performance each must reach. Pure logic (no browser APIs) so it is unit-tested.
 */
import { DEFAULT_MODEL_CATALOG, DEFAULT_TASK_CATALOG } from '@ultimate-ai-connector/core';
import type { DeviceTier, ModelCatalog, ModelTask, TaskCatalog } from '@ultimate-ai-connector/core';

export type BenchCategory = 'text' | ModelTask;
export type ComputeClass = 'cpu' | 'gpu';
export type BenchDevice = 'wasm' | 'webgpu';

export const BENCH_CATEGORIES: BenchCategory[] = [
    'text', 'speech-to-text', 'text-to-speech', 'embeddings', 'image-to-text', 'image-text-to-text',
    'image-classification', 'object-detection', 'image-upscale', 'video-to-text', 'text-to-image',
];

export interface BenchCase {
    /** Stable id: `${category}:${modelId}:${device}` */
    id: string;
    category: BenchCategory;
    modelId: string;
    device: BenchDevice;
    /** Tiers whose default for this category is this model on this device. */
    tiers: DeviceTier[];
}

export interface Machine {
    /** Tier the router assigns to this real machine. */
    tier: DeviceTier;
    /** Real (non-software) WebGPU adapter available. */
    hasWebGPU: boolean;
    /** CPU slowdown applied for phone emulation (1 = none). */
    cpuThrottle?: number;
}

/** Headline numbers per category. Higher-is-better unless the key ends in Ms/Seconds. */
export interface BenchMetrics {
    coldLoadMs?: number;
    warmLoadMs?: number;
    peakMemoryMB?: number;
    // text
    timeToFirstTokenMs?: number;
    tokensPerSecond?: number;
    estimatedTokensPerSecond?: number;
    // audio: seconds of audio handled per second of compute (>1 = faster than real time)
    realtimeFactor?: number;
    // embeddings
    textsPerSecond?: number;
    // vision / generation latency
    msPerItem?: number;
}

export interface BenchResult {
    caseId: string;
    category: BenchCategory;
    modelId: string;
    device: BenchDevice;
    tiers: DeviceTier[];
    status: 'passed' | 'failed' | 'skipped' | 'error';
    metrics: BenchMetrics;
    /** The model's output looked right (e.g. the transcript contains the expected words). */
    correct?: boolean;
    output?: string;
    failures: string[];
    reason?: string;
}

type Limit = { min?: number; max?: number };
/** Budgets: starting points, to be tightened once real runs exist (see docs/benchmarks.md). */
export const BUDGETS: Record<Exclude<BenchCategory, 'text'>, Record<ComputeClass, Partial<Record<keyof BenchMetrics, Limit>>>> = {
    'speech-to-text': { cpu: { realtimeFactor: { min: 0.5 } }, gpu: { realtimeFactor: { min: 1.5 } } },
    'text-to-speech': { cpu: { realtimeFactor: { min: 0.5 } }, gpu: { realtimeFactor: { min: 1 } } },
    embeddings: { cpu: { textsPerSecond: { min: 10 } }, gpu: { textsPerSecond: { min: 20 } } },
    'image-to-text': { cpu: { msPerItem: { max: 8000 } }, gpu: { msPerItem: { max: 4000 } } },
    'image-text-to-text': { cpu: { msPerItem: { max: 60000 } }, gpu: { msPerItem: { max: 15000 } } },
    'image-classification': { cpu: { msPerItem: { max: 3000 } }, gpu: { msPerItem: { max: 1500 } } },
    'object-detection': { cpu: { msPerItem: { max: 5000 } }, gpu: { msPerItem: { max: 3000 } } },
    // 640×480 photo, tiled: super-resolution is heavy on CPU.
    'image-upscale': { cpu: { msPerItem: { max: 60000 } }, gpu: { msPerItem: { max: 10000 } } },
    'video-to-text': { cpu: { msPerItem: { max: 10000 } }, gpu: { msPerItem: { max: 5000 } } },
    'text-to-image': { cpu: {}, gpu: { msPerItem: { max: 180000 } } },
};
/** Text generation budgets per tier (bigger tiers run bigger models, on better hardware). */
export const TEXT_BUDGETS: Record<DeviceTier, Partial<Record<keyof BenchMetrics, Limit>>> = {
    0: { tokensPerSecond: { min: 3 }, timeToFirstTokenMs: { max: 5000 } },
    1: { tokensPerSecond: { min: 3 }, timeToFirstTokenMs: { max: 5000 } },
    2: { tokensPerSecond: { min: 3 }, timeToFirstTokenMs: { max: 6000 } },
    3: { tokensPerSecond: { min: 6 }, timeToFirstTokenMs: { max: 5000 } },
    4: { tokensPerSecond: { min: 6 }, timeToFirstTokenMs: { max: 5000 } },
};

const TIERS: DeviceTier[] = [0, 1, 2, 3, 4];
/** Tiers 0–2 are CPU devices (phones, budget laptops, no-GPU desktops); 3–4 are WebGPU devices. */
export const cpuTier = (tier: DeviceTier) => tier <= 2;

/**
 * One case per distinct (category, model, device). Each tier's default model is measured on the
 * compute that tier represents; on machines with WebGPU the CPU-tier text models are also measured
 * on WebGPU, since a low-memory laptop with a GPU runs them there.
 */
export function buildCases(machine?: Pick<Machine, 'hasWebGPU'>, catalog: ModelCatalog = DEFAULT_MODEL_CATALOG, tasks: TaskCatalog = DEFAULT_TASK_CATALOG): BenchCase[] {
    const cases = new Map<string, BenchCase>();
    const add = (category: BenchCategory, modelId: string | undefined, device: BenchDevice, tier: DeviceTier) => {
        if (!modelId) return;
        const id = `${category}:${modelId}:${device}`;
        const existing = cases.get(id);
        if (existing) {
            if (!existing.tiers.includes(tier)) existing.tiers.push(tier);
        } else cases.set(id, { id, category, modelId, device, tiers: [tier] });
    };

    for (const tier of TIERS) {
        const textModel = catalog.tiers.browser[tier];
        add('text', textModel, cpuTier(tier) ? 'wasm' : 'webgpu', tier);
        if (cpuTier(tier) && machine?.hasWebGPU) add('text', textModel, 'webgpu', tier);

        for (const category of BENCH_CATEGORIES.filter((c): c is ModelTask => c !== 'text')) {
            const modelId = tasks.tiers.browser[category][tier];
            const model = tasks.models.find(m => m.id === modelId);
            if (!model) continue;
            const device: BenchDevice = model.requiresWebGPU || (!cpuTier(tier) && model.preferGpu) ? 'webgpu' : 'wasm';
            add(category, model.id, device, tier);
        }
    }
    return [...cases.values()];
}

/** Why this machine cannot run a case (undefined = runnable). */
export function skipReason(benchCase: BenchCase, machine: Machine): string | undefined {
    if (benchCase.device === 'webgpu' && !machine.hasWebGPU) return 'needs hardware WebGPU (this browser has none, or only a software adapter)';
    if (Math.min(...benchCase.tiers) > machine.tier) return `model is for tier ${Math.min(...benchCase.tiers)}+, this machine is tier ${machine.tier}`;
    return undefined;
}

export function budgetFor(benchCase: BenchCase): Partial<Record<keyof BenchMetrics, Limit>> {
    if (benchCase.category === 'text') {
        // Shared text cases take the strictest of their tiers' budgets.
        const budgets = benchCase.tiers.map(tier => TEXT_BUDGETS[tier]);
        return {
            tokensPerSecond: { min: Math.max(...budgets.map(b => b.tokensPerSecond?.min ?? 0)) },
            timeToFirstTokenMs: { max: Math.min(...budgets.map(b => b.timeToFirstTokenMs?.max ?? Infinity)) },
        };
    }
    return BUDGETS[benchCase.category][benchCase.device === 'webgpu' ? 'gpu' : 'cpu'];
}

/** Compare metrics to the budget. Throttled (phone-emulation) runs are reported, never failed. */
export function evaluate(benchCase: BenchCase, metrics: BenchMetrics, correct: boolean | undefined, machine: Machine): { status: 'passed' | 'failed'; failures: string[] } {
    const failures: string[] = [];
    for (const [key, limit] of Object.entries(budgetFor(benchCase)) as Array<[keyof BenchMetrics, Limit]>) {
        const value = metrics[key];
        if (value === undefined || !Number.isFinite(value)) {
            failures.push(`${key} was not measured`);
            continue;
        }
        if (limit.min !== undefined && value < limit.min) failures.push(`${key} ${round(value)} < ${limit.min}`);
        if (limit.max !== undefined && value > limit.max) failures.push(`${key} ${round(value)} > ${limit.max}`);
    }
    if (correct === false) failures.push('output was not correct');
    const throttled = (machine.cpuThrottle ?? 1) > 1;
    return { status: failures.length && !throttled ? 'failed' : 'passed', failures };
}

export function round(value: number, digits = 1): number {
    const f = 10 ** digits;
    return Math.round(value * f) / f;
}
