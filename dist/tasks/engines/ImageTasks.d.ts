import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { ImageInput } from '../images.js';
/** Image → short caption. */
export declare class ImageCaptioner extends PipelineTaskEngine<'image-to-text'> {
    constructor(options?: TaskEngineOptions);
    caption(image: ImageInput, options?: {
        maxNewTokens?: number;
    }): Promise<string>;
}
export interface Classification {
    label: string;
    score: number;
}
/** Image → labels (ImageNet classes by default). */
export declare class ImageClassifier extends PipelineTaskEngine<'image-classification'> {
    constructor(options?: TaskEngineOptions);
    classify(image: ImageInput, options?: {
        topK?: number;
    }): Promise<Classification[]>;
}
export interface Detection {
    label: string;
    score: number;
    /** Pixel coordinates. */
    box: {
        xmin: number;
        ymin: number;
        xmax: number;
        ymax: number;
    };
}
/** Image → objects with bounding boxes. */
export declare class ObjectDetector extends PipelineTaskEngine<'object-detection'> {
    constructor(options?: TaskEngineOptions);
    detect(image: ImageInput, options?: {
        threshold?: number;
    }): Promise<Detection[]>;
}
