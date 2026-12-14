import type { TaskSelection } from '../deps.js';
import { TaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { ImageInput, toRawImage } from '../images.js';
import type { TransformersModule } from '../runtime.js';
import { VlmRunner } from './vlm.js';

/** Ask questions about one or more images (SmolVLM by default). */
export class VisionChat extends TaskEngine<'image-text-to-text'> {
    private runner = new VlmRunner();

    constructor(options: TaskEngineOptions = {}) {
        super('image-text-to-text', options);
    }

    protected async load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void> {
        await this.runner.load(t, this.repo(selection), selection, progress);
    }

    async ask(image: ImageInput | ImageInput[], question: string, options: { maxNewTokens?: number } = {}): Promise<string> {
        this.requireReady();
        const list = Array.isArray(image) ? image : [image];
        const images = await Promise.all(list.map(item => toRawImage(this.transformers, item)));
        return this.withWasmFallback(() => this.runner.ask(images, question, options.maxNewTokens));
    }

    /** Shortcut: describe an image in a sentence or two. */
    describe(image: ImageInput): Promise<string> {
        return this.ask(image, 'Describe this image in one or two sentences.');
    }

    protected async release(): Promise<void> {
        await this.runner.dispose();
    }
}
