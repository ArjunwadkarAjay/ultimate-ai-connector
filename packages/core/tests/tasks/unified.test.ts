import { describe, expect, it, vi } from 'vitest';
import { AbstractCapabilitiesDetector, AbstractInferenceEngine, DEFAULT_MODEL_CATALOG, DEFAULT_TASK_CATALOG, DeviceProfile, Engine, TaskRouter, loadTransformers } from '../../src/index.js';
import { SmartModeEngine } from '../../src/utils/SmartModeEngine.js';
import { detector, fakeTransformers, gpuProfile } from './fakeTransformers.js';

class EchoEngine extends AbstractInferenceEngine {
    initialize = vi.fn(async () => { this.initialized = true; });
    generate = vi.fn(async (text: string) => ({ content: `echo:${text}`, latency: 1, engine: 'wasm' as Engine }));
    dispose = vi.fn(async () => undefined);
    clearCache = vi.fn(async () => undefined);
}

function makeEngine(options: Record<string, unknown> = {}, profile: Partial<DeviceProfile> = {}) {
    const fake = fakeTransformers();
    const loader = vi.fn(async () => fake.module);
    const engineFactory = vi.fn(() => new EchoEngine());
    const ai = new SmartModeEngine({
        logger: false,
        capabilitiesDetector: detector(profile) as unknown as AbstractCapabilitiesDetector,
        engineFactory,
        transformers: loader,
        ...options,
    });
    return { ai, fake, loader, engineFactory };
}

describe('one engine for every task', () => {
    it('runs speech, vision, embeddings and upscaling from the main engine without loading a text model', async () => {
        const { ai, fake, loader, engineFactory } = makeEngine();
        expect((await ai.transcribe(new Float32Array(16000))).text).toBe('hello world');
        expect(await ai.caption('cat.png')).toBe('a cat on a sofa');
        expect((await ai.classify('cat.png'))[0]).toEqual({ label: 'tabby cat', score: 0.9 });
        expect((await ai.detect('cat.png'))[0].label).toBe('cat');
        expect((await ai.embed(['cat'])).length).toBe(1);
        expect((await ai.rank('cat', ['dog', 'cat']))[0].document).toBe('cat');
        expect((await ai.speak('hello')).sampleRate).toBe(16000);
        expect(await ai.ask('cat.png', 'What is this?')).toBe('a person waves');
        expect((await ai.describeVideo([{ image: 'f1.png' }, { image: 'f2.png' }])).frames).toHaveLength(2);
        expect(engineFactory).not.toHaveBeenCalled();
        // transformers.js is loaded once, lazily, and every task model once.
        expect(loader).toHaveBeenCalledTimes(1);
        // describeVideo on a CPU device uses the captioner (a pipeline), not a vision-language model.
        expect(fake.pipelines.map(p => p.task)).toEqual(['automatic-speech-recognition', 'image-to-text', 'image-classification', 'object-detection', 'feature-extraction', 'text-to-speech', 'image-to-text']);
        await ai.transcribe(new Float32Array(16000));
        expect(fake.pipelines).toHaveLength(7);
    });

    it('generates text with the same object, loading the text model on first use', async () => {
        const { ai, engineFactory } = makeEngine();
        expect((await ai.generate('hi')).content).toBe('echo:hi');
        expect((await ai.run('text-generation', 'again')).content).toBe('echo:again');
        expect(engineFactory).toHaveBeenCalledTimes(1);
    });

    it('run() dispatches any task by name', async () => {
        const { ai } = makeEngine();
        expect((await ai.run('speech-to-text', new Float32Array(16000))).text).toBe('hello world');
        expect(await ai.run('image-to-text', 'cat.png')).toBe('a cat on a sofa');
        await expect(ai.run('dance' as never)).rejects.toThrow(/Unknown task "dance"/);
    });

    it('plans a task without downloading, and reports progress tagged with the task', async () => {
        const onProgress = vi.fn();
        const { ai, loader } = makeEngine({ onProgress });
        const plan = await ai.prepare('image-upscale', { dryRun: true });
        expect(plan).toMatchObject({ task: 'image-upscale', model: { id: 'swin2sr-lightweight-x2' }, state: { isInitialized: false } });
        expect(loader).not.toHaveBeenCalled();
        expect(ai.getTaskConfig('image-upscale')!.model.id).toBe('swin2sr-lightweight-x2');
        expect(ai.getTaskConfig('speech-to-text')).toBeNull();
        await ai.prepare('speech-to-text');
        expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ progress: 1, task: 'speech-to-text' }));
    });

    it('applies per-task choices: model, family and tierModels', async () => {
        const { ai, fake } = makeEngine({
            tasks: {
                'speech-to-text': { family: 'moonshine' },
                embeddings: { tierModels: { 2: 'multilingual-e5-small' } },
                'image-upscale': { model: 'swin2sr-realworld-x4' },
            },
        });
        expect((await ai.prepare('speech-to-text')).model.id).toBe('moonshine-base');
        expect((await ai.prepare('embeddings')).model).toMatchObject({ id: 'multilingual-e5-small', userSelected: true });
        expect((await ai.prepare('image-upscale', { dryRun: true })).model.id).toBe('swin2sr-realworld-x4');
        expect(fake.pipelines.map(p => p.repo)).toEqual(['onnx-community/moonshine-base-ONNX', 'Xenova/multilingual-e5-small']);
    });

    it('shares device, storage and mirror settings with the task engines', async () => {
        const { ai, fake } = makeEngine({ mirrorOrg: 'my-org', routing: { maxTier: 0 } }, gpuProfile);
        await ai.prepare('speech-to-text');
        expect(fake.pipelines[0].repo).toBe('my-org/whisper-tiny');
        const support = await ai.getTaskSupport();
        expect(support['speech-to-text']).toMatchObject({ supported: true, modelId: 'whisper-tiny' });
        expect(support['text-to-video'].supported).toBe(false);
    });

    it('lets each task bring its own model, host and offline settings', async () => {
        const { ai, fake } = makeEngine({
            mirrorOrg: 'my-org',
            tasks: {
                'speech-to-text': { model: { source: 'https://cdn.example.com/models/my-whisper/', sizeMB: 120, license: 'mit' } },
                'image-to-text': { localModelPath: '/srv/models', allowRemoteModels: false },
                embeddings: { mirrorOrg: 'other-org' },
            },
        });
        await ai.transcribe(new Float32Array(16000));
        await ai.caption('cat.png');
        await ai.embed('x');
        expect(fake.pipelines.map(p => p.repo)).toEqual(['my-whisper', 'my-org/vit-gpt2-image-captioning', 'other-org/bge-small-en-v1.5']);
        expect(fake.pipelines[1].env).toMatchObject({ localModelPath: '/srv/models', allowRemoteModels: false });
        expect(ai.getTaskConfig('speech-to-text')!.model).toMatchObject({ license: 'mit', baseUrl: 'https://cdn.example.com/models/' });
    });

    it("uses the tasks section of catalogUrl, and falls back to the bundled one when it is missing or invalid", async () => {
        const remote = JSON.parse(JSON.stringify(DEFAULT_MODEL_CATALOG));
        remote.tasks.tiers.browser['speech-to-text'] = { 0: 'moonshine-base' };
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => remote })));
        const { ai } = makeEngine({ catalogUrl: 'https://example.com/models.json' });
        expect((await ai.prepare('speech-to-text', { dryRun: true })).model.id).toBe('moonshine-base');
        expect((await ai.getTaskSupport())['speech-to-text'].modelId).toBe('moonshine-base');

        delete remote.tasks;
        const plain = makeEngine({ catalogUrl: 'https://example.com/models.json' });
        expect((await plain.ai.prepare('speech-to-text', { dryRun: true })).model.id).toBe('whisper-base');

        const broken = JSON.parse(JSON.stringify(DEFAULT_MODEL_CATALOG));
        broken.tasks.models = 'nope';
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => broken })));
        const logger = { info: vi.fn(), warn: vi.fn() };
        const bad = makeEngine({ catalogUrl: 'https://example.com/models.json', logger });
        expect((await bad.ai.prepare('speech-to-text', { dryRun: true })).model.id).toBe('whisper-base');
        expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(/tasks section is invalid/));
        vi.unstubAllGlobals();
    });

    it('disposes the text model and every task model', async () => {
        const { ai, fake } = makeEngine();
        await ai.generate('hi');
        await ai.caption('cat.png');
        await ai.dispose();
        expect(fake.pipelines[0].fn.dispose).toHaveBeenCalled();
        expect(ai.getTaskConfig('image-to-text')).toBeNull();
    });

    it('explains how to get transformers.js when it was not provided', async () => {
        const ai = new SmartModeEngine({ logger: false, capabilitiesDetector: detector() as any, engineFactory: () => new EchoEngine() });
        await expect(ai.caption('cat.png')).rejects.toThrow(/need @huggingface\/transformers\. Use BrowserEngine or NodeEngine/);
    });
});

describe('transformers.js loading', () => {
    it('accepts the module itself, or a loader that runs once and can be retried after a failure', async () => {
        const module = fakeTransformers().module;
        expect(await loadTransformers(module)).toBe(module);
        const flaky = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(module);
        await expect(loadTransformers(flaky)).rejects.toThrow('Could not load @huggingface/transformers: npm install @huggingface/transformers (offline)');
        expect(await loadTransformers(flaky)).toBe(module);
        expect(await loadTransformers(flaky)).toBe(module);
        expect(flaky).toHaveBeenCalledTimes(2);
    });
});

describe('task lineups', () => {
    const cpu = (memoryGB: number): DeviceProfile => ({ memoryGB, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } });

    it('uses one model per tier and walks down when it does not fit', () => {
        expect(TaskRouter.select('speech-to-text', cpu(8)).candidates.map(c => c.id)).toEqual(['whisper-base', 'whisper-tiny']);
        // Benchmarks: on CPU, SmolVLM takes ~66 s per frame, the captioner ~2 s, so CPU tiers use the captioner.
        expect(TaskRouter.select('video-to-text', cpu(8)).model.id).toBe('vit-gpt2-captioning');
        expect(TaskRouter.select('video-to-text', cpu(8), { platform: 'node' }).model.id).toBe('smolvlm-500m'); // 8GB Node = tier 3
    });

    it("tries the task's smaller models, largest first, after the lineup", () => {
        const catalog = JSON.parse(JSON.stringify(DEFAULT_TASK_CATALOG));
        catalog.tiers.browser['speech-to-text'] = { 0: 'whisper-small' };
        expect(TaskRouter.select('speech-to-text', cpu(8), { catalog }).candidates.map(c => c.id)).toEqual(['whisper-small', 'whisper-base', 'moonshine-base', 'whisper-tiny']);
    });

    it('selects a family, falling back to the default lineup with a warning', () => {
        expect(TaskRouter.select('object-detection', cpu(2), { family: 'DETR' }).model.id).toBe('detr-resnet-50');
        const tts = TaskRouter.select('speech-to-text', cpu(8), { family: 'whisper' });
        expect(tts.model.id).toBe('whisper-base');
        expect(tts.warnings).toEqual([]);
        expect(() => TaskRouter.select('image-upscale', cpu(8), { family: 'esrgan' })).toThrow(/no "esrgan" family for image-upscale \(this task has only the default lineup\)/);
        expect(() => TaskRouter.select('embeddings', cpu(8), { family: 'nomic' })).toThrow(/available: bge, e5, minilm/);
    });

    it('lets a tier pick its own model, including any Hugging Face repo', () => {
        const picked = TaskRouter.select('speech-to-text', cpu(8), { tierModels: { 2: 'onnx-community/whisper-large-v3-turbo' } });
        expect(picked).toMatchObject({ userSelected: true, model: { repo: 'onnx-community/whisper-large-v3-turbo' } });
        expect(picked.reasons.at(-1)).toBe('tierModels[2] selects onnx-community/whisper-large-v3-turbo');
        expect(TaskRouter.select('speech-to-text', cpu(8), { tierModels: { 4: 'whisper-small' } }).model.id).toBe('whisper-base');
    });
});

describe('SpeechT5 text-to-speech', () => {
    it('drives SpeechT5 with its vocoder (the 4.x pipeline cannot), caching speaker embeddings', async () => {
        const fake = fakeTransformers();
        const vocoder = { dispose: vi.fn() };
        const generate_speech = vi.fn(async () => ({ waveform: { data: new Float32Array(8000).fill(0.1), dims: [8000] } }));
        const fetcher = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Float32Array(512).fill(0.01).buffer }));
        const module = {
            ...fake.module,
            env: { fetch: fetcher },
            Tensor: class { constructor(public type: string, public data: Float32Array, public dims: number[]) {} },
            AutoModel: { from_pretrained: vi.fn(async () => vocoder) },
            pipeline: vi.fn(async () => Object.assign(vi.fn(), {
                dispose: vi.fn(),
                tokenizer: vi.fn(() => ({ input_ids: 'ids' })),
                model: { config: { model_type: 'speecht5' }, generate_speech },
            })),
        };
        const { ai } = makeEngine({ transformers: module });
        const speech = await ai.speak('Hello world. Second sentence.');
        expect(module.AutoModel.from_pretrained).toHaveBeenCalledWith('Xenova/speecht5_hifigan', expect.objectContaining({ dtype: 'fp32' }));
        expect(generate_speech).toHaveBeenCalledTimes(1); // short sentences share one chunk
        expect((generate_speech.mock.calls[0] as any[])[1].dims).toEqual([1, 512]);
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(speech.sampleRate).toBe(16000);
        expect(speech.durationSeconds).toBeCloseTo(0.5, 3);
        await ai.dispose();
        expect(vocoder.dispose).toHaveBeenCalled();
    });

    it('explains missing speaker embeddings and failed downloads', async () => {
        const fake = fakeTransformers();
        const module = {
            ...fake.module,
            env: { fetch: vi.fn(async () => ({ ok: false, status: 404 })) },
            AutoModel: { from_pretrained: vi.fn(async () => ({})) },
            pipeline: vi.fn(async () => Object.assign(vi.fn(), { tokenizer: vi.fn(), model: { config: { model_type: 'speecht5' }, generate_speech: vi.fn() } })),
        };
        const noSpeaker = makeEngine({ transformers: module, tasks: { 'text-to-speech': { model: { source: 'speecht5-tts', defaults: {} } } } }).ai;
        await expect(noSpeaker.speak('Hi.')).rejects.toThrow(/needs speaker embeddings/);
        const missing = makeEngine({ transformers: module }).ai;
        await expect(missing.speak('Hi.')).rejects.toThrow(/Could not download speaker embeddings \(404\)/);
    });
});
