import type { TaskSelection } from '../deps.js';
import { TaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { ImageInput } from '../images.js';
import type { TransformersModule } from '../runtime.js';
/** Ask questions about one or more images (SmolVLM by default). */
export declare class VisionChat extends TaskEngine<'image-text-to-text'> {
    private runner;
    constructor(options?: TaskEngineOptions);
    protected load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void>;
    ask(image: ImageInput | ImageInput[], question: string, options?: {
        maxNewTokens?: number;
    }): Promise<string>;
    /** Shortcut: describe an image in a sentence or two. */
    describe(image: ImageInput): Promise<string>;
    protected release(): Promise<void>;
}
