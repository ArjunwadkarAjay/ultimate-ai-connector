import { TaskEngine } from '../TaskEngine.js';
import { toRawImage } from '../images.js';
import { VlmRunner } from './vlm.js';
/** Video → text by sampling frames and describing them. */
export class VideoToText extends TaskEngine {
    runner = null;
    captioner = null;
    constructor(options = {}) {
        super('video-to-text', options);
    }
    async load(t, selection, progress) {
        if (selection.model.runtime === 'vlm') {
            this.runner = new VlmRunner();
            await this.runner.load(t, this.repo(selection), selection, progress);
        }
        else {
            this.captioner = await t.pipeline(selection.model.pipelineTask ?? 'image-to-text', this.repo(selection), this.pretrained(selection, progress));
        }
    }
    async describe(video, options = {}) {
        this.requireReady();
        const count = Math.max(1, options.frames ?? 4);
        const frames = await this.sampleFrames(video, count);
        const prompt = options.prompt ?? 'Describe what is happening in this frame in one sentence.';
        const described = [];
        for (const frame of frames) {
            const text = await this.withWasmFallback(async () => this.runner
                ? this.runner.ask([frame.image], prompt, 64)
                : String((await this.captioner(frame.image, { max_new_tokens: 40 }))?.[0]?.generated_text ?? '').trim());
            described.push({ timestamp: Math.round(frame.timestamp * 10) / 10, text });
        }
        let text = described.map(f => `[${f.timestamp}s] ${f.text}`).join('\n');
        if (this.runner && (options.summary ?? true) && frames.length > 1) {
            text = await this.withWasmFallback(() => this.runner.ask(frames.map(f => f.image), 'These are frames from one video, in order. Describe what happens in the video.', 160));
        }
        return { frames: described, text };
    }
    async sampleFrames(video, count) {
        const t = this.transformers;
        if (Array.isArray(video)) {
            const picked = video.length <= count ? video : Array.from({ length: count }, (_, i) => video[Math.floor((i * video.length) / count)]);
            return Promise.all(picked.map(async (frame, i) => {
                const isWrapped = typeof frame === 'object' && frame !== null && 'image' in frame;
                const image = await toRawImage(t, isWrapped ? frame.image : frame);
                return { image, timestamp: isWrapped ? frame.timestamp ?? i : i };
            }));
        }
        if (this.platform === 'node') {
            throw new Error('In Node.js pass an array of frames (e.g. extracted with `ffmpeg -i in.mp4 -vf fps=1 frame%03d.png`).');
        }
        if (typeof t.load_video !== 'function')
            throw new Error('This transformers.js build cannot decode video; pass an array of frames instead.');
        const decoded = await t.load_video(video, { num_frames: count });
        return decoded.frames.map((frame) => ({ image: frame.image, timestamp: frame.timestamp }));
    }
    async release() {
        await this.runner?.dispose();
        await this.captioner?.dispose?.();
        this.runner = null;
        this.captioner = null;
    }
}
//# sourceMappingURL=VideoToText.js.map