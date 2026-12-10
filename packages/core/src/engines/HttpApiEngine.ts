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
                case 'openai-responses':
                    // Some Responses routes (e.g. ChatGPT plan usage) only stream; collect the stream.
                    for await (const chunk of this.handleResponsesStream(text, options)) content += chunk;
                    break;
                default:
                    throw new Error(`Unsupported provider: ${this.apiConfig.provider}`);
            }
        } catch (error: any) {
            throw withPrefix('API generation failed', error);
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
                case 'openai-responses':
                    yield* this.handleResponsesStream(text, options);
                    break;
                default:
                    throw new Error(`Unsupported provider for streaming: ${this.apiConfig.provider}`);
            }
        } catch (error: any) {
            throw withPrefix('API streaming failed', error);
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

        if (!response.ok) throw await httpError('OpenAI/Grok', response);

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

        if (!response.ok) throw await httpError('OpenAI/Grok', response);

        for await (const event of readSse(response)) {
            // OpenRouter and some compatible servers report failures inside the stream.
            if (event?.error) throw new ApiRequestError(`OpenAI/Grok API Error (stream): ${event.error.message ?? JSON.stringify(event.error)}`, typeof event.error.code === 'number' ? event.error.code : undefined);
            const content = event?.choices?.[0]?.delta?.content;
            if (content) yield content;
        }
    }

    /**
     * OpenAI Responses API, streamed. Sends only the fields every Responses route accepts
     * (ChatGPT plan usage rejects sampling settings and `max_output_tokens`), with `store: false`.
     */
    private async *handleResponsesStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        const url = this.getOpenAIBaseUrl() + '/responses';
        const response = await this.send(url, {
            method: 'POST',
            headers: this.openAIHeaders(),
            body: JSON.stringify({ model: this.apiConfig!.modelName, ...responsesInput(text, options), store: false, stream: true }),
            signal: options.signal,
        });
        if (!response.ok) throw await httpError('OpenAI Responses', response);
        for await (const event of readSse(response)) {
            if (event?.type === 'response.output_text.delta' && typeof event.delta === 'string') yield event.delta;
            else if (event?.type === 'error' || event?.type === 'response.failed') {
                const error = event.error ?? event.response?.error;
                throw new ApiRequestError(`OpenAI Responses API Error (stream): ${error?.message ?? JSON.stringify(error ?? event)}`, typeof error?.status === 'number' ? error.status : undefined);
            } else if (event?.type === 'response.incomplete') {
                const reason = event.response?.incomplete_details?.reason;
                if (reason === 'content_filter') throw new ApiRequestError('OpenAI Responses API Error: the reply was stopped by the content filter');
            }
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

        if (!response.ok) throw await httpError('Anthropic', response);

        const data = await response.json();
        if (data.stop_reason === 'refusal') throw new ApiRequestError('Anthropic API Error: the model declined this request (stop_reason "refusal")');
        // Join every text block: a reply can start with a thinking block or have several text blocks.
        // Compatible gateways sometimes leave out `type` on text blocks, so a block with only `text` counts too.
        return (Array.isArray(data.content) ? data.content : [])
            .filter((b: { type?: string; text?: unknown }) => b?.type === 'text' || (b?.type === undefined && typeof b?.text === 'string'))
            .map((b: { text?: string }) => b.text ?? '')
            .join('');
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

        if (!response.ok) throw await httpError('Anthropic', response);

        for await (const event of readSse(response)) {
            if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') yield event.delta.text;
            else if (event?.type === 'message_delta' && event.delta?.stop_reason === 'refusal') {
                throw new ApiRequestError('Anthropic API Error: the model declined this request (stop_reason "refusal")');
            } else if (event?.type === 'error') {
                // Errors after the stream started (e.g. overloaded_error) arrive as an event, not an HTTP status.
                const type = event.error?.type;
                throw new ApiRequestError(`Anthropic API Error (stream): ${type ? `${type}: ` : ''}${event.error?.message ?? 'unknown error'}`, type === 'overloaded_error' ? 529 : undefined);
            }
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

        if (!response.ok) throw await httpError('Gemini', response);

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

        if (!response.ok) throw await httpError('Gemini', response);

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

/** OpenAI Responses: system prompts go in `instructions`; history and the new turn in `input`. */
export function responsesInput(text: string, options: GenerateOptions) {
    const all = conversation(text, options);
    const instructions = [options.systemPrompt, ...all.filter(m => m.role === 'system').map(m => m.content)].filter(Boolean).join('\n\n');
    return {
        ...(instructions ? { instructions } : {}),
        input: all.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: m.content })),
    };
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

/** A provider request that failed. `status` is the HTTP status when there is one (429 = rate limited). */
export class ApiRequestError extends Error {
    constructor(message: string, readonly status?: number, readonly retryAfterSeconds?: number) {
        super(message);
        this.name = 'ApiRequestError';
    }
}

/** The provider's error body, with a plain hint for the failures users can fix themselves. */
async function httpError(provider: string, response: Response): Promise<ApiRequestError> {
    const body = (await response.text().catch(() => '')).slice(0, 2000);
    const retryHeader = response.headers?.get?.('retry-after');
    const retryAfter = retryHeader && /^\d+$/.test(retryHeader.trim()) ? Number(retryHeader) : undefined;
    const hint = response.status === 401
        ? ' The API key was rejected: check that it is correct and still active.'
        : response.status === 403
            ? ' The API key is not allowed to use this model or endpoint.'
            : response.status === 429
                ? ` Rate limited by ${provider}${retryAfter !== undefined ? `; retry after ${retryAfter}s` : '; wait and retry'}.`
                : '';
    return new ApiRequestError(`${provider} API Error (${response.status}): ${body}${hint}`, response.status, retryAfter);
}

/** Add context to an error and keep its status (and abort errors as they are). */
function withPrefix(prefix: string, error: any): Error {
    const message = `${prefix}: ${error?.message ?? error}`;
    return error instanceof ApiRequestError ? new ApiRequestError(message, error.status, error.retryAfterSeconds) : new Error(message);
}

function isBrowser(): boolean {
    return typeof (globalThis as any).window !== 'undefined' && typeof (globalThis as any).document !== 'undefined';
}
