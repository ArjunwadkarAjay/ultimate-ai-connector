// @ts-ignore
import { Wllama } from '@wllama/wllama/esm/index.js';
import { BaseEngineWorker } from './BaseEngineWorker.js';
// Polyfill document for Wllama if running in worker
if (typeof document === 'undefined') {
    self.document = {
        // Current script shim might be needed for auto-detection, but we provide paths manually
        currentScript: null,
        // Emscripten sometimes checks generic things
        createElement: () => ({}),
        location: self.location,
        baseURI: self.location.href
    };
}
const DEFAULT_MAX_TOKENS = 1024;
class WllamaWorker extends BaseEngineWorker {
    wllama = null;
    activeSessionId = null;
    storedWllamaConfig = {}; // Store config at module level for use in generate calls
    async handleInitialize(payload, id) {
        if (this.wllama)
            throw new Error('Already initialized');
        const { modelUrl, modelBlob, useCache, wasmFiles, wllamaConfig } = payload;
        this.storedWllamaConfig = wllamaConfig || {}; // Store for later use
        this.wllama = new Wllama(wasmFiles);
        const loadConfig = {
            ...this.storedWllamaConfig,
            n_threads: navigator.hardwareConcurrency || 4, // Hardware optimization
            flash_attn: this.storedWllamaConfig.flash_attn,
        };
        if (modelBlob) {
            // Already fetched (e.g. from Cross-Origin Storage): load directly, no second per-site copy.
            await this.wllama.loadModel([modelBlob], loadConfig);
        }
        else {
            await this.wllama.loadModelFromUrl(modelUrl, {
                ...loadConfig,
                useCache: useCache !== false,
                progressCallback: ({ loaded, total }) => {
                    const progress = total > 0 ? loaded / total : 0;
                    this.postProgress(id, progress, 'Downloading model...', 'PROGRESS');
                }
            });
        }
        this.postSuccess(id, { status: 'initialized' });
    }
    /** Apply the model's chat template so chat-tuned GGUFs see the format they were trained on. */
    async buildPrompt(text, options) {
        if (options.rawPrompt)
            return text;
        const messages = [
            ...(options.systemPrompt ? [{ role: 'system', content: options.systemPrompt }] : []),
            ...(options.messages ?? []),
            { role: 'user', content: text },
        ];
        if (this.wllama.getChatTemplate?.()) {
            return await this.wllama.formatChat(messages, true);
        }
        if (messages.length === 1)
            return text;
        const label = { system: 'System', user: 'User', assistant: 'Assistant' };
        return `${messages.map(m => `${label[m.role] ?? m.role}: ${m.content}`).join('\n')}\nAssistant:`;
    }
    maxTokens(options) {
        return options.maxTokens && options.maxTokens > 0 ? options.maxTokens : Math.min(DEFAULT_MAX_TOKENS, this.storedWllamaConfig.n_ctx || DEFAULT_MAX_TOKENS);
    }
    async handleGenerate(payload, id) {
        if (!this.wllama)
            throw new Error('Not initialized');
        const { text, options } = payload;
        // Session management
        if (options.sessionId !== this.activeSessionId) {
            await this.wllama.kvClear();
            this.activeSessionId = options.sessionId || null;
        }
        const genAbortController = new AbortController();
        this.abortControllers.set(id, genAbortController);
        try {
            const result = await this.wllama.createCompletion(await this.buildPrompt(text, options), {
                nPredict: this.maxTokens(options),
                sampling: {
                    temp: options.temperature ?? 0.7,
                    top_p: options.topP ?? 0.9,
                    top_k: options.topK,
                    repeat_penalty: options.repeatPenalty,
                    min_p: options.minP,
                },
                useCache: options.useCache !== false,
                ...options.extraParams,
                signal: genAbortController.signal,
            });
            this.postSuccess(id, result);
        }
        finally {
            this.abortControllers.delete(id);
        }
    }
    async handleGenerateStream(payload, id) {
        if (!this.wllama)
            throw new Error('Not initialized');
        const { text: streamText, options: streamOptions } = payload;
        const streamAbortController = new AbortController();
        this.abortControllers.set(id, streamAbortController);
        try {
            // Session management
            if (streamOptions.sessionId !== this.activeSessionId) {
                await this.wllama.kvClear();
                this.activeSessionId = streamOptions.sessionId || null;
            }
            // In Wllama v2, use createCompletion with stream: true
            const stream = await this.wllama.createCompletion(await this.buildPrompt(streamText, streamOptions), {
                nPredict: this.maxTokens(streamOptions),
                sampling: {
                    temp: streamOptions.temperature ?? 0.7,
                    top_p: streamOptions.topP ?? 0.9,
                    top_k: streamOptions.topK,
                    repeat_penalty: streamOptions.repeatPenalty,
                    min_p: streamOptions.minP,
                },
                stream: true,
                useCache: streamOptions.useCache !== false,
                ...streamOptions.extraParams,
                signal: streamAbortController.signal,
            });
            const decoder = new TextDecoder();
            for await (const chunk of stream) {
                // chunk.piece is Uint8Array
                const tokenText = decoder.decode(chunk.piece, { stream: true });
                if (tokenText) {
                    this.postStreamToken(id, tokenText);
                }
            }
            this.postStreamEnd(id);
        }
        finally {
            this.abortControllers.delete(id);
        }
    }
    async handleClearCache(id) {
        if (this.wllama) {
            await this.wllama.kvClear();
            this.activeSessionId = null;
        }
        this.postSuccess(id);
    }
    async handleDispose(id) {
        if (this.wllama) {
            await this.wllama.exit();
            this.wllama = null;
        }
        this.postSuccess(id);
    }
}
// Instantiate the worker
new WllamaWorker(self);
//# sourceMappingURL=wllama.worker.js.map