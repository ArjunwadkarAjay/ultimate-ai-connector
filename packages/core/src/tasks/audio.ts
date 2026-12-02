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

export function isWav(bytes: Uint8Array): boolean {
    return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WAVE';
}

/** Decode PCM WAV (8/16/24/32-bit integer or 32/64-bit float) to mono float samples. */
export function decodeWav(input: ArrayBuffer | Uint8Array): PcmAudio {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (!isWav(bytes)) throw new Error('Not a WAV file (expected a RIFF/WAVE header)');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 12;
    let format = 0;
    let channels = 0;
    let sampleRate = 0;
    let bits = 0;
    let dataOffset = -1;
    let dataLength = 0;
    while (offset + 8 <= bytes.length) {
        const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
        const size = view.getUint32(offset + 4, true);
        const body = offset + 8;
        if (id === 'fmt ') {
            format = view.getUint16(body, true);
            channels = view.getUint16(body + 2, true);
            sampleRate = view.getUint32(body + 4, true);
            bits = view.getUint16(body + 14, true);
            if (format === 0xfffe && size >= 26) format = view.getUint16(body + 24, true); // WAVE_FORMAT_EXTENSIBLE
        } else if (id === 'data') {
            dataOffset = body;
            dataLength = Math.min(size, bytes.length - body);
            break;
        }
        offset = body + size + (size % 2);
    }
    if (dataOffset < 0 || !channels || !sampleRate) throw new Error('WAV file has no fmt or data chunk');
    if (format !== 1 && format !== 3) throw new Error(`Unsupported WAV encoding (format ${format}); use PCM or float`);

    const bytesPerSample = bits / 8;
    const frames = Math.floor(dataLength / (bytesPerSample * channels));
    const samples = new Float32Array(frames);
    const read = (pos: number): number => {
        if (format === 3) return bits === 64 ? view.getFloat64(pos, true) : view.getFloat32(pos, true);
        switch (bits) {
            case 8: return (view.getUint8(pos) - 128) / 128;
            case 16: return view.getInt16(pos, true) / 32768;
            case 24: {
                const value = view.getUint8(pos) | (view.getUint8(pos + 1) << 8) | (view.getInt8(pos + 2) << 16);
                return value / 8388608;
            }
            case 32: return view.getInt32(pos, true) / 2147483648;
            default: throw new Error(`Unsupported WAV bit depth: ${bits}`);
        }
    };
    for (let frame = 0; frame < frames; frame++) {
        let sum = 0;
        for (let channel = 0; channel < channels; channel++) sum += read(dataOffset + (frame * channels + channel) * bytesPerSample);
        samples[frame] = sum / channels;
    }
    return { samples, sampleRate };
}

/** Encode mono float samples as 16-bit PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const write = (pos: number, text: string) => [...text].forEach((ch, i) => view.setUint8(pos + i, ch.charCodeAt(0)));
    write(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true);
    }
    return new Uint8Array(buffer);
}

/** Linear-interpolation resampling (good enough for speech recognition). */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
    if (from === to || samples.length === 0) return samples;
    const length = Math.max(1, Math.round((samples.length * to) / from));
    const out = new Float32Array(length);
    const step = from / to;
    for (let i = 0; i < length; i++) {
        const pos = i * step;
        const left = Math.floor(pos);
        const right = Math.min(left + 1, samples.length - 1);
        const frac = pos - left;
        out[i] = samples[Math.min(left, samples.length - 1)] * (1 - frac) + samples[right] * frac;
    }
    return out;
}

/** Normalise any AudioInput to mono samples at `targetRate`. */
export async function toSamples(input: AudioInput, targetRate = 16000): Promise<Float32Array> {
    if (input instanceof Float32Array) return input;
    if (isPcm(input)) return resample(input.samples, input.sampleRate, targetRate);
    const bytes = await readBytes(input);
    if (isWav(bytes)) {
        const pcm = decodeWav(bytes);
        return resample(pcm.samples, pcm.sampleRate, targetRate);
    }
    const Offline = (globalThis as any).OfflineAudioContext;
    if (typeof Offline === 'function') {
        // Browsers decode MP3/OGG/WebM/M4A and resample to the context's rate.
        const context = new Offline(1, 1, targetRate);
        const buffer = await context.decodeAudioData(bytes.slice().buffer);
        if (buffer.numberOfChannels === 1) return buffer.getChannelData(0);
        const mixed = new Float32Array(buffer.length);
        for (let c = 0; c < buffer.numberOfChannels; c++) {
            const data = buffer.getChannelData(c);
            for (let i = 0; i < data.length; i++) mixed[i] += data[i] / buffer.numberOfChannels;
        }
        return mixed;
    }
    throw new Error('Only WAV audio can be decoded in Node.js. Convert first, e.g. `ffmpeg -i in.mp3 -ar 16000 -ac 1 out.wav`.');
}

function isPcm(input: unknown): input is PcmAudio {
    return typeof input === 'object' && input !== null && (input as PcmAudio).samples instanceof Float32Array && typeof (input as PcmAudio).sampleRate === 'number';
}

async function readBytes(input: Exclude<AudioInput, Float32Array | PcmAudio>): Promise<Uint8Array> {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof Blob !== 'undefined' && input instanceof Blob) return new Uint8Array(await input.arrayBuffer());
    const text = String(input);
    if (/^(https?|blob|data):/i.test(text)) {
        const response = await fetch(text);
        if (!response.ok) throw new Error(`Failed to fetch audio (${response.status}) from ${text}`);
        return new Uint8Array(await response.arrayBuffer());
    }
    const fsModule = 'node:fs/promises';
    const fs: typeof import('fs/promises') = await import(/* @vite-ignore */ fsModule);
    return new Uint8Array(await fs.readFile(text.replace(/^file:\/\//, '')));
}

/** Split long text into sentence-sized pieces (TTS models have short input limits). */
export function splitSentences(text: string, maxChars = 250): string[] {
    const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?。！？]+[.!?。！？]*\s*/g) ?? [];
    const chunks: string[] = [];
    let current = '';
    for (const sentence of sentences) {
        if ((current + sentence).length > maxChars && current) {
            chunks.push(current.trim());
            current = '';
        }
        if (sentence.length > maxChars) {
            for (let i = 0; i < sentence.length; i += maxChars) chunks.push(sentence.slice(i, i + maxChars).trim());
        } else current += sentence;
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks.filter(Boolean);
}
