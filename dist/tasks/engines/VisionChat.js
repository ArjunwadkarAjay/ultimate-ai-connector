import { TaskEngine } from '../TaskEngine.js';
import { toRawImage } from '../images.js';
import { VlmRunner } from './vlm.js';
/** Ask questions about one or more images (SmolVLM by default). */
export class VisionChat extends TaskEngine {
    runner = new VlmRunner();
    constructor(options = {}) {
        super('image-text-to-text', options);
    }
    async load(t, selection, progress) {
        await this.runner.load(t, this.repo(selection), selection, progress);
    }
    async ask(image, question, options = {}) {
        this.requireReady();
        const list = Array.isArray(image) ? image : [image];
        const images = await Promise.all(list.map(item => toRawImage(this.transformers, item)));
        return this.withWasmFallback(() => this.runner.ask(images, question, options.maxNewTokens));
    }
    /** Shortcut: describe an image in a sentence or two. */
    describe(image) {
        return this.ask(image, 'Describe this image in one or two sentences.');
    }
    async release() {
        await this.runner.dispose();
    }
}
//# sourceMappingURL=VisionChat.js.map