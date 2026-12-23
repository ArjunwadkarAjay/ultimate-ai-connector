import { PipelineTaskEngine } from '../TaskEngine.js';
import { toRawImage } from '../images.js';
/** Image → short caption. */
export class ImageCaptioner extends PipelineTaskEngine {
    constructor(options = {}) {
        super('image-to-text', options);
    }
    async caption(image, options = {}) {
        this.requireReady();
        const output = await this.runPipe(await toRawImage(this.transformers, image), { max_new_tokens: options.maxNewTokens ?? 40 });
        return String(output?.[0]?.generated_text ?? '').trim();
    }
}
/** Image → labels (ImageNet classes by default). */
export class ImageClassifier extends PipelineTaskEngine {
    constructor(options = {}) {
        super('image-classification', options);
    }
    async classify(image, options = {}) {
        this.requireReady();
        const output = await this.runPipe(await toRawImage(this.transformers, image), { top_k: options.topK ?? 5 });
        return output.map((o) => ({ label: o.label, score: o.score }));
    }
}
/** Image → objects with bounding boxes. */
export class ObjectDetector extends PipelineTaskEngine {
    constructor(options = {}) {
        super('object-detection', options);
    }
    async detect(image, options = {}) {
        this.requireReady();
        const output = await this.runPipe(await toRawImage(this.transformers, image), { threshold: options.threshold ?? 0.5, percentage: false });
        return output.map((o) => ({ label: o.label, score: o.score, box: o.box }));
    }
}
//# sourceMappingURL=ImageTasks.js.map