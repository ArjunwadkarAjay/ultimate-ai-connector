import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TASK_CATALOG, getTaskModel, TaskUnsupportedError } from '@ultimate-ai-connector/core';
import { createTaskEngine, getTaskSupport, ImageGenerator, progressReporter, detectProfile, cosineSimilarity, encodeWav } from '../../src/tasks/index.js';
import { detector, fakeTransformers, FakeRawImage, gpuProfile } from './fakeTransformers.js';

let fake: ReturnType<typeof fakeTransformers>;
beforeEach(() => {
    fake = fakeTransformers();
});

/** The pinned commit of a catalog task model (the catalog is pinned for releases). */
const revisionOf = (id: string) => getTaskModel(DEFAULT_TASK_CATALOG, id)!.revision;

const opts = (extra: Record<string, unknown> = {}) => ({ transformers: fake.module, capabilitiesDetector: detector() as any, ...extra });

describe('speech-to-text', () => {
    it('loads Whisper with the routed device, precision and revision, and transcribes', async () => {
        const progress = vi.fn();
        const stt = createTaskEngine('speech-to-text', opts());
        await stt.initialize({ onProgress: progress });
        expect(fake.pipelines[0]).toMatchObject({ task: 'automatic-speech-recognition', repo: 'Xenova/whisper-base', options: { device: 'wasm', dtype: 'q8', revision: revisionOf('whisper-base') } });
        fake.pipelines[0].options.progress_callback({ status: 'progress_total', loaded: 5, total: 10 });
        expect(progress).toHaveBeenCalledWith({ progress: 0.5, text: 'Downloading model… 50%' });
        expect(progress).toHaveBeenLastCalledWith({ progress: 0.5, text: 'Downloading model… 50%' });

        const result = await stt.transcribe(new Float32Array(16000 * 2), { language: 'french', translate: true, timestamps: true });
        expect(result).toEqual({ text: 'hello world', chunks: [{ text: 'hello world', timestamp: [0, 1] }], durationSeconds: 2 });
        expect(fake.pipelines[0].fn).toHaveBeenCalledWith(expect.any(Float32Array), { language: 'french', task: 'translate', return_timestamps: true });
        expect(stt.getResolvedConfig()).toMatchObject({ task: 'speech-to-text', device: 'wasm', model: { id: 'whisper-base', license: 'mit', userSelected: false }, state: { isInitialized: true } });
    });

    it('chunks long Whisper audio and skips Whisper options for other models', async () => {
        const stt = createTaskEngine('speech-to-text', opts());
        await stt.initialize();
        await stt.transcribe(new Float32Array(16000 * 45));
        expect(fake.pipelines[0].fn.mock.calls[0][1]).toEqual({ task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });

        const moonshine = createTaskEngine('speech-to-text', opts({ model: 'moonshine-base' }));
        await moonshine.initialize();
        fake.responses['automatic-speech-recognition'] = () => [{ text: ' hi ' }];
        expect((await moonshine.transcribe(new Float32Array(10), { language: 'english' })).text).toBe('hi');
        expect(fake.pipelines[1].fn.mock.calls[0][1]).toEqual({});
    });

    it('uses WebGPU with per-file precision on capable devices', async () => {
        const stt = createTaskEngine('speech-to-text', opts({ capabilitiesDetector: detector(gpuProfile) }));
        await stt.initialize();
        expect(fake.pipelines[0]).toMatchObject({ repo: 'Xenova/whisper-small', options: { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' } } });
    });

    it('needs initialize() before use and supports dry runs', async () => {
        const stt = createTaskEngine('speech-to-text', opts());
        await expect(stt.transcribe(new Float32Array(1))).rejects.toThrow(/not initialized/);
        expect(stt.getResolvedConfig()).toBeNull();
        await stt.initialize({ dryRun: true });
        expect(fake.module.pipeline).not.toHaveBeenCalled();
        expect(stt.getResolvedConfig()!.state.isInitialized).toBe(false);
        expect(stt.isInitialized()).toBe(false);
    });
});

describe('bring your own model and hosting options', () => {
    it('loads any Hugging Face repo exactly as named (no mirror rewrite) and configures the environment', async () => {
        const stt = createTaskEngine('speech-to-text', opts({
            model: 'hf:onnx-community/whisper-large-v3-turbo@abc', mirrorOrg: 'my-org', hubBaseUrl: 'https://hub.example.com',
            cacheDir: '/tmp/models', localModelPath: '/models', allowRemoteModels: false, device: 'cpu', dtype: 'q4', platform: 'node',
        }));
        await stt.initialize();
        expect(fake.pipelines[0]).toMatchObject({ repo: 'onnx-community/whisper-large-v3-turbo', options: { device: 'cpu', dtype: 'q4', revision: 'abc' } });
        expect(fake.pipelines[0].env).toMatchObject({ remoteHost: 'https://hub.example.com/', cacheDir: '/tmp/models', localModelPath: '/models', allowLocalModels: true, allowRemoteModels: false });
        // Cache settings are scoped to the load; global settings are restored afterwards.
        expect(fake.module.env).toEqual({ remoteHost: 'https://hub.example.com/', localModelPath: '/models', allowLocalModels: true, allowRemoteModels: false, cacheDir: undefined });
        expect(stt.getResolvedConfig()!.storage).toEqual({ sharing: 'site-only', cacheDir: '/tmp/models' });
        expect(stt.getResolvedConfig()!.model).toMatchObject({ id: 'hf:onnx-community/whisper-large-v3-turbo@abc', repo: 'onnx-community/whisper-large-v3-turbo', userSelected: true, license: 'see-model-card' });

        // A catalog model chosen by id still comes from the mirror.
        const mirrored = createTaskEngine('speech-to-text', opts({ model: 'whisper-small', mirrorOrg: 'my-org' }));
        await mirrored.initialize();
        expect(fake.pipelines[1].repo).toBe('my-org/whisper-small');
    });

    it('rejects catalog models used for the wrong task and non-repo references', async () => {
        await expect(createTaskEngine('speech-to-text', opts({ model: 'yolos-tiny' })).initialize()).rejects.toThrow(/does not support speech-to-text/);
        await expect(createTaskEngine('embeddings', opts({ model: 'https://x.example/m.onnx' })).initialize()).rejects.toThrow(/is a single file; embeddings models are folders/);
        await expect(createTaskEngine('embeddings', opts({ model: 'Llama-3.2-1B-Instruct-q4f16_1-MLC' })).initialize()).rejects.toThrow(/not a task-catalog id, a Hugging Face repo, a folder URL or a local folder/);
        await expect(createTaskEngine('embeddings', opts({ model: { source: ' ' } as any })).initialize()).rejects.toThrow(/needs a `source`/);
    });

    it('loads a model from a folder URL (any static host) with the details the app gives', async () => {
        const stt = createTaskEngine('speech-to-text', opts({
            model: { source: 'https://cdn.example.com/models/my-whisper/', name: 'My Whisper', sizeMB: 150, license: 'mit', languages: 'en', dtypes: { wasm: 'q4' }, defaults: { chunkLengthS: 20 } },
        }));
        await stt.initialize();
        expect(fake.pipelines[0]).toMatchObject({ task: 'automatic-speech-recognition', repo: 'my-whisper', options: { dtype: 'q4', revision: 'main' } });
        expect(fake.pipelines[0].env).toMatchObject({ remoteHost: 'https://cdn.example.com/models/', remotePathTemplate: '{model}/', allowRemoteModels: true });
        expect(fake.module.env.remotePathTemplate).toBeUndefined(); // scoped to the load
        expect(stt.getResolvedConfig()).toMatchObject({ downloadMB: 150, model: { name: 'My Whisper', license: 'mit', languages: 'en', baseUrl: 'https://cdn.example.com/models/', userSelected: true } });
    });

    it('loads a model from a local folder, without touching the network', async () => {
        const embeddings = createTaskEngine('embeddings', opts({ model: { source: '/srv/models/my-embedder', pipelineTask: 'feature-extraction', sizeMB: 40 }, platform: 'node', cacheDir: '/tmp/c' }));
        await embeddings.initialize();
        expect(fake.pipelines[0]).toMatchObject({ repo: 'my-embedder', task: 'feature-extraction' });
        expect(fake.pipelines[0].env).toMatchObject({ localModelPath: '/srv/models/', allowLocalModels: true, allowRemoteModels: false });
        expect(embeddings.getResolvedConfig()!.model.localPath).toBe('/srv/models/');
        const relative = createTaskEngine('image-classification', opts({ model: './my-classifier/' }));
        await relative.initialize();
        expect(fake.pipelines[1]).toMatchObject({ repo: 'my-classifier' });
        expect(fake.pipelines[1].env).toMatchObject({ localModelPath: './' });
    });

    it('honours an explicit model that may not fit, with a warning', async () => {
        const stt = createTaskEngine('speech-to-text', opts({ model: 'whisper-small', capabilitiesDetector: detector({ memoryGB: 1 }) }));
        await stt.initialize();
        expect(stt.getResolvedConfig()!.warnings[0]).toMatch(/may not run well here/);
    });

    it('applies profile overrides', async () => {
        const stt = createTaskEngine('speech-to-text', opts({ capabilitiesDetector: detector({ memoryGB: 2 }), profileOverrides: { memoryGB: 16 } }));
        await stt.initialize({ dryRun: true });
        expect(stt.getResolvedConfig()!.model.id).toBe('whisper-base');
        expect(stt.getResolvedConfig()!.tier).toBe(2); // memory alone never lifts a browser past tier 2
    });

    it('shares one load between concurrent initialize() calls', async () => {
        const stt = createTaskEngine('speech-to-text', opts());
        await Promise.all([stt.initialize(), stt.initialize()]);
        await stt.initialize();
        expect(fake.module.pipeline).toHaveBeenCalledTimes(1);
    });
});

describe('text-to-speech', () => {
    it('speaks with default speaker embeddings and joins sentences', async () => {
        const tts = createTaskEngine('text-to-speech', opts());
        await tts.initialize();
        const speech = await tts.speak('Hello there. '.repeat(30), { speed: 1.2 });
        expect(fake.pipelines[0]).toMatchObject({ task: 'text-to-speech', repo: 'Xenova/speecht5_tts', options: { dtype: 'fp32' } });
        expect(fake.pipelines[0].fn.mock.calls[0][1]).toEqual({ speaker_embeddings: expect.stringContaining('speaker_embeddings.bin'), speed: 1.2 });
        const calls = fake.pipelines[0].fn.mock.calls.length;
        expect(calls).toBeGreaterThan(1);
        expect(speech.sampleRate).toBe(16000);
        expect(speech.samples.length).toBe(calls * 1600 + (calls - 1) * 2400);
        expect(speech.durationSeconds).toBeCloseTo(speech.samples.length / 16000);
        expect(speech.toWav()).toEqual(encodeWav(speech.samples, 16000));
        expect(speech.toBlob().type).toBe('audio/wav');
        await expect(tts.speak('  ')).rejects.toThrow(/empty/);
    });

    it('accepts a custom voice and array outputs', async () => {
        fake.responses['text-to-speech'] = () => [{ audio: new Float32Array(10), sampling_rate: 24000 }];
        const tts = createTaskEngine('text-to-speech', opts({ model: 'supertonic-tts' }));
        await tts.initialize();
        const speech = await tts.speak('Hi.', { speakerEmbeddings: 'voice.bin' });
        expect(speech.sampleRate).toBe(24000);
        expect(fake.pipelines[0].fn.mock.calls[0][1]).toEqual({ speaker_embeddings: 'voice.bin' });
    });
});

describe('embeddings', () => {
    it('embeds, ranks and applies query/document prefixes', async () => {
        const e5 = createTaskEngine('embeddings', opts({ model: 'multilingual-e5-small' }));
        await e5.initialize();
        expect(await e5.embed([])).toEqual([]);
        await e5.embed('cat', { kind: 'query' });
        expect(fake.pipelines[0].fn).toHaveBeenLastCalledWith(['query: cat'], { pooling: 'mean', normalize: true });
        const ranked = await e5.rank('cat', ['a dog', 'a cat', 'a car'], 2);
        expect(fake.pipelines[0].fn).toHaveBeenLastCalledWith(['passage: a dog', 'passage: a cat', 'passage: a car'], { pooling: 'mean', normalize: true });
        expect(ranked.map(r => r.document)).toEqual(['a cat', 'a dog']);
        expect(ranked[0].score).toBeCloseTo(1);
    });

    it('uses the model pooling without prefixes', async () => {
        const bge = createTaskEngine('embeddings', opts());
        await bge.initialize();
        await bge.embed('x', { normalize: false });
        expect(fake.pipelines[0]).toMatchObject({ repo: 'Xenova/bge-small-en-v1.5' });
        expect(fake.pipelines[0].fn).toHaveBeenLastCalledWith(['x'], { pooling: 'cls', normalize: false });
    });

    it('computes cosine similarity', () => {
        expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
        expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
        expect(() => cosineSimilarity([1], [1, 2])).toThrow(/sizes differ/);
    });
});

describe('image tasks', () => {
    it('captions, classifies and detects', async () => {
        const captioner = createTaskEngine('image-to-text', opts());
        await captioner.initialize();
        expect(await captioner.caption('https://example.com/cat.jpg')).toBe('a cat on a sofa');
        expect(FakeRawImage.read).toHaveBeenCalledWith('https://example.com/cat.jpg');
        expect(fake.pipelines[0].fn).toHaveBeenCalledWith(expect.any(FakeRawImage), { max_new_tokens: 40 });

        const classifier = createTaskEngine('image-classification', opts());
        await classifier.initialize();
        expect(await classifier.classify(new URL('https://example.com/cat.jpg'), { topK: 2 })).toEqual([{ label: 'tabby cat', score: 0.9 }, { label: 'tiger cat', score: 0.05 }]);
        expect(fake.pipelines[1].fn.mock.calls[0][1]).toEqual({ top_k: 2 });

        const detectorEngine = createTaskEngine('object-detection', opts());
        await detectorEngine.initialize();
        const image = new FakeRawImage(new Uint8ClampedArray(12), 2, 2, 3);
        expect(await detectorEngine.detect(image)).toEqual([{ label: 'cat', score: 0.95, box: { xmin: 1, ymin: 2, xmax: 3, ymax: 4 } }]);
        expect(fake.pipelines[2]).toMatchObject({ repo: 'Xenova/detr-resnet-50' });
        expect(fake.pipelines[2].fn.mock.calls[0]).toEqual([image, { threshold: 0.5, percentage: false }]);
    });

    it('accepts ImageData-like pixels', async () => {
        const classifier = createTaskEngine('image-classification', opts());
        await classifier.initialize();
        await classifier.classify({ data: new Uint8ClampedArray(16), width: 2, height: 2 });
        expect(fake.pipelines[0].fn.mock.calls[0][0]).toMatchObject({ width: 2, height: 2, channels: 4 });
    });

    it('answers questions about images with SmolVLM', async () => {
        const chat = createTaskEngine('image-text-to-text', opts({ capabilitiesDetector: detector(gpuProfile) }));
        await chat.initialize();
        expect(fake.module.AutoModelForVision2Seq.from_pretrained).toHaveBeenCalledWith('HuggingFaceTB/SmolVLM-500M-Instruct', expect.objectContaining({
            device: 'webgpu', dtype: { embed_tokens: 'fp16', vision_encoder: 'q4', decoder_model_merged: 'q4' }, revision: revisionOf('smolvlm-500m'),
        }));
        expect(await chat.ask(['a.png', 'b.png'], 'What changed?', { maxNewTokens: 20 })).toBe('a person waves');
        expect(fake.processor.apply_chat_template).toHaveBeenCalledWith(
            [{ role: 'user', content: [{ type: 'image' }, { type: 'image' }, { type: 'text', text: 'What changed?' }] }],
            { add_generation_prompt: true },
        );
        expect(fake.vlmModel.generate).toHaveBeenCalledWith(expect.objectContaining({ max_new_tokens: 20, do_sample: false }));
        expect(await chat.describe('c.png')).toBe('a person waves');
        await chat.dispose();
        expect(fake.vlmModel.dispose).toHaveBeenCalled();
        expect(chat.isInitialized()).toBe(false);
    });

    it('fails clearly without vision-language support', async () => {
        const broken = { ...fake.module, AutoModelForVision2Seq: undefined, AutoModelForImageTextToText: undefined };
        await expect(createTaskEngine('image-text-to-text', opts({ transformers: broken })).initialize()).rejects.toThrow(/no vision-language/);
    });
});

describe('video-to-text', () => {
    it('describes frame arrays in Node with a captioner', async () => {
        const video = createTaskEngine('video-to-text', opts({ platform: 'node', capabilitiesDetector: detector({ memoryGB: 1.5 }) }));
        await video.initialize();
        expect(fake.pipelines[0]).toMatchObject({ task: 'image-to-text', repo: 'Xenova/vit-gpt2-image-captioning', options: { device: 'cpu' } });
        const frames = ['f1.png', 'f2.png', 'f3.png', 'f4.png', 'f5.png', 'f6.png', 'f7.png', 'f8.png'];
        const result = await video.describe(frames, { frames: 2 });
        expect(result.frames).toEqual([{ timestamp: 0, text: 'a cat on a sofa' }, { timestamp: 1, text: 'a cat on a sofa' }]);
        expect(result.text).toBe('[0s] a cat on a sofa\n[1s] a cat on a sofa');
        await expect(video.describe('movie.mp4')).rejects.toThrow(/In Node.js pass an array of frames/);
        const wrapped = await video.describe([{ image: 'x.png', timestamp: 12.34 }]);
        expect(wrapped.frames[0].timestamp).toBe(12.3);
        await video.dispose();
    });

    it('samples browser video and summarises with a vision-language model', async () => {
        const video = createTaskEngine('video-to-text', opts({ capabilitiesDetector: detector(gpuProfile) }));
        await video.initialize();
        const result = await video.describe('clip.mp4', { frames: 3 });
        expect(fake.module.load_video).toHaveBeenCalledWith('clip.mp4', { num_frames: 3 });
        expect(result.frames.map(f => f.timestamp)).toEqual([0, 2.5, 5]);
        expect(fake.vlmModel.generate).toHaveBeenCalledTimes(4); // 3 frames + summary
        expect(result.text).toBe('a person waves');
        const noSummary = await video.describe('clip.mp4', { frames: 2, summary: false });
        expect(noSummary.text).toMatch(/^\[0s\]/);
        await expect(createTaskEngine('video-to-text', opts({ capabilitiesDetector: detector(gpuProfile), transformers: { ...fake.module, load_video: undefined } }))
            .initialize().then(function (this: any) { return undefined; })).resolves.toBeUndefined();
    });

    it('explains when the build cannot decode video', async () => {
        const video = createTaskEngine('video-to-text', opts({ transformers: { ...fake.module, load_video: undefined } }));
        await video.initialize();
        await expect(video.describe('clip.mp4')).rejects.toThrow(/cannot decode video/);
    });
});

describe('text-to-image', () => {
    it('generates on-device with Janus on WebGPU', async () => {
        const capable = { ...gpuProfile, gpuMemoryBandwidthGBs: 500 };
        const generator = createTaskEngine('text-to-image', opts({ capabilitiesDetector: detector(capable) }));
        await generator.initialize();
        expect(fake.module.MultiModalityCausalLM.from_pretrained).toHaveBeenCalledWith('onnx-community/Janus-Pro-1B-ONNX', expect.objectContaining({
            device: expect.objectContaining({ language_model: 'webgpu', prepare_inputs_embeds: 'wasm' }),
            dtype: expect.objectContaining({ language_model: 'q4f16' }),
        }));
        const image = await generator.generate('a red fox');
        expect(fake.processor).toHaveBeenCalledWith([{ role: '<|User|>', content: 'a red fox' }], { chat_template: 'text_to_image' });
        expect(fake.janusModel.generate_images).toHaveBeenCalledWith(expect.objectContaining({ min_new_tokens: 576, max_new_tokens: 576, do_sample: true }));
        expect(image).toMatchObject({ source: 'local', width: 384, height: 384, pixels: { channels: 3 } });
        expect((await image.toBlob()).type).toBe('image/png');
        await expect(generator.generate(' ')).rejects.toThrow(/empty/);
        await generator.dispose();
    });

    it('is unsupported without WebGPU, with a clear reason', async () => {
        const generator = createTaskEngine('text-to-image', opts({ platform: 'node' }));
        await expect(generator.initialize()).rejects.toThrow(TaskUnsupportedError);
        await expect(createTaskEngine('text-to-image', opts()).initialize()).rejects.toThrow(/needs WebGPU/);
    });

    it('falls back to a cloud images API, and can prefer it', async () => {
        const fetcher = vi.fn(async () => new Response(JSON.stringify({ data: [{ b64_json: Buffer.from('png').toString('base64') }] })));
        const generator = new ImageGenerator({ ...opts({ platform: 'node' }), apiConfig: { provider: 'openai', apiKey: 'sk', modelName: 'dall-e-3' }, fetcher } as any);
        await generator.initialize();
        const image = await generator.generate('a fox', { size: '512x512' });
        expect(image).toMatchObject({ source: 'cloud', width: 512, height: 512 });
        expect(await (await image.toBlob()).text()).toBe('png');
        const [url, init] = fetcher.mock.calls[0] as any;
        expect(url).toBe('https://api.openai.com/v1/images/generations');
        expect(JSON.parse(init.body)).toEqual({ model: 'dall-e-3', prompt: 'a fox', n: 1, size: '512x512', response_format: 'b64_json' });
        expect(generator.getResolvedConfig()).toMatchObject({ device: 'cloud', model: { id: 'dall-e-3' } });

        const urlFetcher = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ url: 'https://img/1.png' }] })))
            .mockResolvedValueOnce(new Response('remote'));
        const preferred = new ImageGenerator({ ...opts(), apiConfig: { provider: 'custom', apiKey: 'k', modelName: 'gpt-image-1', baseUrl: 'https://proxy/v1/' }, prefer: 'cloud', fetcher: urlFetcher } as any);
        await preferred.initialize();
        const remote = await preferred.generate('x');
        expect(await (await remote.toBlob()).text()).toBe('remote');
        expect(JSON.parse((urlFetcher.mock.calls[0] as any)[1].body)).not.toHaveProperty('response_format');
        expect((urlFetcher.mock.calls[0] as any)[0]).toBe('https://proxy/v1/images/generations');
    });

    it('reports cloud errors and invalid cloud configs', async () => {
        const failing = new ImageGenerator({ ...opts(), prefer: 'cloud', apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'm' }, fetcher: vi.fn(async () => new Response('bad', { status: 400 })) } as any);
        await failing.initialize();
        await expect(failing.generate('x')).rejects.toThrow('Image API error (400): bad');
        const empty = new ImageGenerator({ ...opts(), prefer: 'cloud', apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'm' }, fetcher: vi.fn(async () => new Response('{"data":[]}')) } as any);
        await empty.initialize();
        await expect(empty.generate('x')).rejects.toThrow(/no image/);
        await expect(new ImageGenerator({ ...opts(), prefer: 'cloud', apiConfig: { provider: 'anthropic', apiKey: 'k', modelName: 'm' } } as any).initialize()).rejects.toThrow(/OpenAI-compatible/);
        await expect(new ImageGenerator({ ...opts(), prefer: 'cloud', apiConfig: { provider: 'openai', apiKey: 'k' } } as any).initialize()).rejects.toThrow(/modelName is required/);
        await expect(createTaskEngine('text-to-image', opts({ capabilitiesDetector: detector({ ...gpuProfile, gpuMemoryBandwidthGBs: 500 }), transformers: { ...fake.module, MultiModalityCausalLM: undefined } })).initialize())
            .rejects.toThrow(/no Janus/);
    });
});

describe('support matrix, factory and helpers', () => {
    it('lists supported and unsupported tasks', async () => {
        const support = await getTaskSupport({ capabilitiesDetector: detector() as any, profileOverrides: { memoryGB: 4 } });
        expect(support['speech-to-text']).toMatchObject({ supported: true, modelId: 'whisper-base', device: 'wasm' });
        expect(support['text-to-image']).toMatchObject({ supported: false, reason: expect.stringMatching(/WebGPU/) });
        expect(support['text-to-video']).toMatchObject({ supported: false, reason: expect.stringMatching(/cloud API/) });
        expect(support['text-to-music'].supported).toBe(false);
        const nodeSupport = await getTaskSupport({ platform: 'node' });
        expect(nodeSupport.embeddings.device).toBe('cpu');
    });

    it('rejects unknown tasks', () => {
        expect(() => createTaskEngine('dance' as any)).toThrow(/Unknown task/);
    });

    it('reports download progress', () => {
        expect(progressReporter()).toBeUndefined();
        const onProgress = vi.fn();
        const report = progressReporter(onProgress)!;
        report({ status: 'progress', file: 'a.onnx', loaded: 1, total: 4 });
        report({ status: 'progress', file: 'b.onnx', loaded: 1, total: 4 });
        expect(onProgress).toHaveBeenLastCalledWith({ progress: 0.25, text: 'Downloading b.onnx…' });
        report({ status: 'initiate' });
        report({ status: 'ready' });
        expect(onProgress).toHaveBeenLastCalledWith({ progress: 1, text: 'Model ready' });
        expect(onProgress).toHaveBeenCalledTimes(3);
    });

    it('detects the Node environment', async () => {
        const { platform, profile } = await detectProfile();
        expect(platform).toBe('node');
        expect(profile.memoryGB).toBeGreaterThan(0);
    });
});
