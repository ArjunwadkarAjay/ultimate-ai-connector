import { AbstractInferenceEngine } from '@ultimate-ai-connector/core';
import { ModelDownloader } from '../utils/ModelDownloader.js';
/** Max parallel generations (each uses one llama.cpp context sequence). */
export const DEFAULT_PARALLEL_SEQUENCES = 4;
const DEFAULT_MAX_TOKENS = 1024;
/**
 * GGUF inference in Node.js via node-llama-cpp (llama.cpp with CPU, CUDA, Metal or Vulkan).
 *
 * - Requests without a sessionId are stateless: each gets a fresh context sequence that is
 *   released afterwards, so different users never share conversation state.
 * - Requests with a sessionId keep their KV cache between turns (LRU-evicted when sequences run out).
 * - Up to `DEFAULT_PARALLEL_SEQUENCES` generations run at once; extra requests wait in a queue.
 */
const KV_TYPES = { f16: 'F16', q8_0: 'Q8_0', q4_0: 'Q4_0' };
export class NodeNativeEngine extends AbstractInferenceEngine {
    llamaModule = null;
    llama = null;
    model = null;
    context = null;
    sessions = new Map();
    waiters = [];
    maxTokensDefault = DEFAULT_MAX_TOKENS;
    async initialize(options = {}) {
        if (this.initialized)
            return;
        const modelUrl = options.modelUrl;
        if (!modelUrl) {
            throw new Error('modelUrl is required for NodeNativeEngine. Provide InitializeOptions.modelUrl or use NodeEngine for automatic selection.');
        }
        try {
            this.llamaModule = await import('node-llama-cpp');
            const modelPath = await ModelDownloader.ensureLocalModel(modelUrl, {
                onProgress: options.onProgress,
                sha256: options.modelSha256,
                sizeBytes: options.modelSizeBytes,
            });
            options.onProgress?.({ progress: 1, text: `Loading GGUF model from ${modelPath}...` });
            this.llama = await this.llamaModule.getLlama();
            this.model = await this.llama.loadModel({
                modelPath,
                gpuLayers: options.offloadLayers ?? 'auto',
            });
            this.context = await this.model.createContext({
                sequences: DEFAULT_PARALLEL_SEQUENCES,
                contextSize: options.contextWindow,
                flashAttention: options.flashAttention ?? true,
                // KV cache precision (f16 | q8_0 | q4_0): smaller saves memory on long contexts.
                ...(options.kvCacheDtype ? { experimentalKvCacheKeyType: KV_TYPES[options.kvCacheDtype], experimentalKvCacheValueType: KV_TYPES[options.kvCacheDtype] } : {}),
            });
            this.maxTokensDefault = Math.min(DEFAULT_MAX_TOKENS, this.context.contextSize ?? DEFAULT_MAX_TOKENS);
            this.initialized = true;
        }
        catch (error) {
            await this.dispose();
            throw new Error(`Node native engine initialization failed: ${error?.message ?? String(error)}`);
        }
    }
    async generate(text, options = {}) {
        const result = await this.run(text, options);
        return {
            content: result.content.trim(),
            latency: result.latencyMs,
            engine: 'node-native',
            tokensPerSecond: this.lastMetrics?.tokensPerSecond,
            timeToFirstTokenMs: result.ttftMs,
        };
    }
    async *generateStream(text, options = {}) {
        const queue = [];
        let wake = null;
        let finished = false;
        let failure;
        const abort = new AbortController();
        const forwardAbort = () => abort.abort(options.signal?.reason);
        options.signal?.addEventListener('abort', forwardAbort, { once: true });
        const job = this.run(text, { ...options, signal: abort.signal }, chunk => {
            queue.push(chunk);
            wake?.();
            wake = null;
        }).catch(error => {
            failure = error;
        }).finally(() => {
            finished = true;
            wake?.();
            wake = null;
        });
        try {
            while (true) {
                if (queue.length > 0) {
                    yield queue.shift();
                    continue;
                }
                if (finished)
                    break;
                await new Promise(resolve => {
                    wake = resolve;
                });
            }
            if (failure)
                throw failure;
        }
        finally {
            // Consumer stopped early (break / return): stop generating and free the sequence.
            if (!finished)
                abort.abort();
            options.signal?.removeEventListener('abort', forwardAbort);
            await job;
        }
    }
    async run(text, options, onText) {
        if (!this.initialized || !this.context)
            throw new Error('Node engine not initialized');
        const lease = await this.lease(options);
        const start = performance.now();
        let firstTokenAt = 0;
        let tokens = 0;
        try {
            const content = await lease.session.prompt(text, {
                maxTokens: options.maxTokens && options.maxTokens > 0 ? options.maxTokens : this.maxTokensDefault,
                temperature: options.temperature ?? 0.7,
                topP: options.topP ?? 0.9,
                topK: options.topK,
                minP: options.minP,
                seed: options.seed,
                repeatPenalty: options.repeatPenalty !== undefined ? { penalty: options.repeatPenalty } : undefined,
                customStopTriggers: toArray(options.stop),
                signal: options.signal,
                stopOnAbortSignal: true,
                onToken: (generated) => {
                    if (firstTokenAt === 0)
                        firstTokenAt = performance.now();
                    tokens += Array.isArray(generated) ? generated.length : 1;
                },
                onTextChunk: onText,
            });
            const latencyMs = performance.now() - start;
            const ttftMs = firstTokenAt > 0 ? firstTokenAt - start : latencyMs;
            this.lastMetrics = {
                latencyMs,
                timeToFirstTokenMs: ttftMs,
                tokensPerSecond: latencyMs > 0 ? tokens / (latencyMs / 1000) : 0,
                totalTokens: tokens,
            };
            return { content, tokens, latencyMs, ttftMs };
        }
        finally {
            await lease.release();
        }
    }
    /** Get a chat session for this request: a persistent one for sessionId, otherwise a one-off. */
    async lease(options) {
        const persistent = this.cachingEnabled && options.sessionId && !options.messages;
        if (!persistent) {
            const sequence = await this.acquireSequence();
            const session = this.createSession(sequence, options.systemPrompt);
            if (options.messages?.length)
                session.setChatHistory(toChatHistory(options.systemPrompt, options.messages));
            return {
                session,
                release: async () => {
                    session.dispose?.({ disposeSequence: true });
                    this.notifyWaiter();
                },
            };
        }
        const id = options.sessionId;
        let entry = this.sessions.get(id);
        if (!entry) {
            const sequence = await this.acquireSequence();
            entry = this.sessions.get(id) ?? { session: this.createSession(sequence, options.systemPrompt), tail: Promise.resolve(), busy: 0, lastUsed: Date.now() };
            this.sessions.set(id, entry);
        }
        const current = entry;
        current.busy++;
        const previous = current.tail;
        let done;
        current.tail = new Promise(resolve => {
            done = resolve;
        });
        await previous.catch(() => undefined);
        return {
            session: current.session,
            release: async () => {
                current.busy--;
                current.lastUsed = Date.now();
                done();
            },
        };
    }
    createSession(sequence, systemPrompt) {
        const { LlamaChatSession } = this.llamaModule;
        return new LlamaChatSession({ contextSequence: sequence, ...(systemPrompt ? { systemPrompt } : {}) });
    }
    async acquireSequence() {
        while (this.context.sequencesLeft <= 0) {
            if (this.evictIdleSession())
                continue;
            await new Promise(resolve => this.waiters.push(resolve));
            if (!this.context)
                throw new Error('Node engine was disposed');
        }
        return this.context.getSequence();
    }
    evictIdleSession() {
        let oldest;
        for (const entry of this.sessions) {
            if (entry[1].busy === 0 && (!oldest || entry[1].lastUsed < oldest[1].lastUsed))
                oldest = entry;
        }
        if (!oldest)
            return false;
        this.sessions.delete(oldest[0]);
        oldest[1].session.dispose?.({ disposeSequence: true });
        return true;
    }
    notifyWaiter() {
        this.waiters.shift()?.();
    }
    /** Number of persistent (sessionId) conversations currently cached. */
    get activeSessionCount() {
        return this.sessions.size;
    }
    async dispose() {
        for (const entry of this.sessions.values())
            entry.session.dispose?.({ disposeSequence: true });
        this.sessions.clear();
        const waiters = this.waiters;
        this.waiters = [];
        await this.context?.dispose?.();
        await this.model?.dispose?.();
        await this.llama?.dispose?.();
        this.context = null;
        this.model = null;
        this.llama = null;
        this.initialized = false;
        waiters.forEach(wake => wake());
    }
    async clearCache() {
        for (const [id, entry] of this.sessions) {
            if (entry.busy === 0) {
                entry.session.dispose?.({ disposeSequence: true });
                this.sessions.delete(id);
                this.notifyWaiter();
            }
        }
    }
}
function toArray(stop) {
    if (stop === undefined)
        return undefined;
    return Array.isArray(stop) ? stop : [stop];
}
/** Convert OpenAI-style messages to node-llama-cpp chat history. */
export function toChatHistory(systemPrompt, messages) {
    const history = [];
    if (systemPrompt)
        history.push({ type: 'system', text: systemPrompt });
    for (const message of messages) {
        if (message.role === 'assistant')
            history.push({ type: 'model', response: [message.content] });
        else
            history.push({ type: message.role, text: message.content });
    }
    return history;
}
//# sourceMappingURL=NodeNativeEngine.js.map