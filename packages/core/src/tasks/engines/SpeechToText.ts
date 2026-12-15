import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { AudioInput, toSamples } from '../audio.js';

export interface TranscribeOptions {
    /** Source language, e.g. 'english', 'french' (Whisper auto-detects when omitted). */
    language?: string;
    /** Translate to English instead of transcribing (Whisper only). */
    translate?: boolean;
    /** Return segment ('true') or word ('word') timestamps. */
    timestamps?: boolean | 'word';
}

export interface Transcription {
    text: string;
    chunks?: Array<{ text: string; timestamp: [number, number | null] }>;
    durationSeconds: number;
}

const SAMPLE_RATE = 16000;

/** Speech → text (Whisper / Moonshine). */
export class SpeechToText extends PipelineTaskEngine<'speech-to-text'> {
    constructor(options: TaskEngineOptions = {}) {
        super('speech-to-text', options);
    }

    async transcribe(audio: AudioInput, options: TranscribeOptions = {}): Promise<Transcription> {
        this.requireReady();
        const samples = await toSamples(audio, SAMPLE_RATE);
        const durationSeconds = samples.length / SAMPLE_RATE;
        const whisper = /whisper/i.test(this.requireSelection().model.repo);
        const kwargs: Record<string, unknown> = {};
        if (whisper) {
            if (options.language) kwargs.language = options.language;
            kwargs.task = options.translate ? 'translate' : 'transcribe';
            // Whisper sees 30s windows; longer audio is chunked with overlap.
            if (durationSeconds > 30) {
                kwargs.chunk_length_s = 30;
                kwargs.stride_length_s = 5;
            }
        }
        if (options.timestamps) kwargs.return_timestamps = options.timestamps;
        const output = await this.runPipe(samples, kwargs);
        const result = Array.isArray(output) ? output[0] : output;
        return { text: String(result?.text ?? '').trim(), chunks: result?.chunks, durationSeconds };
    }
}
