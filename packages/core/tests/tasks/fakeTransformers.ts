import { vi } from 'vitest';
import type { DeviceProfile } from '@ultimate-ai-connector/core';

export class FakeRawImage {
    constructor(public data: Uint8ClampedArray, public width: number, public height: number, public channels: number) {}
    static read = vi.fn(async (input: unknown) => Object.assign(new FakeRawImage(new Uint8ClampedArray(12), 2, 2, 3), { source: input }));
    static fromCanvas = vi.fn((canvas: unknown) => Object.assign(new FakeRawImage(new Uint8ClampedArray(16), 2, 2, 4), { source: canvas }));
    async toBlob() {
        return new Blob(['png-bytes'], { type: 'image/png' });
    }
}

export function fakeTransformers() {
    const pipelines: Array<{ task: string; repo: string; options: any; fn: any; env: Record<string, unknown> }> = [];
    const responses: Record<string, (input: any, kwargs: any) => any> = {
        'automatic-speech-recognition': (_input, kwargs) => ({ text: ' hello world ', ...(kwargs?.return_timestamps ? { chunks: [{ text: 'hello world', timestamp: [0, 1] }] } : {}) }),
        'text-to-speech': () => ({ audio: new Float32Array(1600).fill(0.25), sampling_rate: 16000 }),
        'feature-extraction': (input: string[]) => ({
            tolist: () => input.map(text => (text.includes('cat') ? [1, 0] : text.includes('dog') ? [0.8, 0.6] : [0, 1])),
        }),
        'image-to-text': () => [{ generated_text: ' a cat on a sofa ' }],
        'image-classification': () => [{ label: 'tabby cat', score: 0.9 }, { label: 'tiger cat', score: 0.05 }],
        'object-detection': () => [{ label: 'cat', score: 0.95, box: { xmin: 1, ymin: 2, xmax: 3, ymax: 4 } }],
    };
    const processor = Object.assign(
        vi.fn(async (_prompt: string, images: unknown[]) => ({ input_ids: { dims: [1, 10] }, images })),
        {
            apply_chat_template: vi.fn(() => 'PROMPT'),
            batch_decode: vi.fn(() => [' a person waves ']),
            num_image_tokens: 576,
        },
    );
    const vlmModel = {
        generate: vi.fn(async () => ({ slice: vi.fn(() => 'generated-tokens') })),
        dispose: vi.fn(),
    };
    const janusModel = {
        generate_images: vi.fn(async () => [new FakeRawImage(new Uint8ClampedArray(384 * 384 * 3), 384, 384, 3)]),
        dispose: vi.fn(),
    };
    const module = {
        env: {} as Record<string, unknown>,
        RawImage: FakeRawImage,
        pipeline: vi.fn(async (task: string, repo: string, options: any) => {
            const fn = Object.assign(vi.fn(async (input: any, kwargs: any) => responses[task](input, kwargs)), { dispose: vi.fn() });
            pipelines.push({ task, repo, options, fn, env: { ...module.env } });
            return fn;
        }),
        AutoProcessor: { from_pretrained: vi.fn(async () => processor) },
        AutoModelForVision2Seq: { from_pretrained: vi.fn(async () => vlmModel) },
        MultiModalityCausalLM: { from_pretrained: vi.fn(async () => janusModel) },
        load_video: vi.fn(async (_src: unknown, { num_frames }: { num_frames: number }) => ({
            frames: Array.from({ length: num_frames }, (_, i) => ({ image: new FakeRawImage(new Uint8ClampedArray(12), 2, 2, 3), timestamp: i * 2.5 })),
            duration: num_frames * 2.5,
        })),
    };
    return { module, pipelines, processor, vlmModel, janusModel, responses };
}

export function detector(profile: Partial<DeviceProfile> = {}) {
    const full: DeviceProfile = {
        memoryGB: 8,
        logicalCores: 8,
        capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true },
        ...profile,
    };
    return { getProfile: vi.fn(async () => full), canRunWebGPU: async () => full.capabilities.hasWebGPU, getRecommendedThreadCount: () => 4, hasSufficientMemory: async () => true };
}

export const gpuProfile: Partial<DeviceProfile> = {
    memoryGB: 8,
    capabilities: { hasWebGPU: true, hasWasmSIMD: true, hasSharedArrayBuffer: true, webgpuFeatures: ['shader-f16'] },
    gpuMemoryBandwidthGBs: 300,
    gpu: { isFallbackAdapter: false, hasF16: true, description: 'Test GPU' },
};
