import { describe, expect, it } from 'vitest';
import { TaskRouter, TaskUnsupportedError } from '../../src/utils/TaskRouter.js';
import { DEFAULT_TASK_CATALOG, getTaskModel, MODEL_TASKS, validateTaskCatalog } from '../../src/catalog/TaskCatalog.js';
import type { DeviceProfile } from '../../src/utils/AbstractCapabilitiesDetector.js';

const cpu = (memoryGB: number, extra: Partial<DeviceProfile> = {}): DeviceProfile => ({
    memoryGB, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true }, ...extra,
});
const gpu = (hasF16 = true, extra: Partial<DeviceProfile> = {}): DeviceProfile => cpu(8, {
    capabilities: { hasWebGPU: true, hasWasmSIMD: true, hasSharedArrayBuffer: true, webgpuFeatures: hasF16 ? ['shader-f16'] : [] },
    gpu: { isFallbackAdapter: false, hasF16 },
    gpuMemoryBandwidthGBs: 500,
    ...extra,
});

describe('task catalog', () => {
    it('is valid and covers every task on both platforms', () => {
        expect(validateTaskCatalog(DEFAULT_TASK_CATALOG)).toEqual([]);
    });

    it('only puts commercially usable licences in the default tiers', () => {
        const allowed = new Set(['mit', 'apache-2.0', 'deepseek']);
        for (const platform of ['browser', 'node'] as const) {
            for (const task of MODEL_TASKS) {
                const lineups = [DEFAULT_TASK_CATALOG.tiers[platform][task], ...Object.values(DEFAULT_TASK_CATALOG.families?.[platform]?.[task] ?? {})];
                for (const lineup of lineups) {
                    for (const id of Object.values(lineup)) expect(allowed.has(getTaskModel(DEFAULT_TASK_CATALOG, id!)!.license), `${task}: ${id}`).toBe(true);
                }
            }
        }
    });

    it('reports validation problems', () => {
        expect(validateTaskCatalog(undefined)).toEqual(['tasks.models must be an array']);
        const bad: any = JSON.parse(JSON.stringify(DEFAULT_TASK_CATALOG));
        bad.models.push({ ...bad.models[0] });
        bad.models.push({ id: 'x', repo: 'nope', tasks: ['dance'], runtime: 'magic', sizeMB: 0, license: '' });
        bad.models.push({ id: 'y', repo: 'a/b', tasks: ['embeddings'], runtime: 'pipeline', sizeMB: 1, license: 'mit' });
        bad.models.push({});
        bad.tiers.browser.embeddings[0] = 'ghost';
        bad.tiers.browser.embeddings[1] = 'whisper-tiny';
        bad.families.browser.embeddings.bge[0] = 'yolos-tiny';
        delete bad.tiers.node.embeddings;
        expect(validateTaskCatalog(bad)).toEqual(expect.arrayContaining([
            expect.stringMatching(/"whisper-tiny" is duplicated/),
            expect.stringMatching(/repo must look like owner\/name/),
            expect.stringMatching(/tasks must list known tasks/),
            expect.stringMatching(/runtime is invalid/),
            expect.stringMatching(/sizeMB must be positive/),
            expect.stringMatching(/license is required/),
            expect.stringMatching(/pipelineTask is required/),
            expect.stringMatching(/id must be a non-empty string/),
            'tasks.tiers.browser.embeddings.0: references unknown model "ghost"',
            'tasks.tiers.browser.embeddings.1: "whisper-tiny" does not support embeddings',
            'tasks.families.browser.embeddings.bge.0: "yolos-tiny" does not support embeddings',
            'tasks.tiers.node.embeddings is missing',
        ]));
    });
});

describe('TaskRouter', () => {
    it('picks small CPU models on weak devices and GPU models on strong ones', () => {
        expect(TaskRouter.select('speech-to-text', cpu(2))).toMatchObject({ model: { id: 'whisper-tiny' }, device: 'wasm', dtype: 'q8', tier: 0 });
        const strong = TaskRouter.select('speech-to-text', gpu());
        expect(strong).toMatchObject({ model: { id: 'whisper-small' }, device: 'webgpu', dtype: { encoder_model: 'fp32' }, tier: 4 });
        expect(strong.reasons.length).toBeGreaterThan(0);
        expect(TaskRouter.select('embeddings', gpu())).toMatchObject({ device: 'wasm' }); // light models stay on WASM
        expect(TaskRouter.select('embeddings', cpu(16), { platform: 'node' })).toMatchObject({ device: 'cpu', model: { id: 'bge-small-en-v1.5' } });
    });

    it('uses f32 / fallback precisions on GPUs without shader-f16', () => {
        expect(TaskRouter.select('image-text-to-text', gpu(false)).dtype).toEqual({ embed_tokens: 'fp32', vision_encoder: 'q4', decoder_model_merged: 'q4' });
        expect(TaskRouter.select('text-to-image', gpu(false)).dtype).toMatchObject({ language_model: 'q4' });
        const plain = { ...getTaskModel(DEFAULT_TASK_CATALOG, 'yolos-tiny')!, dtypes: undefined };
        expect(TaskRouter.chooseDtype(plain, 'webgpu', true)).toBe('fp16');
        expect(TaskRouter.chooseDtype(plain, 'webgpu', false)).toBe('fp32');
        expect(TaskRouter.chooseDtype(plain, 'wasm', true)).toBe('q8');
        expect(TaskRouter.chooseDtype(plain, 'cpu', true)).toBe('q8');
    });

    it('steps down when memory, tab limits or storage are tight', () => {
        const tight = TaskRouter.select('speech-to-text', gpu(), { memoryShare: 0.06 });
        expect(tight.model.id).toBe('whisper-base');
        expect(tight.candidates[0]).toMatchObject({ id: 'whisper-small', accepted: false, rejectedBecause: [expect.stringMatching(/needs ~/)] });
        const storage = TaskRouter.select('object-detection', cpu(8, { storage: { quotaGB: 0.04, usageGB: 0 } }));
        expect(storage.model.id).toBe('yolos-tiny');
        expect(() => TaskRouter.select('image-to-text', cpu(8, { browserTabMemoryLimitGB: 0.1 }))).toThrow(/tab memory limit/);
    });

    it('explains unsupported and unknown tasks', () => {
        expect(() => TaskRouter.select('text-to-video', cpu(8))).toThrow(TaskUnsupportedError);
        expect(() => TaskRouter.select('text-to-music', cpu(8))).toThrow(/music/);
        expect(() => TaskRouter.select('juggling' as any, cpu(8))).toThrow(/unknown task/);
        expect(() => TaskRouter.select('text-to-image', cpu(8))).toThrow(/needs WebGPU and at least a tier-3 device/);
        expect(() => TaskRouter.select('text-to-image', gpu(), { platform: 'node' })).toThrow(/Node.js does not have/);
        const custom: any = JSON.parse(JSON.stringify(DEFAULT_TASK_CATALOG));
        custom.tiers.browser.embeddings = { 0: [], 1: [], 2: [], 3: [], 4: [] };
        expect(() => TaskRouter.select('embeddings', cpu(8), { catalog: custom })).toThrow(/no embeddings model is configured for tier 2/);
        expect(() => TaskRouter.select('text-to-image', gpu(), { device: 'wasm' })).toThrow(/needs WebGPU/);
        expect(() => TaskRouter.select('embeddings', cpu(8), { device: 'webgpu' })).toThrow(/WebGPU was requested/);
    });

    it('accepts user models from the catalog or any Hugging Face repo', () => {
        expect(TaskRouter.select('speech-to-text', cpu(2), { model: 'whisper-small' })).toMatchObject({ userSelected: true, model: { id: 'whisper-small' } });
        expect(() => TaskRouter.select('speech-to-text', cpu(8), { model: 'bge-small-en-v1.5' })).toThrow(/does not support speech-to-text/);
        const repo = TaskRouter.select('image-text-to-text', gpu(), { model: 'HuggingFaceTB/SmolVLM2-2.2B-Instruct@v2' });
        expect(repo.model).toMatchObject({ repo: 'HuggingFaceTB/SmolVLM2-2.2B-Instruct', revision: 'v2', runtime: 'vlm', license: 'see-model-card' });
        expect(TaskRouter.select('video-to-text', gpu(), { model: 'Xenova/vit-gpt2-image-captioning' }).model.runtime).toBe('pipeline');
        expect(TaskRouter.select('video-to-text', gpu(), { model: 'owner/some-vlm' }).model.runtime).toBe('vlm');
        expect(TaskRouter.select('text-to-image', gpu(), { model: 'owner/janus' }).model).toMatchObject({ runtime: 'janus', requiresWebGPU: true });
        expect(TaskRouter.select('embeddings', cpu(8), { model: 'owner/embedder' }).model).toMatchObject({ runtime: 'pipeline', pipelineTask: 'feature-extraction' });
        expect(() => TaskRouter.select('embeddings', cpu(8), { model: './local.onnx' })).toThrow(/is a single file/);
        expect(() => TaskRouter.select('embeddings', cpu(8), { model: 'not a model' })).toThrow(/not a task-catalog id/);
        expect(() => TaskRouter.select('text-to-image', cpu(8), { model: 'owner/janus' })).toThrow(TaskUnsupportedError);
    });

    it('takes a model with details: they drive the fit check and override catalog entries', () => {
        const big = TaskRouter.select('speech-to-text', cpu(2), { model: { source: 'owner/whisper-xl', sizeMB: 3000, preferGpu: false } });
        expect(big).toMatchObject({ userSelected: true, downloadMB: 3000, device: 'wasm' });
        expect(big.warnings[0]).toMatch(/may not run well here: needs ~/);
        const tuned = TaskRouter.select('embeddings', cpu(8), { model: { source: 'bge-small-en-v1.5', dtypes: { wasm: 'q4' }, defaults: { queryPrefix: 'q: ' } } });
        expect(tuned).toMatchObject({ dtype: 'q4', model: { id: 'bge-small-en-v1.5', repo: 'Xenova/bge-small-en-v1.5', defaults: { queryPrefix: 'q: ' } } });
        expect(tuned.model.custom).toBeUndefined();
        const perTier = TaskRouter.select('speech-to-text', cpu(8), { tierModels: { 2: { source: 'https://cdn.example.com/m/whisper-fr/', languages: 'multilingual' } } });
        expect(perTier.model).toMatchObject({ repo: 'whisper-fr', baseUrl: 'https://cdn.example.com/m/', custom: true });
        expect(perTier.reasons.at(-1)).toBe('tierModels[2] selects https://cdn.example.com/m/whisper-fr/');
    });

    it('summarises support for every task', () => {
        const support = TaskRouter.getSupport(cpu(4));
        expect(support['speech-to-text']).toMatchObject({ supported: true, modelId: 'whisper-base', modelName: 'Whisper Base', device: 'wasm', downloadMB: 80 });
        expect(support['text-to-image'].supported).toBe(false);
        expect(support['text-to-video'].supported).toBe(false);
        expect(Object.keys(support)).toHaveLength(MODEL_TASKS.length + 2);
    });
});
