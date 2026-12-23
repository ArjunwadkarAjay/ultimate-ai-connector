import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { AudioInput } from '../audio.js';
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
    chunks?: Array<{
        text: string;
        timestamp: [number, number | null];
    }>;
    durationSeconds: number;
}
/** Speech → text (Whisper / Moonshine). */
export declare class SpeechToText extends PipelineTaskEngine<'speech-to-text'> {
    constructor(options?: TaskEngineOptions);
    transcribe(audio: AudioInput, options?: TranscribeOptions): Promise<Transcription>;
}
