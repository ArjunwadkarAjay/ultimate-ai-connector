import { PipelineTaskEngine } from '../TaskEngine.js';
import { toSamples } from '../audio.js';
const SAMPLE_RATE = 16000;
/** Speech → text (Whisper / Moonshine). */
export class SpeechToText extends PipelineTaskEngine {
    constructor(options = {}) {
        super('speech-to-text', options);
    }
    async transcribe(audio, options = {}) {
        this.requireReady();
        const samples = await toSamples(audio, SAMPLE_RATE);
        const durationSeconds = samples.length / SAMPLE_RATE;
        const whisper = /whisper/i.test(this.requireSelection().model.repo);
        const kwargs = {};
        if (whisper) {
            if (options.language)
                kwargs.language = options.language;
            kwargs.task = options.translate ? 'translate' : 'transcribe';
            // Whisper sees 30s windows; longer audio is chunked with overlap.
            if (durationSeconds > 30) {
                kwargs.chunk_length_s = 30;
                kwargs.stride_length_s = 5;
            }
        }
        if (options.timestamps)
            kwargs.return_timestamps = options.timestamps;
        const output = await this.runPipe(samples, kwargs);
        const result = Array.isArray(output) ? output[0] : output;
        return { text: String(result?.text ?? '').trim(), chunks: result?.chunks, durationSeconds };
    }
}
//# sourceMappingURL=SpeechToText.js.map