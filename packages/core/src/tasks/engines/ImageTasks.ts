import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { ImageInput, toRawImage } from '../images.js';

/** Image → short caption. */
export class ImageCaptioner extends PipelineTaskEngine<'image-to-text'> {
    constructor(options: TaskEngineOptions = {}) {
        super('image-to-text', options);
    }

    async caption(image: ImageInput, options: { maxNewTokens?: number } = {}): Promise<string> {
        this.requireReady();
        const output = await this.runPipe(await toRawImage(this.transformers, image), { max_new_tokens: options.maxNewTokens ?? 40 });
        return String(output?.[0]?.generated_text ?? '').trim();
    }
}

export interface Classification {
    label: string;
    score: number;
}

/** Image → labels (ImageNet classes by default). */
export class ImageClassifier extends PipelineTaskEngine<'image-classification'> {
    constructor(options: TaskEngineOptions = {}) {
        super('image-classification', options);
    }

    async classify(image: ImageInput, options: { topK?: number } = {}): Promise<Classification[]> {
        this.requireReady();
        const output = await this.runPipe(await toRawImage(this.transformers, image), { top_k: options.topK ?? 5 });
        return output.map((o: Classification) => ({ label: o.label, score: o.score }));
    }
}

export interface Detection {
    label: string;
    score: number;
    /** Pixel coordinates. */
    box: { xmin: number; ymin: number; xmax: number; ymax: number };
}

/** Image → objects with bounding boxes. */
export class ObjectDetector extends PipelineTaskEngine<'object-detection'> {
    constructor(options: TaskEngineOptions = {}) {
        super('object-detection', options);
    }

    async detect(image: ImageInput, options: { threshold?: number } = {}): Promise<Detection[]> {
        this.requireReady();
        const output = await this.runPipe(await toRawImage(this.transformers, image), { threshold: options.threshold ?? 0.5, percentage: false });
        return output.map((o: Detection) => ({ label: o.label, score: o.score, box: o.box }));
    }
}
