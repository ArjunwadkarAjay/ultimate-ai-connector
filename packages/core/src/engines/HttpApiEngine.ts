import {
    AbstractInferenceEngine,
    InitializeOptions,
    GenerateOptions,
    GenerateResponse,
    ApiConfig,
    FinishInfo,
    ReasoningEffort,
    StopReason,
} from '../engine.js';
import { BRIDGE_COMMAND } from '@ultimate-ai-connector/bridge-client';

/** The wire format a provider speaks. */
export type ApiFormat = 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini';

/** Which request format `provider` uses. */
export function apiFormat(provider: ApiConfig['provider']): ApiFormat {
    switch (provider) {
        case 'openai':
        case 'custom': // Any OpenAI-compatible server (vLLM, Ollama, LM Studio, llama.cpp server, ...)
        case 'openai-compatible':
        case 'grok': // The Grok API speaks OpenAI Chat Completions
            return 'openai-chat';
        case 'anthropic':
        case 'anthropic-compatible':
            return 'anthropic';
        case 'gemini':
            return 'gemini';
        case 'openai-responses':
            return 'openai-responses';
        default:
            throw new Error(`Unsupported provider: ${provider}`);
    }
}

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

    async generate(text: string, options: GenerateOptions = {}): Promise<GenerateResponse> {
        if (!this.initialized || !this.apiConfig) {
            throw new Error('HttpApiEngine not initialized');
        }

        const startTime = Date.now();
        let content = '';
        let finish: FinishInfo = {};

        try {
            switch (apiFormat(this.apiConfig.provider)) {
                case 'openai-chat':
                    ({ content, finish } = await this.handleOpenAI(text, options));
                    break;
                case 'anthropic':
                    ({ content, finish } = await this.handleAnthropic(text, options));
                    break;
                case 'gemini':
                    ({ content, finish } = await this.handleGemini(text, options));
                    break;
                case 'openai-responses':
                    // Some Responses routes (e.g. ChatGPT plan usage) only stream; collect the stream.
                    for await (const chunk of this.handleResponsesStream(text, options, finish)) content += chunk;
                    break;
            }
        } catch (error: any) {
            throw withPrefix('API generation failed', error);
        }

        options.onFinish?.(finish);
        return {
            content,
            latency: Date.now() - startTime,
            engine: 'http-api',
            ...definedOnly({ stopReason: finish.stopReason, usage: finish.usage, model: finish.model }),
        };
    }

    async *generateStream(text: string, options: GenerateOptions = {}): AsyncGenerator<string, void, unknown> {
        if (!this.initialized || !this.apiConfig) {
            throw new Error('HttpApiEngine not initialized');
        }

        const finish: FinishInfo = {};
        try {
            switch (apiFormat(this.apiConfig.provider)) {
                case 'openai-chat':
                    yield* this.handleOpenAIStream(text, options, finish);
                    break;
                case 'anthropic':
                    yield* this.handleAnthropicStream(text, options, finish);
                    break;
                case 'gemini':
                    yield* this.handleGeminiStream(text, options, finish);
                    break;
                case 'openai-responses':
                    yield* this.handleResponsesStream(text, options, finish);
                    break;
            }
        } catch (error: any) {
            throw withPrefix('API streaming failed', error);
        }
        options.onFinish?.(finish);
    }

    /** The models this key may use, as the provider lists them (`GET /models`). */
    async listModels(options: { signal?: AbortSignal } = {}): Promise<ApiModel[]> {
        if (!this.apiConfig) throw new Error('HttpApiEngine not initialized');
        return listApiModels(this.apiConfig, options);
    }

    /** The provider and model this engine talks to. */
    getApiConfig(): Omit<ApiConfig, 'apiKey'> | null {
        if (!this.apiConfig) return null;
        const { apiKey: _key, ...rest } = this.apiConfig;
        return rest;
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

    private async handleOpenAI(text: string, options: GenerateOptions): Promise<{ content: string; finish: FinishInfo }> {
        const response = await send(openAIBaseUrl(this.apiConfig!) + '/chat/completions', {
            method: 'POST',
            headers: openAIHeaders(this.apiConfig!),
            body: JSON.stringify(openAIChatBody(this.apiConfig!, text, options, false)),
            signal: options.signal
        });

        if (!response.ok) throw await httpError('OpenAI/Grok', response);

        const data = await response.json();
        const choice = data?.choices?.[0];
        return {
            content: choice?.message?.content || '',
            finish: definedOnly({ stopReason: openAIStopReason(choice?.finish_reason), usage: openAIUsage(data?.usage), model: data?.model }),
        };
    }

    private async *handleOpenAIStream(text: string, options: GenerateOptions, finish: FinishInfo): AsyncGenerator<string, void, unknown> {
        const response = await send(openAIBaseUrl(this.apiConfig!) + '/chat/completions', {
            method: 'POST',
            headers: openAIHeaders(this.apiConfig!),
            body: JSON.stringify(openAIChatBody(this.apiConfig!, text, options, true)),
            signal: options.signal
        });

        if (!response.ok) throw await httpError('OpenAI/Grok', response);

        for await (const event of readSse(response)) {
            // OpenRouter and some compatible servers report failures inside the stream.
            if (event?.error) throw new ApiRequestError(`OpenAI/Grok API Error (stream): ${event.error.message ?? JSON.stringify(event.error)}`, typeof event.error.code === 'number' ? event.error.code : undefined);
            if (typeof event?.model === 'string') finish.model = event.model;
            const reason = openAIStopReason(event?.choices?.[0]?.finish_reason);
            if (reason) finish.stopReason = reason;
            const usage = openAIUsage(event?.usage);
            if (usage) finish.usage = usage;
            const content = event?.choices?.[0]?.delta?.content;
            if (content) yield content;
        }
    }

    /**
     * OpenAI Responses API, streamed. Sends only the fields every Responses route accepts
     * (ChatGPT plan usage rejects sampling settings and `max_output_tokens`), with `store: false`.
     */
    private async *handleResponsesStream(text: string, options: GenerateOptions, finish: FinishInfo): AsyncGenerator<string, void, unknown> {
        const response = await send(openAIBaseUrl(this.apiConfig!) + '/responses', {
            method: 'POST',
            headers: openAIHeaders(this.apiConfig!),
            body: JSON.stringify(responsesBody(this.apiConfig!, text, options)),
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
                Object.assign(finish, responsesFinish(event.response), { stopReason: reason === 'max_output_tokens' ? 'max_tokens' : reason });
            } else if (event?.type === 'response.completed') {
                Object.assign(finish, responsesFinish(event.response), { stopReason: 'end' });
            }
        }
    }

    private async handleAnthropic(text: string, options: GenerateOptions): Promise<{ content: string; finish: FinishInfo }> {
        const response = await send(anthropicBaseUrl(this.apiConfig!) + '/v1/messages', {
            method: 'POST',
            headers: anthropicHeaders(this.apiConfig!),
            body: JSON.stringify(anthropicBody(this.apiConfig!, text, options, false)),
            signal: options.signal
        });

        if (!response.ok) throw await httpError('Anthropic', response);

        const data = await response.json();
        if (data.stop_reason === 'refusal') throw new ApiRequestError('Anthropic API Error: the model declined this request (stop_reason "refusal")');
        // Join every text block: a reply can start with a thinking block or have several text blocks.
        // Compatible gateways sometimes leave out `type` on text blocks, so a block with only `text` counts too.
        const content = (Array.isArray(data.content) ? data.content : [])
            .filter((b: { type?: string; text?: unknown }) => b?.type === 'text' || (b?.type === undefined && typeof b?.text === 'string'))
            .map((b: { text?: string }) => b.text ?? '')
            .join('');
        return { content, finish: definedOnly({ stopReason: anthropicStopReason(data.stop_reason), usage: anthropicUsage(data.usage), model: data.model }) };
    }

    private async *handleAnthropicStream(text: string, options: GenerateOptions, finish: FinishInfo): AsyncGenerator<string, void, unknown> {
        const response = await send(anthropicBaseUrl(this.apiConfig!) + '/v1/messages', {
            method: 'POST',
            headers: anthropicHeaders(this.apiConfig!),
            body: JSON.stringify(anthropicBody(this.apiConfig!, text, options, true)),
            signal: options.signal
        });

        if (!response.ok) throw await httpError('Anthropic', response);

        for await (const event of readSse(response)) {
            if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') yield event.delta.text;
            else if (event?.type === 'message_start') {
                if (typeof event.message?.model === 'string') finish.model = event.message.model;
                const usage = anthropicUsage(event.message?.usage);
                if (usage) finish.usage = usage;
            } else if (event?.type === 'message_delta') {
                if (event.delta?.stop_reason === 'refusal') {
                    throw new ApiRequestError('Anthropic API Error: the model declined this request (stop_reason "refusal")');
                }
                const reason = anthropicStopReason(event.delta?.stop_reason);
                if (reason) finish.stopReason = reason;
                // message_delta carries the final output count (and, on some servers, the input counts again).
                const usage = anthropicUsage(event.usage);
                if (usage) finish.usage = { ...finish.usage, ...usage };
            } else if (event?.type === 'error') {
                // Errors after the stream started (e.g. overloaded_error) arrive as an event, not an HTTP status.
                const type = event.error?.type;
                throw new ApiRequestError(`Anthropic API Error (stream): ${type ? `${type}: ` : ''}${event.error?.message ?? 'unknown error'}`, type === 'overloaded_error' ? 529 : undefined);
            }
        }
    }

    private async handleGemini(text: string, options: GenerateOptions): Promise<{ content: string; finish: FinishInfo }> {
        const url = `${geminiBaseUrl(this.apiConfig!)}/models/${encodeURIComponent(this.apiConfig!.modelName!)}:generateContent`;
        const response = await send(url, {
            method: 'POST',
            headers: geminiHeaders(this.apiConfig!),
            body: JSON.stringify(geminiBody(text, options)),
            signal: options.signal
        });

        if (!response.ok) throw await httpError('Gemini', response);

        const data = await response.json();
        return { content: geminiText(data), finish: geminiFinish(data) };
    }

    private async *handleGeminiStream(text: string, options: GenerateOptions, finish: FinishInfo): AsyncGenerator<string, void, unknown> {
        const url = `${geminiBaseUrl(this.apiConfig!)}/models/${encodeURIComponent(this.apiConfig!.modelName!)}:streamGenerateContent?alt=sse`;
        const response = await send(url, {
            method: 'POST',
            headers: geminiHeaders(this.apiConfig!),
            body: JSON.stringify(geminiBody(text, options)),
            signal: options.signal
        });

        if (!response.ok) throw await httpError('Gemini', response);

        for await (const event of readSse(response)) {
            Object.assign(finish, geminiFinish(event));
            const text = geminiText(event);
            if (text) yield text;
        }
    }
}

// ============================================================================
// Request bodies: one function per format, so every option maps in one place.
// ============================================================================

const positive = (value: number | undefined) => (value !== undefined && value > 0 ? value : undefined);

/** api.openai.com itself (not a compatible server): it wants `max_completion_tokens` and `safety_identifier`. */
function isOfficialOpenAI(config: ApiConfig): boolean {
    return config.provider === 'openai' && (!config.baseUrl || /(^|\.)api\.openai\.com/.test(hostOf(config.baseUrl)));
}

/** Anthropic takes low…max; OpenAI's lighter levels map to its lightest. */
export function anthropicEffort(effort: ReasoningEffort): Exclude<ReasoningEffort, 'none' | 'minimal'> {
    return effort === 'none' || effort === 'minimal' ? 'low' : effort;
}

/** OpenAI Chat Completions request body (also Grok and any OpenAI-compatible server). */
export function openAIChatBody(config: ApiConfig, text: string, options: GenerateOptions, stream: boolean): Record<string, unknown> {
    const official = isOfficialOpenAI(config);
    const maxTokens = positive(options.maxTokens);
    return withExtra({
        model: config.modelName,
        messages: openAIMessages(text, options),
        // api.openai.com deprecated `max_tokens` (reasoning models reject it); compatible servers still read it.
        ...(maxTokens !== undefined ? (official ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }) : {}),
        temperature: options.temperature,
        top_p: options.topP,
        presence_penalty: options.presencePenalty,
        frequency_penalty: options.frequencyPenalty,
        stop: options.stop,
        seed: options.seed,
        response_format: options.jsonSchema
            ? { type: 'json_schema', json_schema: { name: options.jsonSchema.name ?? 'response', schema: options.jsonSchema.schema, strict: options.jsonSchema.strict ?? true } }
            : options.responseFormat,
        logit_bias: options.logitBias,
        reasoning_effort: options.effort,
        service_tier: options.speed === 'fast' ? 'fast' : undefined,
        ...(options.userId ? (official ? { safety_identifier: options.userId } : { user: options.userId }) : {}),
        stream,
        // Usage arrives in a last chunk only when asked for.
        ...(stream && options.onFinish ? { stream_options: { include_usage: true } } : {}),
    }, options.extraBody);
}

/** OpenAI Responses request body. Leaves out what the ChatGPT-plan route rejects (sampling, max_output_tokens). */
export function responsesBody(config: ApiConfig, text: string, options: GenerateOptions): Record<string, unknown> {
    return withExtra({
        model: config.modelName,
        ...responsesInput(text, options),
        ...(options.effort ? { reasoning: { effort: options.effort } } : {}),
        ...(options.jsonSchema ? { text: { format: { type: 'json_schema', name: options.jsonSchema.name ?? 'response', schema: options.jsonSchema.schema, strict: options.jsonSchema.strict ?? true } } } : {}),
        service_tier: options.speed === 'fast' ? 'fast' : undefined,
        safety_identifier: options.userId,
        store: false,
        stream: true,
    }, options.extraBody);
}

/** Anthropic Messages request body (also any Anthropic-compatible server). */
export function anthropicBody(config: ApiConfig, text: string, options: GenerateOptions, stream: boolean): Record<string, unknown> {
    const outputConfig = {
        ...(options.effort ? { effort: anthropicEffort(options.effort) } : {}),
        ...(options.jsonSchema ? { format: { type: 'json_schema', schema: options.jsonSchema.schema } } : {}),
    };
    return withExtra({
        model: config.modelName,
        ...anthropicMessages(text, options),
        max_tokens: positive(options.maxTokens) ?? 4096, // Anthropic requires max_tokens
        temperature: options.temperature,
        top_p: options.topP,
        top_k: options.topK,
        stop_sequences: Array.isArray(options.stop) ? options.stop : (options.stop ? [options.stop] : undefined),
        ...(Object.keys(outputConfig).length ? { output_config: outputConfig } : {}),
        speed: options.speed === 'fast' ? 'fast' : undefined,
        ...(options.userId ? { metadata: { user_id: options.userId } } : {}),
        stream,
    }, options.extraBody);
}

/** Gemini generateContent request body. */
export function geminiBody(text: string, options: GenerateOptions): Record<string, unknown> {
    const json = options.jsonSchema || options.responseFormat?.type === 'json_object';
    return withExtra({
        ...geminiContents(text, options),
        generationConfig: {
            maxOutputTokens: positive(options.maxTokens),
            temperature: options.temperature,
            topP: options.topP,
            topK: options.topK,
            stopSequences: Array.isArray(options.stop) ? options.stop : (options.stop ? [options.stop] : undefined),
            responseMimeType: json ? 'application/json' : undefined,
            responseJsonSchema: options.jsonSchema?.schema,
        }
    }, options.extraBody);
}

/** `extraBody` goes last, so it can add any field or replace one of ours. */
function withExtra(body: Record<string, unknown>, extra: Record<string, unknown> | undefined): Record<string, unknown> {
    return extra ? { ...body, ...extra } : body;
}

// ============================================================================
// Replies: why they ended and what they cost, in one vocabulary.
// ============================================================================

function openAIStopReason(reason: unknown): StopReason | undefined {
    if (typeof reason !== 'string' || !reason) return undefined;
    return ({ stop: 'end', length: 'max_tokens', tool_calls: 'tool_use', function_call: 'tool_use' } as Record<string, StopReason>)[reason] ?? reason;
}

function anthropicStopReason(reason: unknown): StopReason | undefined {
    if (typeof reason !== 'string' || !reason) return undefined;
    return reason === 'end_turn' ? 'end' : reason;
}

function openAIUsage(usage: any): FinishInfo['usage'] {
    if (!usage || typeof usage !== 'object') return undefined;
    return definedOnly({ inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens, cachedInputTokens: usage.prompt_tokens_details?.cached_tokens });
}

/** Anthropic counts cached prompt tokens apart from `input_tokens`; add them so inputTokens is the whole prompt. */
function anthropicUsage(usage: any): FinishInfo['usage'] {
    if (!usage || typeof usage !== 'object') return undefined;
    const read = typeof usage.cache_read_input_tokens === 'number' ? usage.cache_read_input_tokens : undefined;
    const write = typeof usage.cache_creation_input_tokens === 'number' ? usage.cache_creation_input_tokens : undefined;
    return definedOnly({
        inputTokens: typeof usage.input_tokens === 'number' ? usage.input_tokens + (read ?? 0) + (write ?? 0) : undefined,
        outputTokens: usage.output_tokens,
        cachedInputTokens: read,
        cacheWriteTokens: write,
    });
}

function responsesFinish(response: any): FinishInfo {
    const usage = response?.usage;
    return definedOnly({
        model: response?.model,
        usage: usage ? definedOnly({ inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, cachedInputTokens: usage.input_tokens_details?.cached_tokens }) : undefined,
    });
}

function geminiText(data: any): string {
    const parts = data?.candidates?.[0]?.content?.parts;
    // Skip thought summaries; join every text part.
    return Array.isArray(parts) ? parts.filter((part: { thought?: boolean }) => !part?.thought).map((part: { text?: string }) => part?.text ?? '').join('') : '';
}

function geminiFinish(data: any): FinishInfo {
    const reason = data?.candidates?.[0]?.finishReason;
    const usage = data?.usageMetadata;
    return definedOnly({
        stopReason: typeof reason === 'string' ? ({ STOP: 'end', MAX_TOKENS: 'max_tokens', SAFETY: 'content_filter', PROHIBITED_CONTENT: 'content_filter' } as Record<string, StopReason>)[reason] ?? reason.toLowerCase() : undefined,
        usage: usage ? definedOnly({ inputTokens: usage.promptTokenCount, outputTokens: usage.candidatesTokenCount, cachedInputTokens: usage.cachedContentTokenCount }) : undefined,
        model: data?.modelVersion,
    });
}

function numberOr(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function definedOnly<T extends Record<string, unknown>>(value: T): T {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

// ============================================================================
// Model lists
// ============================================================================

export interface ApiModel {
    id: string;
    name: string;
    /** Longest prompt the model takes, in tokens, when the provider says (Anthropic, Gemini, OpenRouter). */
    contextWindow?: number;
    /** Longest reply, in tokens, when the provider says. */
    maxOutputTokens?: number;
}

/**
 * The models a key may use, from the provider's own list (`GET /models`): for a model picker
 * before or after connecting. Compatible servers that have no list return an error.
 */
export async function listApiModels(config: ApiConfig, options: { signal?: AbortSignal } = {}): Promise<ApiModel[]> {
    const format = apiFormat(config.provider);
    if (format === 'anthropic') {
        const models: ApiModel[] = [];
        let after: string | undefined;
        for (let page = 0; page < 10; page++) {
            const url = `${anthropicBaseUrl(config)}/v1/models?limit=1000${after ? `&after_id=${encodeURIComponent(after)}` : ''}`;
            const response = await send(url, { headers: anthropicHeaders(config), signal: options.signal });
            if (!response.ok) throw await httpError('Anthropic', response);
            const data = await response.json();
            for (const model of Array.isArray(data?.data) ? data.data : []) {
                if (typeof model?.id !== 'string') continue;
                models.push(definedOnly({ id: model.id, name: typeof model.display_name === 'string' ? model.display_name : model.id, contextWindow: numberOr(model.max_input_tokens), maxOutputTokens: numberOr(model.max_tokens) }));
            }
            if (!data?.has_more || !data?.last_id) break;
            after = data.last_id;
        }
        return models;
    }
    if (format === 'gemini') {
        const models: ApiModel[] = [];
        let token: string | undefined;
        for (let page = 0; page < 10; page++) {
            const url = `${geminiBaseUrl(config)}/models?pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
            const response = await send(url, { headers: geminiHeaders(config), signal: options.signal });
            if (!response.ok) throw await httpError('Gemini', response);
            const data = await response.json();
            for (const model of Array.isArray(data?.models) ? data.models : []) {
                const methods: unknown = model?.supportedGenerationMethods;
                if (typeof model?.name !== 'string' || (Array.isArray(methods) && !methods.includes('generateContent'))) continue;
                const id = model.name.replace(/^models\//, '');
                models.push(definedOnly({ id, name: typeof model.displayName === 'string' ? model.displayName : id, contextWindow: numberOr(model.inputTokenLimit), maxOutputTokens: numberOr(model.outputTokenLimit) }));
            }
            if (!data?.nextPageToken) break;
            token = data.nextPageToken;
        }
        return models;
    }
    const response = await send(`${openAIBaseUrl(config)}/models`, { headers: openAIHeaders(config), signal: options.signal });
    if (!response.ok) throw await httpError('OpenAI/Grok', response);
    const data = await response.json();
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    return list
        .filter((model: { id?: unknown }) => typeof model?.id === 'string')
        // OpenAI lists ids only; OpenRouter and some servers add a name and the context length.
        .map((model: { id: string; name?: unknown; context_length?: unknown; top_provider?: { max_completion_tokens?: unknown } }) => definedOnly({
            id: model.id,
            name: typeof model.name === 'string' && model.name ? model.name : model.id,
            contextWindow: numberOr(model.context_length),
            maxOutputTokens: numberOr(model.top_provider?.max_completion_tokens),
        }))
        .sort((a: ApiModel, b: ApiModel) => a.id.localeCompare(b.id));
}

// ============================================================================
// Endpoints and headers
// ============================================================================

function openAIBaseUrl(config: ApiConfig): string {
    if (config.baseUrl) return config.baseUrl.replace(/\/$/, '');
    if (config.provider === 'grok') return 'https://api.x.ai/v1';
    return 'https://api.openai.com/v1';
}

function anthropicBaseUrl(config: ApiConfig): string {
    return (config.baseUrl || 'https://api.anthropic.com').replace(/\/$/, '');
}

function geminiBaseUrl(config: ApiConfig): string {
    return (config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
}

function openAIHeaders(config: ApiConfig): Record<string, string> {
    return {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
        ...config.headers,
    };
}

function anthropicHeaders(config: ApiConfig): Record<string, string> {
    return {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { 'x-api-key': config.apiKey } : {}),
        'anthropic-version': '2023-06-01',
        // Anthropic only answers browser (CORS) requests that opt in. Bring-your-own-key apps run in the
        // user's browser with the user's key; never ship your own key in a page.
        ...(isBrowser() ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {}),
        ...config.headers,
    };
}

function geminiHeaders(config: ApiConfig): Record<string, string> {
    return { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey ?? '', ...config.headers };
}

function hostOf(url: string): string {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}

/** fetch with a clear message when the request never reaches the server (offline, or blocked by CORS in a browser). */
async function send(url: string, init: RequestInit): Promise<Response> {
    try {
        return await fetch(url, init);
    } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') throw error;
        const hint = isBrowser()
            ? ` Some providers do not accept requests from browsers (CORS): use a provider that does, the local bridge's "byok" agent (${BRIDGE_COMMAND}), or your own server.`
            : '';
        throw new Error(`Could not reach ${hostOf(url)}: ${(error as Error)?.message ?? error}.${hint}`);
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
