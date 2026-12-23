import { PipelineTaskEngine } from '../TaskEngine.js';
import { encodeWav, splitSentences } from '../audio.js';
const DEFAULT_VOCODER = 'Xenova/speecht5_hifigan';
/** Commit of the default vocoder (a separate repo, so the TTS model's pinned commit does not apply to it). */
const DEFAULT_VOCODER_REVISION = 'cf980c3610d7b7f20919960031066ef7905737bd';
/** Text → speech (SpeechT5, Supertonic, or any transformers.js text-to-speech model). */
export class TextToSpeech extends PipelineTaskEngine {
    vocoder = null;
    speakerCache = new Map();
    lib = null;
    constructor(options = {}) {
        super('text-to-speech', options);
    }
    async load(t, selection, progress) {
        await super.load(t, selection, progress);
        this.lib = t;
        // transformers.js 4.x's text-to-speech pipeline no longer loads SpeechT5's processor, so it takes
        // the waveform-model path and fails ("Missing the following inputs: speaker_embeddings, …"), and
        // its post-processing drops SpeechT5's 1-D waveform. Drive SpeechT5 directly with its vocoder.
        if (this.pipe?.model?.config?.model_type === 'speecht5' && typeof this.pipe.model.generate_speech === 'function') {
            const vocoder = selection.model.defaults?.vocoder ?? DEFAULT_VOCODER;
            const revision = selection.model.defaults?.vocoderRevision ?? (vocoder === DEFAULT_VOCODER ? DEFAULT_VOCODER_REVISION : 'main');
            // The load runs with the TTS model's commit baked into the URL template; the vocoder lives in another repo.
            const env = t.env;
            const template = env?.remotePathTemplate;
            const pinned = encodeURIComponent(selection.model.revision);
            if (typeof template === 'string' && selection.model.revision !== 'main')
                env.remotePathTemplate = template.replaceAll(pinned, encodeURIComponent(revision));
            try {
                this.vocoder = await t.AutoModel.from_pretrained(vocoder, { ...this.pretrained(selection, progress), dtype: 'fp32', revision });
            }
            finally {
                if (env)
                    env.remotePathTemplate = template;
            }
        }
    }
    async release() {
        await this.vocoder?.dispose?.();
        this.vocoder = null;
        await super.release();
    }
    async speakerEmbeddings(source) {
        if (source instanceof Float32Array)
            return source;
        let cached = this.speakerCache.get(source);
        if (!cached) {
            const fetcher = this.lib?.env?.fetch ?? globalThis.fetch;
            const response = await fetcher(source);
            if (!response.ok)
                throw new Error(`Could not download speaker embeddings (${response.status}): ${source}`);
            cached = new Float32Array(await response.arrayBuffer());
            this.speakerCache.set(source, cached);
        }
        return cached;
    }
    /** One chunk with SpeechT5: tokens → spectrogram → vocoder waveform. */
    async speecht5(text, speaker) {
        if (!speaker)
            throw new Error('SpeechT5 needs speaker embeddings (pass speakerEmbeddings, or set defaults.speakerEmbeddings on the model)');
        const vector = await this.speakerEmbeddings(speaker);
        const { input_ids } = this.pipe.tokenizer(text, { padding: true, truncation: true });
        const embeddings = new this.lib.Tensor('float32', vector, [1, vector.length]);
        const { waveform } = await this.pipe.model.generate_speech(input_ids, embeddings, { vocoder: this.vocoder });
        return { audio: waveform.data, sampling_rate: this.pipe.processor?.feature_extractor?.config?.sampling_rate ?? 16000 };
    }
    async speak(text, options = {}) {
        this.requireReady();
        const chunks = splitSentences(text);
        if (chunks.length === 0)
            throw new Error('Nothing to say: text is empty');
        const defaults = this.requireSelection().model.defaults ?? {};
        const speaker = options.speakerEmbeddings ?? defaults.speakerEmbeddings;
        const kwargs = {};
        if (speaker)
            kwargs.speaker_embeddings = speaker;
        if (options.speed)
            kwargs.speed = options.speed;
        const parts = [];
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
            toBlob: () => new Blob([encodeWav(samples, sampleRate)], { type: 'audio/wav' }),
        };
    }
}
//# sourceMappingURL=TextToSpeech.js.map