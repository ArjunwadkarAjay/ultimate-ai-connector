import type { TaskSelection } from '../deps.js';
import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { encodeWav, splitSentences } from '../audio.js';
import type { TransformersModule } from '../runtime.js';

const DEFAULT_VOCODER = 'Xenova/speecht5_hifigan';
/** Commit of the default vocoder (a separate repo, so the TTS model's pinned commit does not apply to it). */
const DEFAULT_VOCODER_REVISION = 'cf980c3610d7b7f20919960031066ef7905737bd';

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
export class TextToSpeech extends PipelineTaskEngine<'text-to-speech'> {
    private vocoder: any = null;
    private speakerCache = new Map<string, Float32Array>();
    private lib: TransformersModule | null = null;

    constructor(options: TaskEngineOptions = {}) {
        super('text-to-speech', options);
    }

    protected async load(t: TransformersModule, selection: TaskSelection, progress?: (event: any) => void): Promise<void> {
        await super.load(t, selection, progress);
        this.lib = t;
        // transformers.js 4.x's text-to-speech pipeline no longer loads SpeechT5's processor, so it takes
        // the waveform-model path and fails ("Missing the following inputs: speaker_embeddings, …"), and
        // its post-processing drops SpeechT5's 1-D waveform. Drive SpeechT5 directly with its vocoder.
        if (this.pipe?.model?.config?.model_type === 'speecht5' && typeof this.pipe.model.generate_speech === 'function') {
            const vocoder = (selection.model.defaults?.vocoder as string | undefined) ?? DEFAULT_VOCODER;
            const revision = (selection.model.defaults?.vocoderRevision as string | undefined) ?? (vocoder === DEFAULT_VOCODER ? DEFAULT_VOCODER_REVISION : 'main');
            // The load runs with the TTS model's commit baked into the URL template; the vocoder lives in another repo.
            const env = t.env;
            const template: unknown = env?.remotePathTemplate;
            const pinned = encodeURIComponent(selection.model.revision);
            if (typeof template === 'string' && selection.model.revision !== 'main') env.remotePathTemplate = template.replaceAll(pinned, encodeURIComponent(revision));
            try {
                this.vocoder = await t.AutoModel.from_pretrained(vocoder, { ...this.pretrained(selection, progress), dtype: 'fp32', revision });
            } finally {
                if (env) env.remotePathTemplate = template;
            }
        }
    }

    protected async release(): Promise<void> {
        await this.vocoder?.dispose?.();
        this.vocoder = null;
        await super.release();
    }

    private async speakerEmbeddings(source: string | Float32Array): Promise<Float32Array> {
        if (source instanceof Float32Array) return source;
        let cached = this.speakerCache.get(source);
        if (!cached) {
            const fetcher: typeof fetch = this.lib?.env?.fetch ?? globalThis.fetch;
            const response = await fetcher(source);
            if (!response.ok) throw new Error(`Could not download speaker embeddings (${response.status}): ${source}`);
            cached = new Float32Array(await response.arrayBuffer());
            this.speakerCache.set(source, cached);
        }
        return cached;
    }

    /** One chunk with SpeechT5: tokens → spectrogram → vocoder waveform. */
    private async speecht5(text: string, speaker: string | Float32Array | undefined): Promise<{ audio: Float32Array; sampling_rate: number }> {
        if (!speaker) throw new Error('SpeechT5 needs speaker embeddings (pass speakerEmbeddings, or set defaults.speakerEmbeddings on the model)');
        const vector = await this.speakerEmbeddings(speaker);
        const { input_ids } = this.pipe.tokenizer(text, { padding: true, truncation: true });
        const embeddings = new this.lib!.Tensor('float32', vector, [1, vector.length]);
        const { waveform } = await this.pipe.model.generate_speech(input_ids, embeddings, { vocoder: this.vocoder });
        return { audio: waveform.data as Float32Array, sampling_rate: this.pipe.processor?.feature_extractor?.config?.sampling_rate ?? 16000 };
    }

    async speak(text: string, options: SpeakOptions = {}): Promise<SpeechAudio> {
        this.requireReady();
        const chunks = splitSentences(text);
        if (chunks.length === 0) throw new Error('Nothing to say: text is empty');
        const defaults = this.requireSelection().model.defaults ?? {};
        const speaker = options.speakerEmbeddings ?? (defaults.speakerEmbeddings as string | undefined);
        const kwargs: Record<string, unknown> = {};
        if (speaker) kwargs.speaker_embeddings = speaker;
        if (options.speed) kwargs.speed = options.speed;

        const parts: Float32Array[] = [];
        let sampleRate = 16000;
        for (const chunk of chunks) {
            const output = await this.withWasmFallback(() => (this.vocoder ? this.speecht5(chunk, speaker) : this.pipe(chunk, kwargs)));
            const audio = Array.isArray(output) ? output[0] : output;
            parts.push(audio.audio);
            sampleRate = audio.sampling_rate;
        }
        // Short pause between sentences.
        const gap = new Float32Array(Math.round(sampleRate * 0.15));
        const total = parts.reduce((n, p) => n + p.length, 0) + gap.length * (parts.length - 1);
        const samples = new Float32Array(total);
        let offset = 0;
        parts.forEach((part, i) => {
            samples.set(part, offset);
            offset += part.length + (i < parts.length - 1 ? gap.length : 0);
        });
        return {
            samples,
            sampleRate,
            durationSeconds: samples.length / sampleRate,
            toWav: () => encodeWav(samples, sampleRate),
            toBlob: () => new Blob([encodeWav(samples, sampleRate) as BlobPart], { type: 'audio/wav' }),
        };
    }
}
