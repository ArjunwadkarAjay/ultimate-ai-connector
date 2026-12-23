/**
 * WebGPU Worker - Off-main-thread inference using @mlc-ai/web-llm
 *
 * This worker handles all WebLLM computations to keep the main thread responsive.
 */
import { BaseEngineWorker } from './BaseEngineWorker.js';
import { resolveMlcModel } from '../../utils/resolve-mlc-model.js';
// Dynamic import from CDN - WebLLM ESM bundle
let CreateMLCEngine = null;
async function loadWebLLM() {
    if (CreateMLCEngine)
        return;
    // @ts-ignore - Dynamic import
    const webllm = await import('@mlc-ai/web-llm');
    CreateMLCEngine = webllm.CreateMLCEngine;
}
const MAX_HISTORY_MESSAGES = 10;
class WebGPUWorker extends BaseEngineWorker {
    engine = null;
    modelId = '';
    sessions = new Map();
    async handleInitialize(payload, id) {
        if (this.engine)
            throw new Error('Already initialized');
        // Load WebLLM from CDN first
        await loadWebLLM();
        this.modelId = payload.modelId;
        const webllmModel = payload.webllmModel;
        let resolvedModel = undefined;
        if (!webllmModel && payload.webgpuModelSearch) {
            const selection = resolveMlcModel((await import('@mlc-ai/web-llm')).prebuiltAppConfig.model_list, payload.webgpuModelSearch, payload.webgpuMemoryBudgetGB, payload.webgpuFeatures, payload.webgpuBufferSizeBytes);
            if (!selection) {
                throw new Error('No compatible WebLLM MLC model found for this tier and device');
            }
            this.modelId = selection.record.model_id;
            resolvedModel = selection.model;
        }
        else {
            this.modelId = webllmModel?.model_id ?? payload.modelId;
        }
        const initEngine = async () => {
            return await CreateMLCEngine(this.modelId, {
                ...(webllmModel ? { appConfig: { model_list: [webllmModel] } } : {}),
                initProgressCallback: (report) => {
                    this.postProgress(id, report.progress, report.text, 'INIT_PROGRESS');
                }
            }, payload.chatOptions); // KV cache size (context_window_size, sliding_window_size, attention_sink_size)
        };
        const MAX_RETRIES = 3;
        let lastError = null;
        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
                this.engine = await initEngine();
                lastError = null;
                break; // Success
            }
            catch (err) {
                lastError = err;
                const errorMessage = (err.message || '').toLowerCase();
                const isNetworkError = errorMessage.includes('cache.add') || errorMessage.includes('network error') || errorMessage.includes('fetch');
                const isQuotaError = errorMessage.includes('quota');
                if (isQuotaError) {
                    console.warn(`WebLLM init attempt ${attempt} failed: Quota Exceeded. Clearing cache...`);
                    this.postProgress(id, 0, 'Storage limit reached. Clearing all caches...', 'INIT_PROGRESS');
                    await this.clearCaches();
                    // Retrying after clearing
                }
                else if (isNetworkError) {
                    console.warn(`WebLLM init attempt ${attempt} failed: Network/Cache error.`, err);
                    if (attempt < MAX_RETRIES) {
                        const delay = attempt * 2000;
                        this.postProgress(id, 0, `Network glitch. Retrying (${attempt}/${MAX_RETRIES}) in ${delay / 1000}s...`, 'INIT_PROGRESS');
                        // If second attempt fails, try clearing cache to fix potential corruption
                        if (attempt === 2) {
                            console.log('Persistent network failure. Clearing cache before final attempt...');
                            await this.clearCaches();
                        }
                        await new Promise(resolve => setTimeout(resolve, delay));
                        continue;
                    }
                }
                else {
                    // Not a retryable error
                    throw err;
                }
            }
        }
        if (lastError) {
            throw lastError;
        }
        this.postSuccess(id, { status: 'initialized', resolvedModel });
    }
    async clearCaches() {
        try {
            const cacheKeys = await caches.keys();
            for (const key of cacheKeys) {
                // Only WebLLM's own caches: never delete other caches the host app owns.
                if (key.startsWith('webllm/')) {
                    await caches.delete(key);
                }
            }
        }
        catch (e) {
            console.warn('Failed to clear caches:', e);
        }
    }
    /** System prompt + explicit history (or the cached session history) + the new user turn. */
    buildMessages(text, options) {
        const history = options.messages
            ?? (options.sessionId && options.useCache !== false ? this.sessions.get(options.sessionId) ?? [] : []);
        return [
            ...(options.systemPrompt ? [{ role: 'system', content: options.systemPrompt }] : []),
            ...history,
            { role: 'user', content: text },
        ];
    }
    async handleGenerate(payload, id) {
        if (!this.engine)
            throw new Error('Not initialized');
        const { text, options } = payload;
        const messages = this.buildMessages(text, options);
        const completion = await this.engine.chat.completions.create({
            messages: messages,
            temperature: options.temperature ?? 0.7,
            top_p: options.topP ?? 0.9,
            max_tokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : 1024,
            presence_penalty: options.presencePenalty,
            frequency_penalty: options.frequencyPenalty,
            logit_bias: options.logitBias,
            stop: options.stop,
            stream: false,
        });
        const resultText = completion.choices[0]?.message?.content || '';
        // Update session history
        if (options.sessionId && options.useCache !== false && !options.messages) {
            const sessionHistory = this.sessions.get(options.sessionId) || [];
            sessionHistory.push({ role: 'user', content: text });
            sessionHistory.push({ role: 'assistant', content: resultText });
            // Limit history depth
            if (sessionHistory.length > MAX_HISTORY_MESSAGES) {
                sessionHistory.splice(0, sessionHistory.length - MAX_HISTORY_MESSAGES);
            }
            this.sessions.set(options.sessionId, sessionHistory);
        }
        this.postSuccess(id, resultText);
    }
    async handleGenerateStream(payload, id) {
        if (!this.engine)
            throw new Error('Not initialized');
        const { text, options } = payload;
        const streamAbortController = new AbortController();
        this.abortControllers.set(id, streamAbortController);
        try {
            const messages = this.buildMessages(text, options);
            const stream = await this.engine.chat.completions.create({
                messages: messages,
                temperature: options.temperature ?? 0.7,
                top_p: options.topP ?? 0.9,
                max_tokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : 1024,
                presence_penalty: options.presencePenalty,
                frequency_penalty: options.frequencyPenalty,
                logit_bias: options.logitBias,
                stop: options.stop,
                seed: options.seed,
                stream: true,
                stream_options: { include_usage: true },
            });
            let fullContent = '';
            let stopReason;
            let usage;
            for await (const chunk of stream) {
                // Check if aborted
                if (streamAbortController.signal.aborted) {
                    break;
                }
                const reason = chunk.choices[0]?.finish_reason;
                if (reason)
                    stopReason = reason === 'stop' ? 'end' : reason === 'length' ? 'max_tokens' : reason;
                if (chunk.usage)
                    usage = chunk.usage;
                const token = chunk.choices[0]?.delta?.content || '';
                if (token) {
                    fullContent += token;
                    this.postStreamToken(id, token);
                }
            }
            // Update session history after streaming completes
            if (options.sessionId && options.useCache !== false && !options.messages && !streamAbortController.signal.aborted) {
                const sessionHistory = this.sessions.get(options.sessionId) || [];
                sessionHistory.push({ role: 'user', content: text });
                sessionHistory.push({ role: 'assistant', content: fullContent });
                if (sessionHistory.length > MAX_HISTORY_MESSAGES) {
                    sessionHistory.splice(0, sessionHistory.length - MAX_HISTORY_MESSAGES);
                }
                this.sessions.set(options.sessionId, sessionHistory);
            }
            this.postStreamEnd(id, usage || stopReason ? {
                ...(stopReason ? { stopReason } : {}),
                ...(usage ? { usage: { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens } } : {}),
                model: this.modelId,
            } : undefined);
        }
        finally {
            this.abortControllers.delete(id);
        }
    }
    async handleClearCache(id) {
        this.sessions.clear();
        this.postSuccess(id);
    }
    async handleDispose(id) {
        if (this.engine) {
            await this.engine.unload();
            this.engine = null;
        }
        this.sessions.clear();
        this.postSuccess(id);
    }
}
// Instantiate the worker
new WebGPUWorker(self);
//# sourceMappingURL=webgpu.worker.js.map