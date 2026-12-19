import fs from 'fs';
import os from 'os';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const llama = vi.hoisted(() => {
    const state = {
        context: null as any,
        loadModelOptions: null as any,
        contextOptions: null as any,
        active: 0,
        maxActive: 0,
        failLoad: false,
        promptImpl: null as null | ((session: any, text: string, options: any) => Promise<string>),
        sessions: [] as any[],
    };

    class FakeSequence {
        disposed = false;
        constructor(private readonly context: FakeContext) {}
        dispose() {
            if (this.disposed) return;
            this.disposed = true;
            this.context.sequencesLeft++;
        }
    }

    class FakeContext {
        sequencesLeft: number;
        contextSize = 2048;
        disposed = false;
        constructor(options: any) {
            this.sequencesLeft = options.sequences;
        }
        getSequence() {
            if (this.sequencesLeft <= 0) throw new Error('No sequences left');
            this.sequencesLeft--;
            return new FakeSequence(this);
        }
        dispose() {
            this.disposed = true;
        }
    }

    class LlamaChatSession {
        sequence: FakeSequence;
        systemPrompt?: string;
        history: unknown[] | null = null;
        prompts: string[] = [];
        disposed = false;
        constructor({ contextSequence, systemPrompt }: any) {
            this.sequence = contextSequence;
            this.systemPrompt = systemPrompt;
            state.sessions.push(this);
        }
        setChatHistory(history: unknown[]) {
            this.history = history;
        }
        async prompt(text: string, options: any) {
            state.active++;
            state.maxActive = Math.max(state.maxActive, state.active);
            try {
                this.prompts.push(text);
                return await (state.promptImpl ?? defaultPrompt)(this, text, options);
            } finally {
                state.active--;
            }
        }
        dispose({ disposeSequence }: { disposeSequence?: boolean } = {}) {
            this.disposed = true;
            if (disposeSequence) this.sequence.dispose();
        }
    }

    async function defaultPrompt(_session: any, text: string, options: any): Promise<string> {
        const chunks = [' Hello', ' from', ` ${text}`];
        let out = '';
        for (const chunk of chunks) {
            await new Promise(resolve => setTimeout(resolve, 2));
            if (options.signal?.aborted) break;
            options.onToken?.([1, 2]);
            options.onTextChunk?.(chunk);
            out += chunk;
        }
        return out;
    }

    const model = {
        createContext: async (options: any) => {
            state.contextOptions = options;
            state.context = new FakeContext(options);
            return state.context;
        },
        dispose: vi.fn(),
    };
    const instance = {
        loadModel: async (options: any) => {
            if (state.failLoad) throw new Error('bad gguf');
            state.loadModelOptions = options;
            return model;
        },
        dispose: vi.fn(),
    };

    return { state, LlamaChatSession, getLlama: vi.fn(async () => instance), model, instance };
});

vi.mock('node-llama-cpp', () => ({ getLlama: llama.getLlama, LlamaChatSession: llama.LlamaChatSession }));

import { DEFAULT_PARALLEL_SEQUENCES, NodeNativeEngine, toChatHistory } from '../src/engines/NodeNativeEngine.js';

const modelPath = path.join(os.tmpdir(), 'ultimate-ai-connector-native-engine-test.gguf');
fs.writeFileSync(modelPath, 'fake');

async function ready() {
    const engine = new NodeNativeEngine();
    await engine.initialize({ modelUrl: modelPath, contextWindow: 2048 });
    return engine;
}

async function collect(stream: AsyncGenerator<string>) {
    const out: string[] = [];
    for await (const chunk of stream) out.push(chunk);
    return out;
}

beforeEach(() => {
    Object.assign(llama.state, { active: 0, maxActive: 0, failLoad: false, promptImpl: null, sessions: [] });
});

describe('NodeNativeEngine initialization', () => {
    it('requires a model URL or path', async () => {
        await expect(new NodeNativeEngine().initialize()).rejects.toThrow(/modelUrl is required/);
    });

    it('loads the model with auto GPU offload, the routed context size and parallel sequences', async () => {
        const progress = vi.fn();
        const engine = new NodeNativeEngine();
        await engine.initialize({ modelUrl: modelPath, contextWindow: 2048, onProgress: progress });
        expect(engine.isInitialized()).toBe(true);
        expect(llama.state.loadModelOptions).toEqual({ modelPath, gpuLayers: 'auto' });
        expect(llama.state.contextOptions).toEqual({ sequences: DEFAULT_PARALLEL_SEQUENCES, contextSize: 2048, flashAttention: true });
        expect(progress).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('Loading GGUF model') }));

        await engine.initialize({ modelUrl: modelPath });
        expect(llama.getLlama).toHaveBeenCalledTimes(1);
    });

    it('passes explicit GPU layers and flash attention settings', async () => {
        const engine = new NodeNativeEngine();
        await engine.initialize({ modelUrl: modelPath, offloadLayers: 0, flashAttention: false });
        expect(llama.state.loadModelOptions.gpuLayers).toBe(0);
        expect(llama.state.contextOptions.flashAttention).toBe(false);
    });

    it('sets the KV cache precision when asked, and leaves llama.cpp\'s default otherwise', async () => {
        const engine = new NodeNativeEngine();
        await engine.initialize({ modelUrl: modelPath, kvCacheDtype: 'q8_0' });
        expect(llama.state.contextOptions).toMatchObject({ experimentalKvCacheKeyType: 'Q8_0', experimentalKvCacheValueType: 'Q8_0' });
        const plain = new NodeNativeEngine();
        await plain.initialize({ modelUrl: modelPath });
        expect(llama.state.contextOptions).not.toHaveProperty('experimentalKvCacheKeyType');
    });

    it('wraps load errors and cleans up', async () => {
        llama.state.failLoad = true;
        const engine = new NodeNativeEngine();
        await expect(engine.initialize({ modelUrl: modelPath })).rejects.toThrow('Node native engine initialization failed: bad gguf');
        expect(engine.isInitialized()).toBe(false);
    });

    it('refuses to generate before initialize()', async () => {
        await expect(new NodeNativeEngine().generate('x')).rejects.toThrow(/not initialized/);
    });
});

describe('NodeNativeEngine generation', () => {
    it('maps options faithfully (temperature 0 is kept) and records metrics', async () => {
        let seen: any;
        llama.state.promptImpl = async (_s, _t, options) => {
            seen = options;
            options.onToken([1]);
            return '  answer  ';
        };
        const engine = await ready();
        const result = await engine.generate('q', { temperature: 0, topP: 0.5, topK: 20, minP: 0.1, seed: 7, repeatPenalty: 1.1, stop: '###', maxTokens: 64 });
        expect(result).toMatchObject({ content: 'answer', engine: 'node-native' });
        expect(seen).toMatchObject({
            temperature: 0, topP: 0.5, topK: 20, minP: 0.1, seed: 7, maxTokens: 64,
            repeatPenalty: { penalty: 1.1 }, customStopTriggers: ['###'], stopOnAbortSignal: true,
        });
        expect(engine.getLastMetrics()).toMatchObject({ totalTokens: 1 });

        await engine.generate('q', { stop: ['a', 'b'] });
        expect(seen).toMatchObject({ temperature: 0.7, topP: 0.9, maxTokens: 1024, customStopTriggers: ['a', 'b'], repeatPenalty: undefined });
    });

    it('isolates stateless requests and returns every sequence', async () => {
        const engine = await ready();
        await engine.generate('one');
        await engine.generate('two');
        const [first, second] = llama.state.sessions;
        expect(first).not.toBe(second);
        expect(first.disposed && second.disposed).toBe(true);
        expect(llama.state.context.sequencesLeft).toBe(DEFAULT_PARALLEL_SEQUENCES);
    });

    it('applies the system prompt and explicit message history', async () => {
        const engine = await ready();
        await engine.generate('next', {
            systemPrompt: 'Be brief.',
            messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }],
        });
        const session = llama.state.sessions[0];
        expect(session.systemPrompt).toBe('Be brief.');
        expect(session.history).toEqual([
            { type: 'system', text: 'Be brief.' },
            { type: 'user', text: 'hi' },
            { type: 'model', response: ['hello'] },
        ]);
    });

    it('queues requests beyond the sequence limit instead of failing', async () => {
        const engine = await ready();
        const results = await Promise.all(Array.from({ length: 10 }, (_, i) => engine.generate(`r${i}`)));
        expect(results).toHaveLength(10);
        expect(llama.state.maxActive).toBeLessThanOrEqual(DEFAULT_PARALLEL_SEQUENCES);
        expect(llama.state.maxActive).toBeGreaterThan(1);
        expect(llama.state.context.sequencesLeft).toBe(DEFAULT_PARALLEL_SEQUENCES);
    });

    it('keeps a conversation per sessionId and serialises its turns', async () => {
        const engine = await ready();
        await Promise.all([engine.generate('a', { sessionId: 's1' }), engine.generate('b', { sessionId: 's1' })]);
        expect(llama.state.sessions).toHaveLength(1);
        expect(llama.state.sessions[0].prompts).toEqual(['a', 'b']);
        expect(llama.state.maxActive).toBe(1);
        expect(engine.activeSessionCount).toBe(1);
    });

    it('does not reuse sessions when caching is disabled', async () => {
        const engine = await ready();
        engine.setCachingEnabled(false);
        await engine.generate('a', { sessionId: 's1' });
        await engine.generate('b', { sessionId: 's1' });
        expect(llama.state.sessions).toHaveLength(2);
        expect(engine.activeSessionCount).toBe(0);
    });

    it('evicts the least recently used idle session when sequences run out', async () => {
        const engine = await ready();
        for (let i = 0; i < DEFAULT_PARALLEL_SEQUENCES; i++) await engine.generate('x', { sessionId: `s${i}` });
        expect(llama.state.context.sequencesLeft).toBe(0);
        await engine.generate('stateless');
        expect(engine.activeSessionCount).toBe(DEFAULT_PARALLEL_SEQUENCES - 1);
        expect(llama.state.sessions[0].disposed).toBe(true);
    });

    it('clearCache drops idle sessions', async () => {
        const engine = await ready();
        await engine.generate('x', { sessionId: 'a' });
        await engine.clearCache();
        expect(engine.activeSessionCount).toBe(0);
        expect(llama.state.context.sequencesLeft).toBe(DEFAULT_PARALLEL_SEQUENCES);
    });
});

describe('NodeNativeEngine streaming', () => {
    it('streams text chunks in order', async () => {
        const engine = await ready();
        expect(await collect(engine.generateStream('there'))).toEqual([' Hello', ' from', ' there']);
        expect(engine.getLastMetrics()!.totalTokens).toBe(6);
    });

    it('stops generating and frees the sequence when the consumer stops early', async () => {
        let signal: AbortSignal | undefined;
        llama.state.promptImpl = async (_s, _t, options) => {
            signal = options.signal;
            options.onTextChunk('first');
            await new Promise<void>(resolve => options.signal.addEventListener('abort', () => resolve()));
            return 'first';
        };
        const engine = await ready();
        for await (const chunk of engine.generateStream('x')) {
            expect(chunk).toBe('first');
            break;
        }
        expect(signal!.aborted).toBe(true);
        expect(llama.state.context.sequencesLeft).toBe(DEFAULT_PARALLEL_SEQUENCES);
    });

    it('forwards an external abort signal', async () => {
        const controller = new AbortController();
        const engine = await ready();
        const stream = engine.generateStream('x', { signal: controller.signal });
        const first = await stream.next();
        controller.abort();
        const rest: string[] = [];
        for await (const chunk of stream) rest.push(chunk);
        expect(first.value).toBe(' Hello');
        expect(rest.length).toBeLessThan(2);
    });

    it('propagates generation errors', async () => {
        llama.state.promptImpl = async () => {
            throw new Error('kv overflow');
        };
        const engine = await ready();
        await expect(collect(engine.generateStream('x'))).rejects.toThrow('kv overflow');
        expect(llama.state.context.sequencesLeft).toBe(DEFAULT_PARALLEL_SEQUENCES);
    });
});

describe('NodeNativeEngine dispose', () => {
    it('frees native resources and rejects requests still waiting for a sequence', async () => {
        const engine = await ready();
        const releases: Array<() => void> = [];
        llama.state.promptImpl = () => new Promise(resolve => releases.push(() => resolve('done')));
        const running = Array.from({ length: DEFAULT_PARALLEL_SEQUENCES }, () => engine.generate('busy'));
        const queued = engine.generate('queued');
        await new Promise(resolve => setTimeout(resolve, 5));
        expect(releases).toHaveLength(DEFAULT_PARALLEL_SEQUENCES);

        const context = llama.state.context;
        await engine.dispose();
        expect(context.disposed).toBe(true);
        expect(llama.model.dispose).toHaveBeenCalled();
        expect(llama.instance.dispose).toHaveBeenCalled();
        expect(engine.isInitialized()).toBe(false);
        await expect(queued).rejects.toThrow('Node engine was disposed');
        releases.forEach(release => release());
        await Promise.allSettled(running);
    });
});

describe('toChatHistory', () => {
    it('converts messages without a system prompt', () => {
        expect(toChatHistory(undefined, [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }])).toEqual([
            { type: 'system', text: 's' },
            { type: 'user', text: 'u' },
        ]);
    });
});
