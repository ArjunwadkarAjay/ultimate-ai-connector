import type { TaskSelection } from '../deps.js';
import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import type { TransformersModule } from '../runtime.js';
export interface SpeakOptions {
    /** Voice / speaker embeddings (URL or Float32Array), when the model uses them. */
    speakerEmbeddings?: string | Float32Array;
    /** Speaking speed (models that support it). */
    speed?: number;
}
export interface SpeechAudio {
    samples: Float32Array;
    sampleRate: number;
    durationSeconds: number;
    /** 16-bit PCM WAV bytes (save to a file or upload). */
    toWav(): Uint8Array;
    /** WAV Blob for <audio src=URL.createObjectURL(...)>. */
    toBlob(): Blob;
}
/** Text → speech (SpeechT5, Supertonic, or any transformers.js text-to-speech model). */
export declare class TextToSpeech extends PipelineTaskEngine<'text-to-speech'> {
    private vocoder;
    private speakerCache;
    private lib;
    constructor(options?: TaskEngineOptions);
    protected load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void>;
    protected release(): Promise<void>;
    private speakerEmbeddings;
    /** One chunk with SpeechT5: tokens → spectrogram → vocoder waveform. */
    private speecht5;
    speak(text: string, options?: SpeakOptions): Promise<SpeechAudio>;
}
