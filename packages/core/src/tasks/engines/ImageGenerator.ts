import { ApiConfig, TaskSelection, TaskUnsupportedError } from '../deps.js';
import { TaskEngine, TaskEngineOptions, TaskInitializeOptions, TaskResolvedConfig } from '../TaskEngine.js';
import type { TransformersModule } from '../runtime.js';

export interface ImageGeneratorOptions extends TaskEngineOptions {
    /**
     * Cloud fallback (OpenAI-compatible Images API: provider 'openai' or 'custom' with baseUrl).
     * Used when on-device generation is not possible, or always with prefer: 'cloud'.
     */
    apiConfig?: ApiConfig;
    prefer?: 'local' | 'cloud';
    fetcher?: typeof fetch;
}

export interface GeneratedImage {
    source: 'local' | 'cloud';
    width: number;
    height: number;
    /** PNG/JPEG bytes for cloud images; raw pixels (RGB/RGBA) for local ones. */
    toBlob(): Promise<Blob>;
    /** Raw pixels (local images only). */
    pixels?: { data: Uint8ClampedArray; channels: number };
}

const JANUS_DEVICES = {
    prepare_inputs_embeds: 'wasm',
    language_model: 'webgpu',
    lm_head: 'webgpu',
    gen_head: 'webgpu',
    gen_img_embeds: 'webgpu',
    image_decode: 'webgpu',
};

/** Text → image. On-device with Janus-Pro on WebGPU (experimental), or via a cloud API. */
export class ImageGenerator extends TaskEngine<'text-to-image'> {
    private processor: any = null;
    private model: any = null;
    private cloud = false;

    constructor(protected readonly generatorOptions: ImageGeneratorOptions = {}) {
        super('text-to-image', generatorOptions);
    }

    protected async doInitialize(init: TaskInitializeOptions): Promise<void> {
        const { apiConfig, prefer } = this.generatorOptions;
        if (apiConfig && prefer === 'cloud') return this.useCloud();
        try {
            await super.doInitialize(init);
        } catch (error) {
            if (apiConfig && error instanceof TaskUnsupportedError) return this.useCloud();
            throw error;
        }
    }

    private useCloud(): void {
        const api = this.generatorOptions.apiConfig!;
        if (api.provider !== 'openai' && api.provider !== 'custom') {
            throw new Error(`Cloud image generation supports OpenAI-compatible APIs (provider 'openai' or 'custom'), not "${api.provider}"`);
        }
        if (!api.modelName) throw new Error('apiConfig.modelName is required (e.g. the provider\'s image model id)');
        this.cloud = true;
        this.initialized = true;
    }

    protected async load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void> {
        if (!t.MultiModalityCausalLM || !t.AutoProcessor) throw new Error('This transformers.js build has no Janus (MultiModalityCausalLM) support');
        const shared = { revision: selection.model.revision, ...(progress ? { progress_callback: progress } : {}) };
        this.processor = await t.AutoProcessor.from_pretrained(this.repo(selection), shared);
        this.model = await t.MultiModalityCausalLM.from_pretrained(this.repo(selection), {
            ...shared,
            dtype: selection.dtype,
            device: selection.device === 'webgpu' ? JANUS_DEVICES : selection.device,
        });
    }

    async generate(prompt: string, options: { size?: '256x256' | '512x512' | '1024x1024' } = {}): Promise<GeneratedImage> {
        this.requireReady();
        if (!prompt.trim()) throw new Error('Prompt is empty');
        return this.cloud ? this.generateInCloud(prompt, options.size ?? '1024x1024') : this.generateLocally(prompt);
    }

    private async generateLocally(prompt: string): Promise<GeneratedImage> {
        const inputs = await this.processor([{ role: '<|User|>', content: prompt }], { chat_template: 'text_to_image' });
        const tokens = this.processor.num_image_tokens;
        const [image] = await this.model.generate_images({ ...inputs, min_new_tokens: tokens, max_new_tokens: tokens, do_sample: true });
        return {
            source: 'local',
            width: image.width,
            height: image.height,
            pixels: { data: image.data, channels: image.channels },
            toBlob: () => image.toBlob(),
        };
    }

    private async generateInCloud(prompt: string, size: string): Promise<GeneratedImage> {
        const api = this.generatorOptions.apiConfig!;
        const fetcher = this.generatorOptions.fetcher ?? globalThis.fetch.bind(globalThis);
        const base = (api.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '');
        const body: Record<string, unknown> = { model: api.modelName, prompt, n: 1, size };
        // gpt-image models always return base64 and reject response_format.
        if (!/^gpt-image/i.test(api.modelName!)) body.response_format = 'b64_json';
        const response = await fetcher(`${base}/images/generations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.apiKey}` },
            body: JSON.stringify(body),
        });
        if (!response.ok) throw new Error(`Image API error (${response.status}): ${await response.text()}`);
        const item = (await response.json())?.data?.[0];
        let bytes: Uint8Array;
        if (item?.b64_json) bytes = base64ToBytes(item.b64_json);
        else if (item?.url) bytes = new Uint8Array(await (await fetcher(item.url)).arrayBuffer());
        else throw new Error('Image API returned no image');
        const [width, height] = size.split('x').map(Number);
        return { source: 'cloud', width, height, toBlob: async () => new Blob([bytes as BlobPart], { type: 'image/png' }) };
    }

    getResolvedConfig(): TaskResolvedConfig | null {
        if (!this.cloud) return super.getResolvedConfig();
        const api = this.generatorOptions.apiConfig!;
        return {
            task: 'text-to-image', platform: this.platform, tier: 0, tierName: 'cloud',
            model: { id: api.modelName!, name: api.modelName!, repo: '', revision: '', license: 'provider terms', userSelected: true },
            device: 'cloud', dtype: null, downloadMB: 0, estimatedMemoryGB: 0,
            warnings: ['Images are generated by a cloud API: prompts leave the device.'],
            routing: { reasons: ['on-device generation unavailable or cloud preferred'], candidates: [] },
            state: { isInitialized: this.initialized },
        };
    }

    protected async release(): Promise<void> {
        await this.model?.dispose?.();
        this.model = null;
        this.processor = null;
        this.cloud = false;
    }
}

function base64ToBytes(b64: string): Uint8Array {
    const g = globalThis as any;
    if (g.Buffer) return new Uint8Array(g.Buffer.from(b64, 'base64'));
    const binary = g.atob(b64);
    return Uint8Array.from(binary, (c: string) => c.charCodeAt(0));
}
