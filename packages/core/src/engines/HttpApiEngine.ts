import {
    AbstractInferenceEngine,
    InitializeOptions,
    GenerateOptions,
    GenerateResponse,
    ApiConfig
} from '../engine.js';

export class HttpApiEngine extends AbstractInferenceEngine {
    private apiConfig: ApiConfig | null = null;

    constructor() {
        super();
    }

    async initialize(options?: InitializeOptions): Promise<void> {
        if (!options?.apiConfig) {
            throw new Error('ApiConfig is required for HttpApiEngine initialization');
        }
        const compatible = ['custom', 'openai-compatible', 'anthropic-compatible'].includes(options.apiConfig.provider);
        // Compatible servers may need no key (a local Ollama or LM Studio); the providers' own APIs always do.
        if (!options.apiConfig.apiKey && !compatible) throw new Error('ApiConfig.apiKey is required');
        if (!options.apiConfig.modelName) {
            // Provider model names change often and old defaults get retired; require an explicit choice.
            throw new Error(`ApiConfig.modelName is required for provider "${options.apiConfig.provider}" (e.g. the model id from the provider's docs)`);
        }
        if (compatible && !options.apiConfig.baseUrl) {
            throw new Error(`ApiConfig.baseUrl is required for the "${options.apiConfig.provider}" provider`);
        }
        this.apiConfig = options.apiConfig;
        this.initialized = true;
    }

    async generate(text: string, options: GenerateOptions): Promise<GenerateResponse> {
        if (!this.initialized || !this.apiConfig) {
            throw new Error('HttpApiEngine not initialized');
        }

        const startTime = Date.now();
        let content = '';

        try {
            switch (this.apiConfig.provider) {
                case 'openai':
                case 'custom': // Any OpenAI-compatible server (vLLM, Ollama, LM Studio, llama.cpp server, ...)
                case 'openai-compatible':
                case 'grok': // Grok API is OpenAI compatible
                    content = await this.handleOpenAI(text, options);
                    break;
                case 'anthropic':
                case 'anthropic-compatible':
                    content = await this.handleAnthropic(text, options);
                    break;
                case 'gemini':
                    content = await this.handleGemini(text, options);
                    break;
                default:
                    throw new Error(`Unsupported provider: ${this.apiConfig.provider}`);
            }
        } catch (error: any) {
            throw new Error(`API generation failed: ${error.message}`);
        }

        return {
            content,
            latency: Date.now() - startTime,
            engine: 'http-api'
        };
    }

    async *generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        if (!this.initialized || !this.apiConfig) {
            throw new Error('HttpApiEngine not initialized');
        }

        try {
            switch (this.apiConfig.provider) {
                case 'openai':
                case 'custom':
                case 'openai-compatible':
                case 'grok':
                    yield* this.handleOpenAIStream(text, options);
                    break;
                case 'anthropic':
                case 'anthropic-compatible':
                    yield* this.handleAnthropicStream(text, options);
                    break;
                case 'gemini':
                    yield* this.handleGeminiStream(text, options);
                    break;
                default:
                    throw new Error(`Unsupported provider for streaming: ${this.apiConfig.provider}`);
            }
        } catch (error: any) {
            throw new Error(`API streaming failed: ${error.message}`);
        }
    }

    async dispose(): Promise<void> {
        this.initialized = false;
        // No persistent connection to close for HTTP APIs
    }

    async clearCache(): Promise<void> {
        // API providers don't expose manual cache clearing usually
        return;
    }

    // ============================================================================
    // Provider Handlers
    // ============================================================================

    private async handleOpenAI(text: string, options: GenerateOptions): Promise<string> {
        const url = this.getOpenAIBaseUrl() + '/chat/completions';

        const payload = {
            model: this.apiConfig!.modelName,
            messages: openAIMessages(text, options),
            // If -1 (full generation), omission often defaults to infinite/max, or set explict high value.
            max_tokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : undefined,
            temperature: options.temperature,
            top_p: options.topP,
            presence_penalty: options.presencePenalty,
            frequency_penalty: options.frequencyPenalty,
            stop: options.stop,
            seed: options.seed,
            response_format: options.responseFormat,
            logit_bias: options.logitBias,
            stream: false
        };

        const response = await this.send(url, {
            method: 'POST',
            headers: this.openAIHeaders(),
            body: JSON.stringify(payload),
            signal: options.signal
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`OpenAI/Grok API Error (${response.status}): ${errorText}`);
        }

        const data = await response.json();
        return data.choices?.[0]?.message?.content || '';
    }

    private async *handleOpenAIStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        const url = this.getOpenAIBaseUrl() + '/chat/completions';

        const payload = {
            model: this.apiConfig!.modelName,
            messages: openAIMessages(text, options),
            max_tokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : undefined,
            temperature: options.temperature,
            top_p: options.topP,
            presence_penalty: options.presencePenalty,
            frequency_penalty: options.frequencyPenalty,
            stop: options.stop,
            seed: options.seed,
            response_format: options.responseFormat,
            logit_bias: options.logitBias,
            stream: true
        };

        const response = await this.send(url, {
            method: 'POST',
            headers: this.openAIHeaders(),
            body: JSON.stringify(payload),
            signal: options.signal
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`OpenAI/Grok API Error (${response.status}): ${errorText}`);
        }

        if (!response.body) throw new Error('ReadableStream not supported in this environment');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const chunk = decoder.decode(value, { stream: true });
                buffer += chunk;

                const lines = buffer.split('\n');
                buffer = lines.pop() || '';

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (trimmed === 'data: [DONE]') return;
                    if (trimmed.startsWith('data: ')) {
                        try {
                            const data = JSON.parse(trimmed.slice(6));
                            const content = data.choices?.[0]?.delta?.content;
                            if (content) yield content;
                        } catch (e) {
                            // Ignore malformed SSE lines.
                        }
                    }
                }
            }
        } finally {
            reader.releaseLock();
        }
    }

    private getGeminiBaseUrl(): string {
        return (this.apiConfig?.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
    }

    private openAIHeaders(): Record<string, string> {
        return {
            'Content-Type': 'application/json',
            ...(this.apiConfig?.apiKey ? { Authorization: `Bearer ${this.apiConfig.apiKey}` } : {}),
            ...this.apiConfig?.headers,
        };
    }

    private anthropicHeaders(): Record<string, string> {
        return {
            'Content-Type': 'application/json',
            ...(this.apiConfig?.apiKey ? { 'x-api-key': this.apiConfig.apiKey } : {}),
            'anthropic-version': '2023-06-01',
            // Anthropic only answers browser (CORS) requests that opt in. Bring-your-own-key apps run in the
            // user's browser with the user's key; never ship your own key in a page.
            ...(isBrowser() ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {}),
            ...this.apiConfig?.headers,
        };
    }

    /** fetch with a clear message when the request never reaches the server (offline, or blocked by CORS in a browser). */
    private async send(url: string, init: RequestInit): Promise<Response> {
        try {
            return await fetch(url, init);
        } catch (error) {
            if ((error as { name?: string })?.name === 'AbortError') throw error;
            const host = (() => { try { return new URL(url).host; } catch { return url; } })();
            const hint = isBrowser()
                ? ' Some providers do not accept requests from browsers (CORS): use a provider that does, the local bridge\'s "byok" agent (npx @ultimate-ai-connector/bridge), or your own server.'
                : '';
            throw new Error(`Could not reach ${host}: ${(error as Error)?.message ?? error}.${hint}`);
        }
    }

    private getOpenAIBaseUrl(): string {
        if (this.apiConfig?.baseUrl) return this.apiConfig.baseUrl.replace(/\/$/, '');
        if (this.apiConfig?.provider === 'grok') return 'https://api.x.ai/v1';
        return 'https://api.openai.com/v1';
    }

    private async handleAnthropic(text: string, options: GenerateOptions): Promise<string> {
        const url = (this.apiConfig?.baseUrl || 'https://api.anthropic.com').replace(/\/$/, '') + '/v1/messages';

        const payload = {
            model: this.apiConfig!.modelName,
            ...anthropicMessages(text, options),
            max_tokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : 4096, // Anthropic requires max_tokens
            temperature: options.temperature,
            top_p: options.topP,
            top_k: options.topK,
            stop_sequences: Array.isArray(options.stop) ? options.stop : (options.stop ? [options.stop] : undefined),
            stream: false
        };

        const response = await this.send(url, {
            method: 'POST',
            headers: this.anthropicHeaders(),
            body: JSON.stringify(payload),
            signal: options.signal
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Anthropic API Error (${response.status}): ${errorText}`);
        }

        const data = await response.json();
        return data.content?.[0]?.text || '';
    }

    private async *handleAnthropicStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        const url = (this.apiConfig?.baseUrl || 'https://api.anthropic.com').replace(/\/$/, '') + '/v1/messages';

        const payload = {
            model: this.apiConfig!.modelName,
            ...anthropicMessages(text, options),
            max_tokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : 4096,
            temperature: options.temperature,
            top_p: options.topP,
            top_k: options.topK,
            stop_sequences: Array.isArray(options.stop) ? options.stop : (options.stop ? [options.stop] : undefined),
            stream: true
        };

        const response = await this.send(url, {
            method: 'POST',
            headers: this.anthropicHeaders(),
            body: JSON.stringify(payload),
            signal: options.signal
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Anthropic API Error (${response.status}): ${errorText}`);
        }

        if (!response.body) throw new Error('ReadableStream not supported');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const chunk = decoder.decode(value, { stream: true });
                buffer += chunk;

                const lines = buffer.split('\n');
                buffer = lines.pop() || '';

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed || !trimmed.startsWith('data: ')) continue;

                    const dataStr = trimmed.slice(6);
                    if (dataStr === '[DONE]') return;

                    try {
                        const event = JSON.parse(dataStr);
                        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
                            yield event.delta.text;
                        }
                    } catch (e) {
                        // Ignore parse errors for incomplete chunks
                    }
                }
            }
        } finally {
            reader.releaseLock();
        }
    }

    private async handleGemini(text: string, options: GenerateOptions): Promise<string> {
        const url = `${this.getGeminiBaseUrl()}/models/${encodeURIComponent(this.apiConfig!.modelName!)}:generateContent`;

        const payload = {
            ...geminiContents(text, options),
            generationConfig: {
                maxOutputTokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : undefined,
                temperature: options.temperature,
                topP: options.topP,
                topK: options.topK,
                stopSequences: Array.isArray(options.stop) ? options.stop : (options.stop ? [options.stop] : undefined),
                responseMimeType: options.responseFormat?.type === 'json_object' ? 'application/json' : undefined
            }
        };

        const response = await this.send(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiConfig!.apiKey ?? '', ...this.apiConfig!.headers },
            body: JSON.stringify(payload),
            signal: options.signal
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Gemini API Error (${response.status}): ${errorText}`);
        }

        const data = await response.json();
        return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    private async *handleGeminiStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        const url = `${this.getGeminiBaseUrl()}/models/${encodeURIComponent(this.apiConfig!.modelName!)}:streamGenerateContent?alt=sse`;

        const payload = {
            ...geminiContents(text, options),
            generationConfig: {
                maxOutputTokens: (options.maxTokens && options.maxTokens > 0) ? options.maxTokens : undefined,
                temperature: options.temperature,
                topP: options.topP,
                topK: options.topK,
                stopSequences: Array.isArray(options.stop) ? options.stop : (options.stop ? [options.stop] : undefined),
                responseMimeType: options.responseFormat?.type === 'json_object' ? 'application/json' : undefined
            }
        };

        const response = await this.send(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiConfig!.apiKey ?? '', ...this.apiConfig!.headers },
            body: JSON.stringify(payload),
            signal: options.signal
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Gemini API Error (${response.status}): ${errorText}`);
        }

        for await (const event of readSse(response)) {
            const text = event?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? '').join('');
            if (text) yield text;
        }
    }
}

type Role = 'system' | 'user' | 'assistant';

function conversation(text: string, options: GenerateOptions): Array<{ role: Role; content: string }> {
    return [...(options.messages ?? []), { role: 'user', content: text }];
}

/** OpenAI / Grok / OpenAI-compatible: system prompt first, then history, then the new user turn. */
export function openAIMessages(text: string, options: GenerateOptions): Array<{ role: Role; content: string }> {
    return [...(options.systemPrompt ? [{ role: 'system' as const, content: options.systemPrompt }] : []), ...conversation(text, options)];
}

/** Anthropic: system prompts go in the top-level `system` field. */
export function anthropicMessages(text: string, options: GenerateOptions) {
    const all = conversation(text, options);
    const system = [options.systemPrompt, ...all.filter(m => m.role === 'system').map(m => m.content)].filter(Boolean).join('\n\n');
    return {
        ...(system ? { system } : {}),
        messages: all.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: m.content })),
    };
}

/** Gemini: `systemInstruction` + contents with roles `user` / `model`. */
export function geminiContents(text: string, options: GenerateOptions) {
    const all = conversation(text, options);
    const system = [options.systemPrompt, ...all.filter(m => m.role === 'system').map(m => m.content)].filter(Boolean).join('\n\n');
    return {
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: all.filter(m => m.role !== 'system').map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    };
}

/** Parse a Server-Sent Events body into JSON payloads (`data: {...}` lines). Stops at `data: [DONE]`. */
export async function* readSse(response: Response): AsyncGenerator<any, void, unknown> {
    if (!response.body) throw new Error('ReadableStream not supported in this environment');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
        while (true) {
            const { done, value } = await reader.read();
            buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = done ? '' : lines.pop() ?? '';
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:')) continue;
                const data = trimmed.slice(5).trim();
                if (data === '[DONE]') return;
                try {
                    yield JSON.parse(data);
                } catch {
                    // Ignore keep-alives and malformed lines.
                }
            }
            if (done) return;
        }
    } finally {
        reader.releaseLock();
    }
}

function isBrowser(): boolean {
    return typeof (globalThis as any).window !== 'undefined' && typeof (globalThis as any).document !== 'undefined';
}
