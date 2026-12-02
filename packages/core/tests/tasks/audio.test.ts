import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeWav, encodeWav, isWav, resample, splitSentences, toSamples } from '../../src/tasks/audio.js';

function wav({ format = 1, bits = 16, channels = 1, rate = 16000, frames = [0, 0.5, -0.5, 1], extensible = false, extraChunk = false }) {
    const bytesPer = bits / 8;
    const dataLen = frames.length * channels * bytesPer;
    const fmtLen = extensible ? 40 : 16;
    const extra = extraChunk ? 8 + 3 + 1 : 0; // odd-sized LIST chunk + pad byte
    const buf = new DataView(new ArrayBuffer(12 + 8 + fmtLen + extra + 8 + dataLen));
    const str = (o: number, s: string) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); buf.setUint32(4, buf.byteLength - 8, true); str(8, 'WAVE');
    str(12, 'fmt '); buf.setUint32(16, fmtLen, true);
    buf.setUint16(20, extensible ? 0xfffe : format, true); buf.setUint16(22, channels, true);
    buf.setUint32(24, rate, true); buf.setUint32(28, rate * channels * bytesPer, true);
    buf.setUint16(32, channels * bytesPer, true); buf.setUint16(34, bits, true);
    if (extensible) buf.setUint16(20 + 24, format, true);
    let o = 20 + fmtLen;
    if (extraChunk) { str(o, 'LIST'); buf.setUint32(o + 4, 3, true); o += 12; }
    str(o, 'data'); buf.setUint32(o + 4, dataLen, true); o += 8;
    for (const v of frames) {
        for (let c = 0; c < channels; c++) {
            const s = c === 1 ? -v : v;
            if (format === 3) bits === 64 ? buf.setFloat64(o, s, true) : buf.setFloat32(o, s, true);
            else if (bits === 8) buf.setUint8(o, Math.round(s * 127 + 128));
            else if (bits === 16) buf.setInt16(o, Math.round(s * 32767), true);
            else if (bits === 24) { const x = Math.round(s * 8388607); buf.setUint8(o, x & 255); buf.setUint8(o + 1, (x >> 8) & 255); buf.setInt8(o + 2, x >> 16); }
            else buf.setInt32(o, Math.round(s * 2147483647), true);
            o += bytesPer;
        }
    }
    return new Uint8Array(buf.buffer);
}

afterEach(() => vi.unstubAllGlobals());

describe('WAV decoding', () => {
    it.each([
        [{ bits: 8 }], [{ bits: 16 }], [{ bits: 24 }], [{ bits: 32 }],
        [{ format: 3, bits: 32 }], [{ format: 3, bits: 64 }], [{ bits: 16, extensible: true }], [{ bits: 16, extraChunk: true }],
    ])('decodes %j', spec => {
        const { samples, sampleRate } = decodeWav(wav(spec));
        expect(sampleRate).toBe(16000);
        expect(Array.from(samples).map(v => Math.round(v * 10) / 10)).toEqual([0, 0.5, -0.5, 1]);
    });

    it('mixes stereo down to mono', () => {
        expect(Array.from(decodeWav(wav({ channels: 2 })).samples)).toEqual([0, 0, 0, 0].map(() => expect.closeTo(0, 3)));
    });

    it('rejects invalid files', () => {
        expect(isWav(new Uint8Array(4))).toBe(false);
        expect(() => decodeWav(new Uint8Array(20))).toThrow(/Not a WAV/);
        const noData = wav({}).slice(0, 36);
        expect(() => decodeWav(noData)).toThrow(/no fmt or data/);
        expect(() => decodeWav(wav({ format: 2 }))).toThrow(/Unsupported WAV encoding/);
        expect(() => decodeWav(wav({ bits: 12 as any, frames: [] }))).not.toThrow();
        const weird = wav({ bits: 16 });
        new DataView(weird.buffer).setUint16(34, 12, true);
        expect(() => decodeWav(weird)).toThrow(/bit depth/);
    });

    it('round-trips through encodeWav', () => {
        const samples = new Float32Array([0, 0.25, -0.25, 2, -2]);
        const decoded = decodeWav(encodeWav(samples, 22050));
        expect(decoded.sampleRate).toBe(22050);
        expect(Array.from(decoded.samples).map(v => Math.round(v * 100) / 100)).toEqual([0, 0.25, -0.25, 1, -1]);
        expect(decodeWav(encodeWav(samples, 8000).buffer as ArrayBuffer).samples.length).toBe(5);
    });
});

describe('resampling and input normalisation', () => {
    it('resamples linearly', () => {
        const up = resample(new Float32Array([0, 1]), 1, 2);
        expect(Array.from(up)).toEqual([0, 0.5, 1, 1]);
        expect(resample(new Float32Array([1, 2, 3, 4]), 4, 2).length).toBe(2);
        const same = new Float32Array([1]);
        expect(resample(same, 16000, 16000)).toBe(same);
        expect(resample(new Float32Array(0), 8000, 16000).length).toBe(0);
    });

    it('accepts samples, PCM objects, bytes, blobs, files and URLs', async () => {
        const raw = new Float32Array([0.1]);
        expect(await toSamples(raw)).toBe(raw);
        expect((await toSamples({ samples: new Float32Array(8000), sampleRate: 8000 })).length).toBe(16000);
        const bytes = wav({ rate: 8000 });
        expect((await toSamples(bytes)).length).toBe(8);
        expect((await toSamples(bytes.buffer as ArrayBuffer)).length).toBe(8);
        expect((await toSamples(new Blob([bytes as BlobPart]))).length).toBe(8);

        const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wav-')), 'a.wav');
        fs.writeFileSync(file, bytes);
        expect((await toSamples(file)).length).toBe(8);
        expect((await toSamples(`file://${file}`)).length).toBe(8);

        vi.stubGlobal('fetch', vi.fn(async () => new Response(bytes as BodyInit)));
        expect((await toSamples(new URL('https://example.com/a.wav'))).length).toBe(8);
        vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
        await expect(toSamples('https://example.com/missing.wav')).rejects.toThrow(/404/);
    });

    it('decodes compressed audio with Web Audio when available, and explains Node limits', async () => {
        await expect(toSamples(new Uint8Array([1, 2, 3]))).rejects.toThrow(/Only WAV audio can be decoded in Node/);
        const decodeAudioData = vi.fn(async () => ({
            numberOfChannels: 2,
            length: 2,
            getChannelData: (c: number) => new Float32Array(c === 0 ? [1, 1] : [0, 0]),
        }));
        vi.stubGlobal('OfflineAudioContext', vi.fn(function (this: any) { this.decodeAudioData = decodeAudioData; }));
        expect(Array.from(await toSamples(new Uint8Array([9, 9])))).toEqual([0.5, 0.5]);
        decodeAudioData.mockResolvedValueOnce({ numberOfChannels: 1, length: 1, getChannelData: () => new Float32Array([0.3]) } as any);
        expect(Array.from(await toSamples(new Uint8Array([9])))).toEqual([expect.closeTo(0.3, 5)]);
    });

    it('splits long text into sentences', () => {
        expect(splitSentences('Hello there. How are you? Fine!')).toEqual(['Hello there. How are you? Fine!']);
        expect(splitSentences('One. Two. Three.', 6)).toEqual(['One.', 'Two.', 'Three.']);
        expect(splitSentences('x'.repeat(10), 4)).toEqual(['xxxx', 'xxxx', 'xx']);
        expect(splitSentences('   ')).toEqual([]);
    });
});
