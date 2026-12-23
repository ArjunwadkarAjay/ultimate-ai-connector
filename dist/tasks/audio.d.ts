/** Audio helpers that work identically in browsers and Node (no Web Audio needed for WAV). */
export interface PcmAudio {
    samples: Float32Array;
    sampleRate: number;
}
/**
 * Accepted audio inputs:
 *  - Float32Array: mono samples at 16kHz
 *  - { samples, sampleRate }: mono samples at any rate (resampled)
 *  - ArrayBuffer / Uint8Array / Blob: an encoded file (WAV everywhere; MP3/OGG/WebM in browsers)
 *  - string / URL: a URL (browser + Node) or a file path (Node), same formats as above
 */
export type AudioInput = Float32Array | PcmAudio | ArrayBuffer | Uint8Array | Blob | string | URL;
export declare function isWav(bytes: Uint8Array): boolean;
/** Decode PCM WAV (8/16/24/32-bit integer or 32/64-bit float) to mono float samples. */
export declare function decodeWav(input: ArrayBuffer | Uint8Array): PcmAudio;
/** Encode mono float samples as 16-bit PCM WAV. */
export declare function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array;
/** Linear-interpolation resampling (good enough for speech recognition). */
export declare function resample(samples: Float32Array, from: number, to: number): Float32Array;
/** Normalise any AudioInput to mono samples at `targetRate`. */
export declare function toSamples(input: AudioInput, targetRate?: number): Promise<Float32Array>;
/** Split long text into sentence-sized pieces (TTS models have short input limits). */
export declare function splitSentences(text: string, maxChars?: number): string[];
