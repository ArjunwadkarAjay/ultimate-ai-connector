/**
 * Every modality with real models on the CPU (Node + onnxruntime-node), plus a bring-your-own
 * Hugging Face LLM. Proves the catalog repos, precisions and engine code work end to end.
 */
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { NodeEngine } from '@ultimate-ai-connector/node';

const enabled = process.env.ULTIMATE_AI_CONNECTOR_E2E_INFERENCE === '1';
const CATS = 'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/cats.jpg';
const cacheDir = path.join(os.tmpdir(), 'ultimate-ai-connector-real-models');

// One engine for every task, as an app would use it.
const engine = (tasks: ConstructorParameters<typeof NodeEngine>[0]['tasks'] = {}) => new NodeEngine({ logger: false, taskCacheDir: cacheDir, tasks });

describe.skipIf(!enabled)('real task models (Node, CPU)', () => {
    it('speech round trip: text-to-speech output is understood by speech-to-text', async () => {
        const ai = engine({ 'speech-to-text': { model: 'whisper-base' } });
        const speech = await ai.speak('Hello world.');
        expect(speech.durationSeconds).toBeGreaterThan(0.3);
        const { text } = await ai.transcribe({ samples: speech.samples, sampleRate: speech.sampleRate });
        expect(text.toLowerCase()).toContain('hello');
        await ai.dispose();
    });

    it('embeddings rank the relevant document first', async () => {
        const [best] = await engine().rank('a pet that purrs', ['The stock market fell.', 'Cats are small furry animals.', 'Rain is expected tomorrow.']);
        expect(best.document).toContain('Cats');
        const multilingual = engine({ embeddings: { family: 'e5' } });
        const [fr] = await multilingual.rank('chat', ['Le chat dort sur le canapé.', 'La bourse a baissé.']);
        expect(fr.document).toContain('chat');
    });

    it('image classification, detection and captioning see the cats', async () => {
        const ai = engine({ 'object-detection': { model: 'yolos-tiny' } });
        expect((await ai.classify(CATS, { topK: 3 })).map(c => c.label).join(' ')).toMatch(/cat/i);
        expect((await ai.detect(CATS, { threshold: 0.7 })).some(d => d.label === 'cat')).toBe(true);
        expect(await ai.run('image-to-text', CATS)).toMatch(/cat/i);
        await ai.dispose();
    });

    it('vision chat and video-to-text answer about frames', async () => {
        const ai = engine({ 'image-text-to-text': { model: 'smolvlm-256m' }, 'video-to-text': { model: 'vit-gpt2-captioning' } });
        expect(await ai.ask(CATS, 'What animals are in this picture?')).toMatch(/cat/i);
        const result = await ai.describeVideo([{ image: CATS, timestamp: 0 }, { image: CATS, timestamp: 1 }]);
        expect(result.frames).toHaveLength(2);
        expect(result.text).toMatch(/cat/i);
    });

    it('text-to-image is reported as unsupported on Node (needs WebGPU)', async () => {
        await expect(engine().generateImage('a cat')).rejects.toThrow(/WebGPU/);
    });

    it('loads an LLM straight from a Hugging Face repo the user names', async () => {
        process.env.ULTIMATE_AI_CONNECTOR_CACHE_DIR = cacheDir;
        const llm = new NodeEngine({ logger: false, model: 'bartowski/SmolLM2-135M-Instruct-GGUF' });
        await llm.initialize();
        const config = llm.getResolvedConfig()!;
        expect(config.urlSource).toBe('user-override');
        expect(config.resolvedModelUrl).toMatch(/SmolLM2-135M-Instruct-GGUF\/resolve\/[0-9a-f]{40}\//);
        const { content } = await llm.generate('Reply with one word: what colour is the sky?', { maxTokens: 8, temperature: 0 });
        expect(content.trim().length).toBeGreaterThan(0);
        await llm.dispose();
    });
});
