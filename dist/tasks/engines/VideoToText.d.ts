import type { TaskSelection } from '../deps.js';
import { TaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { ImageInput } from '../images.js';
import type { TransformersModule } from '../runtime.js';
/**
 * Video input:
 *  - Browser: a URL, Blob/File or <video> element (frames are sampled with transformers.js `load_video`)
 *  - Node: an array of frames you extracted (e.g. with ffmpeg): images, or `{ image, timestamp }`
 */
export type VideoInput = string | Blob | object | Array<ImageInput | {
    image: ImageInput;
    timestamp?: number;
}>;
export interface VideoDescription {
    frames: Array<{
        timestamp: number;
        text: string;
    }>;
    /** Overall description (from the vision-language model when available, else the joined captions). */
    text: string;
}
/** Video → text by sampling frames and describing them. */
export declare class VideoToText extends TaskEngine<'video-to-text'> {
    private runner;
    private captioner;
    constructor(options?: TaskEngineOptions);
    protected load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void>;
    describe(video: VideoInput, options?: {
        frames?: number;
        prompt?: string;
        summary?: boolean;
    }): Promise<VideoDescription>;
    private sampleFrames;
    protected release(): Promise<void>;
}
