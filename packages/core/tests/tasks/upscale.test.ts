import { describe, expect, it, vi } from 'vitest';
import { TaskRouter } from '@ultimate-ai-connector/core';
import { createTaskEngine, cropRgb, pasteRgb, planTiles } from '../../src/tasks/index.js';
import { detector, FakeRawImage, fakeTransformers, gpuProfile } from './fakeTransformers.js';

/** Fake model: exact nearest-neighbour ×scale upscaling, so the correct stitched result is known. */
function nearest(data: Uint8ClampedArray, width: number, height: number, scale: number) {
    const out = new Uint8ClampedArray(width * scale * height * scale * 3);
    for (let y = 0; y < height * scale; y++) {
        for (let x = 0; x < width * scale; x++) {
            const from = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 3;
            out.set(data.subarray(from, from + 3), (y * width * scale + x) * 3);
        }
    }
    return out;
}

class RgbImage extends FakeRawImage {
    rgb() {
        return this;
    }
}

function setup(scale = 2) {
    const fake = fakeTransformers();
    (fake.module as any).RawImage = RgbImage;
    fake.responses['image-to-image'] = (input: RgbImage) =>
        new RgbImage(nearest(input.data, input.width, input.height, scale), input.width * scale, input.height * scale, 3);
    return fake;
}

function testImage(width: number, height: number) {
    const data = new Uint8ClampedArray(width * height * 3);
    for (let i = 0; i < data.length; i++) data[i] = (i * 37) % 251;
    return new RgbImage(data, width, height, 3);
}

describe('tile planning', () => {
    it('covers every pixel exactly once and stays inside the image', () => {
        for (const [w, h, tile, overlap] of [[500, 300, 192, 16], [64, 64, 192, 16], [193, 161, 64, 8], [1, 1, 32, 4]]) {
            const plans = planTiles(w, h, tile, overlap);
            const hits = new Uint8Array(w * h);
            for (const p of plans) {
                expect(p.input.x).toBeGreaterThanOrEqual(0);
                expect(p.input.x + p.input.width).toBeLessThanOrEqual(w);
                expect(p.input.width).toBeLessThanOrEqual(tile);
                expect(p.keep.x).toBeGreaterThanOrEqual(p.input.x);
                for (let y = p.keep.y; y < p.keep.y + p.keep.height; y++) for (let x = p.keep.x; x < p.keep.x + p.keep.width; x++) hits[y * w + x]++;
            }
            expect(hits.every(n => n === 1)).toBe(true);
        }
        expect(() => planTiles(10, 10, 32, 16)).toThrow(/larger than twice the overlap/);
    });

    it('crops and pastes without shifting pixels', () => {
        const img = testImage(10, 6);
        const plan = { input: { x: 2, y: 1, width: 5, height: 4 }, keep: { x: 3, y: 2, width: 3, height: 2 } };
        const tile = cropRgb(img.data, 10, plan.input);
        expect(Array.from(tile.subarray(0, 3))).toEqual(Array.from(img.data.subarray((1 * 10 + 2) * 3, (1 * 10 + 2) * 3 + 3)));
        const out = new Uint8ClampedArray(10 * 6 * 3);
        pasteRgb(out, 10, tile, 5, plan, 1);
        expect(Array.from(out.subarray((2 * 10 + 3) * 3, (2 * 10 + 6) * 3))).toEqual(Array.from(img.data.subarray((2 * 10 + 3) * 3, (2 * 10 + 6) * 3)));
    });
});

describe('ImageUpscaler', () => {
    it.each([[2, 192, 16], [2, 40, 6], [4, 33, 8]])('×%i with %ipx tiles stitches seamlessly', async (scale, tileSize, overlap) => {
        const fake = setup(scale);
        const engine = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: detector() as any });
        await engine.initialize();
        const img = testImage(97, 61);
        const progress = vi.fn();
        const result = await engine.upscale(img, { tileSize, overlap, onProgress: progress });
        expect(result).toMatchObject({ width: 97 * scale, height: 61 * scale, scale });
        expect(result.data).toEqual(nearest(img.data, 97, 61, scale));
        expect(progress).toHaveBeenLastCalledWith(planTiles(97, 61, tileSize, overlap).length, planTiles(97, 61, tileSize, overlap).length);
        expect((await result.toBlob()).type).toBe('image/png');
    });

    it('picks the model for the device and reports its scale', async () => {
        const fake = setup();
        const small = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: detector({ memoryGB: 2 }) as any });
        await small.initialize();
        expect(small.getResolvedConfig()!.model.id).toBe('swin2sr-lightweight-x2');
        expect(small.scale).toBe(2);
        expect(fake.pipelines[0]).toMatchObject({ task: 'image-to-image', repo: 'Xenova/swin2SR-lightweight-x2-64', options: { device: 'wasm' } });

        const strong = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: detector({ ...gpuProfile, gpuMemoryBandwidthGBs: 500 }) as any });
        await strong.initialize({ dryRun: true });
        expect(strong.getResolvedConfig()).toMatchObject({ model: { id: 'swin2sr-realworld-x4', license: 'apache-2.0' }, device: 'webgpu' });
        // CPU-only browsers get the lightweight model (classical ×2 took 240 s per photo on WASM); Node's native CPU runtime is fast enough for it.
        const cpuOnly = { memoryGB: 8, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } };
        expect(TaskRouter.select('image-upscale', cpuOnly).model.id).toBe('swin2sr-lightweight-x2');
        expect(TaskRouter.select('image-upscale', cpuOnly, { platform: 'node' }).model.id).toBe('swin2sr-realworld-x4'); // 8GB Node = tier 3; ~67 s per photo natively
    });

    it('refuses images above the pixel limit and needs initialize()', async () => {
        const fake = setup();
        const engine = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: detector() as any });
        await expect(engine.upscale(testImage(2, 2))).rejects.toThrow(/not initialized/);
        await engine.initialize();
        await expect(engine.upscale(testImage(100, 100), { maxInputPixels: 5000 })).rejects.toThrow(/100×100; the limit is 5000 pixels/);
    });

    it('accepts array results from the pipeline', async () => {
        const fake = setup();
        const single = fake.responses['image-to-image'];
        fake.responses['image-to-image'] = (input: any) => [single(input, undefined)];
        const engine = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: detector() as any });
        await engine.initialize();
        expect((await engine.upscale(testImage(8, 8))).width).toBe(16);
    });
});

describe('WebGPU failures fall back to the CPU (Safari reports WebGPU but cannot run the model)', () => {
    const gpu = () => detector({ ...gpuProfile, gpuMemoryBandwidthGBs: 500 }) as any;

    it('reloads on WASM when loading on WebGPU throws', async () => {
        const fake = setup();
        const real = fake.module.pipeline.getMockImplementation()!;
        fake.module.pipeline.mockImplementationOnce(async () => { throw new Error('WebGPU adapter lost'); });
        fake.module.pipeline.mockImplementation(real);
        const engine = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: gpu() });
        await engine.initialize();
        expect((engine as any).selection.device).toBe('wasm');
        expect((engine as any).selection.warnings.join(' ')).toMatch(/WebGPU failed.*CPU \(WASM\)/);
        expect(fake.module.pipeline).toHaveBeenCalledTimes(2);
        const out = await engine.upscale(testImage(8, 8), { maxInputPixels: 1000 });
        expect(out.width).toBe(16);
    });

    it('reloads on WASM when running a tile on WebGPU throws, then continues', async () => {
        const fake = setup();
        const nearestResponse = fake.responses['image-to-image'];
        let first = true;
        fake.responses['image-to-image'] = (input: any, kwargs: any) => {
            if (first) { first = false; throw new Error('Failed to run JSEP kernel'); }
            return nearestResponse(input, kwargs);
        };
        const engine = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: gpu() });
        await engine.initialize();
        expect((engine as any).selection.device).toBe('webgpu');
        const out = await engine.upscale(testImage(8, 8), { maxInputPixels: 1000 });
        expect(out.width).toBe(16);
        expect((engine as any).selection.device).toBe('wasm');
    });

    it('re-plans for the CPU like a device without WebGPU: a lighter model, unless the caller chose one', async () => {
        const auto = setup();
        auto.module.pipeline.mockImplementationOnce(async () => { throw new Error('WebGPU adapter lost'); });
        const engine = createTaskEngine('image-upscale', { transformers: auto.module, capabilitiesDetector: gpu() });
        await engine.initialize({ dryRun: true });
        expect(engine.getResolvedConfig()!.model.id).toBe('swin2sr-realworld-x4');
        await engine.initialize();
        expect(engine.getResolvedConfig()).toMatchObject({ model: { id: 'swin2sr-lightweight-x2' }, device: 'wasm' });
        expect(engine.getResolvedConfig()!.warnings.join(' ')).toMatch(/switched to Swin2SR Lightweight/);

        const chosen = setup();
        chosen.module.pipeline.mockImplementationOnce(async () => { throw new Error('WebGPU adapter lost'); });
        const explicit = createTaskEngine('image-upscale', { transformers: chosen.module, capabilitiesDetector: gpu(), model: 'swin2sr-realworld-x4' });
        await explicit.initialize();
        expect(explicit.getResolvedConfig()).toMatchObject({ model: { id: 'swin2sr-realworld-x4' }, device: 'wasm' });
    });

    it('does not hide the error when the caller forced WebGPU', async () => {
        const fake = setup();
        fake.module.pipeline.mockImplementationOnce(async () => { throw new Error('WebGPU adapter lost'); });
        const engine = createTaskEngine('image-upscale', { transformers: fake.module, capabilitiesDetector: gpu(), device: 'webgpu' });
        await expect(engine.initialize()).rejects.toThrow('WebGPU adapter lost');
    });
});
