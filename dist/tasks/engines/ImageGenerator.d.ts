import { ApiConfig, TaskSelection } from '../deps.js';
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
    pixels?: {
        data: Uint8ClampedArray;
        channels: number;
    };
}
/** Text → image. On-device with Janus-Pro on WebGPU (experimental), or via a cloud API. */
export declare class ImageGenerator extends TaskEngine<'text-to-image'> {
    protected readonly generatorOptions: ImageGeneratorOptions;
    private processor;
    private model;
    private cloud;
    constructor(generatorOptions?: ImageGeneratorOptions);
    protected doInitialize(init: TaskInitializeOptions): Promise<void>;
    private useCloud;
    protected load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void>;
    generate(prompt: string, options?: {
        size?: '256x256' | '512x512' | '1024x1024';
    }): Promise<GeneratedImage>;
    private generateLocally;
    private generateInCloud;
    getResolvedConfig(): TaskResolvedConfig | null;
    protected release(): Promise<void>;
}
