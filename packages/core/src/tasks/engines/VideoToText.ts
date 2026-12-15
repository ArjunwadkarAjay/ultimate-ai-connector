import type { TaskSelection } from '../deps.js';
import { TaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { ImageInput, toRawImage } from '../images.js';
import type { TransformersModule } from '../runtime.js';
import { VlmRunner } from './vlm.js';

/**
 * Video input:
 *  - Browser: a URL, Blob/File or <video> element (frames are sampled with transformers.js `load_video`)
 *  - Node: an array of frames you extracted (e.g. with ffmpeg): images, or `{ image, timestamp }`
 */
export type VideoInput = string | Blob | object | Array<ImageInput | { image: ImageInput; timestamp?: number }>;

export interface VideoDescription {
    frames: Array<{ timestamp: number; text: string }>;
    /** Overall description (from the vision-language model when available, else the joined captions). */
    text: string;
}

/** Video → text by sampling frames and describing them. */
export class VideoToText extends TaskEngine<'video-to-text'> {
    private runner: VlmRunner | null = null;
    private captioner: any = null;

    constructor(options: TaskEngineOptions = {}) {
        super('video-to-text', options);
    }

    protected async load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void> {
        if (selection.model.runtime === 'vlm') {
            this.runner = new VlmRunner();
            await this.runner.load(t, this.repo(selection), selection, progress);
        } else {
            this.captioner = await t.pipeline(selection.model.pipelineTask ?? 'image-to-text', this.repo(selection), this.pretrained(selection, progress));
        }
    }

    async describe(video: VideoInput, options: { frames?: number; prompt?: string; summary?: boolean } = {}): Promise<VideoDescription> {
        this.requireReady();
        const count = Math.max(1, options.frames ?? 4);
        const frames = await this.sampleFrames(video, count);
        const prompt = options.prompt ?? 'Describe what is happening in this frame in one sentence.';

        const described: VideoDescription['frames'] = [];
        for (const frame of frames) {
            const text = await this.withWasmFallback(async () => this.runner
                ? this.runner.ask([frame.image], prompt, 64)
                : String((await this.captioner(frame.image, { max_new_tokens: 40 }))?.[0]?.generated_text ?? '').trim());
            described.push({ timestamp: Math.round(frame.timestamp * 10) / 10, text });
        }

        let text = described.map(f => `[${f.timestamp}s] ${f.text}`).join('\n');
        if (this.runner && (options.summary ?? true) && frames.length > 1) {
            text = await this.withWasmFallback(() => this.runner!.ask(frames.map(f => f.image), 'These are frames from one video, in order. Describe what happens in the video.', 160));
        }
        return { frames: described, text };
    }

    private async sampleFrames(video: VideoInput, count: number): Promise<Array<{ image: any; timestamp: number }>> {
        const t = this.transformers;
        if (Array.isArray(video)) {
            const picked = video.length <= count ? video : Array.from({ length: count }, (_, i) => video[Math.floor((i * video.length) / count)]);
            return Promise.all(picked.map(async (frame, i) => {
                const isWrapped = typeof frame === 'object' && frame !== null && 'image' in (frame as object);
                const image = await toRawImage(t, isWrapped ? (frame as { image: ImageInput }).image : (frame as ImageInput));
                return { image, timestamp: isWrapped ? (frame as { timestamp?: number }).timestamp ?? i : i };
            }));
        }
        if (this.platform === 'node') {
            throw new Error('In Node.js pass an array of frames (e.g. extracted with `ffmpeg -i in.mp4 -vf fps=1 frame%03d.png`).');
        }
        if (typeof t.load_video !== 'function') throw new Error('This transformers.js build cannot decode video; pass an array of frames instead.');
        const decoded = await t.load_video(video, { num_frames: count });
        return decoded.frames.map((frame: any) => ({ image: frame.image, timestamp: frame.timestamp }));
    }

    protected async release(): Promise<void> {
        await this.runner?.dispose();
        await this.captioner?.dispose?.();
        this.runner = null;
        this.captioner = null;
    }
}
