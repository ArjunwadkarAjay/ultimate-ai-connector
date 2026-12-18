import { describe, expect, it } from 'vitest';
import { createTaskEngine } from '../../src/tasks/index.js';
import { detector, fakeTransformers, gpuProfile } from './fakeTransformers.js';

const gpu = () => detector({ ...gpuProfile, gpuMemoryBandwidthGBs: 500 }) as any;

/**
 * The catalog marks which models prefer the GPU (Whisper Small, Swin2SR, SmolVLM; Janus requires it). Those engines
 * share the fallback in TaskEngine; the rest never use WebGPU, so there is nothing to fall back from.
 */
describe('WebGPU → CPU fallback is shared by the task engines that use the GPU', () => {
    const speech = () => {
        const fake = fakeTransformers();
        const engine: any = createTaskEngine('speech-to-text', { model: 'whisper-small', transformers: fake.module, capabilitiesDetector: gpu() });
        return { fake, engine };
    };

    it('speech-to-text: falls back when the model fails while running on WebGPU', async () => {
        const { fake, engine } = speech();
        const respond = fake.responses['automatic-speech-recognition'];
        let failed = false;
        fake.responses['automatic-speech-recognition'] = (input: any, kwargs: any) => {
            if (!failed) { failed = true; throw new Error('Failed to run JSEP kernel'); }
            return respond(input, kwargs);
        };
        await engine.initialize();
        expect(engine.getResolvedConfig().device).toBe('webgpu');
        expect((await engine.transcribe(new Float32Array(16000))).text).toBe('hello world');
        expect(engine.getResolvedConfig().device).toBe('wasm');
        expect(engine.getResolvedConfig().warnings.join(' ')).toMatch(/WebGPU failed.*using the CPU \(WASM\)/);
    });

    it('speech-to-text: falls back when the model fails to load on WebGPU', async () => {
        const { fake, engine } = speech();
        const real = fake.module.pipeline.getMockImplementation()!;
        fake.module.pipeline.mockImplementationOnce(async () => { throw new Error('no WebGPU adapter'); });
        fake.module.pipeline.mockImplementation(real);
        await engine.initialize();
        expect(engine.getResolvedConfig().device).toBe('wasm');
        expect((await engine.transcribe(new Float32Array(16000))).text).toBe('hello world');
    });

    it('CPU-only tasks (embeddings, captioning, classification, detection) stay on WASM even with a GPU', async () => {
        for (const task of ['embeddings', 'image-to-text', 'image-classification', 'object-detection'] as const) {
            const engine: any = createTaskEngine(task, { transformers: fakeTransformers().module, capabilitiesDetector: gpu() });
            await engine.initialize({ dryRun: true });
            expect(engine.getResolvedConfig().device, task).toBe('wasm');
        }
    });

    it('leaves a CPU-only device alone: errors pass through without a reload', async () => {
        const fake = fakeTransformers();
        fake.responses['automatic-speech-recognition'] = () => { throw new Error('bad audio'); };
        const engine: any = createTaskEngine('speech-to-text', { transformers: fake.module, capabilitiesDetector: detector() as any });
        await engine.initialize();
        await expect(engine.transcribe(new Float32Array(16000))).rejects.toThrow('bad audio');
        expect(fake.module.pipeline).toHaveBeenCalledTimes(1);
    });
});

describe('phones and a CPU retry that fails too', () => {
    const phone = (extra = {}) => detector({ ...gpuProfile, gpuMemoryBandwidthGBs: 500, browser: { name: 'chrome', os: 'android', mobile: true, crossOriginIsolated: true, memoryReported: true }, ...extra }) as any;

    it('runs GPU-preferring task models on the CPU on a phone, unless WebGPU is asked for', async () => {
        const fake = fakeTransformers();
        const engine: any = createTaskEngine('image-upscale', { model: 'swin2sr-realworld-x4', transformers: fake.module, capabilitiesDetector: phone() });
        await engine.initialize({ dryRun: true });
        expect(engine.getResolvedConfig().device).toBe('wasm');
        expect(engine.getResolvedConfig().routing.reasons.join(' ')).toMatch(/Phone: runs on the CPU/);

        const forced: any = createTaskEngine('image-upscale', { model: 'swin2sr-realworld-x4', transformers: fake.module, capabilitiesDetector: phone(), device: 'webgpu' });
        await forced.initialize({ dryRun: true });
        expect(forced.getResolvedConfig().device).toBe('webgpu');
    });

    it('keeps both reasons when the model fails on WebGPU and again on the CPU', async () => {
        const fake = fakeTransformers();
        const gpuError = 'failed to call OrtRun(). ERROR_CODE: 1, ERROR_MESSAGE: No cached or pending pipeline for deferred dispatch: Conv2dMM';
        fake.responses['automatic-speech-recognition'] = () => { throw new Error(gpuError); };
        const engine: any = createTaskEngine('speech-to-text', { model: 'whisper-small', transformers: fake.module, capabilitiesDetector: gpu() });
        await engine.initialize();
        expect(engine.getResolvedConfig().device).toBe('webgpu');
        await expect(engine.transcribe(new Float32Array(16000))).rejects.toThrow(/^WebGPU failed \(failed to call OrtRun.*and running on the CPU \(WASM\) failed too \(failed to call OrtRun.*Reload the page/);
    });

    it('keeps both reasons when loading fails on WebGPU and again on the CPU', async () => {
        const fake = fakeTransformers();
        fake.module.pipeline.mockImplementationOnce(async () => { throw new Error('WebGPU adapter lost'); });
        fake.module.pipeline.mockImplementationOnce(async () => { throw new Error('wasm out of memory'); });
        const engine: any = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: gpu() });
        await expect(engine.initialize()).rejects.toThrow('WebGPU failed (WebGPU adapter lost) and running on the CPU (WASM) failed too (wasm out of memory)');
    });
});
