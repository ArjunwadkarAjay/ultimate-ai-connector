import { AbstractInferenceEngine, InitializeOptions, GenerateOptions, GenerateResponse, ApiConfig, ReasoningEffort } from '../engine.js';
/** The wire format a provider speaks. */
export type ApiFormat = 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini';
/** Which request format `provider` uses. */
export declare function apiFormat(provider: ApiConfig['provider']): ApiFormat;
export declare class HttpApiEngine extends AbstractInferenceEngine {
    private apiConfig;
    constructor();
    initialize(options?: InitializeOptions): Promise<void>;
    generate(text: string, options?: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    /** The models this key may use, as the provider lists them (`GET /models`). */
    listModels(options?: {
        signal?: AbortSignal;
    }): Promise<ApiModel[]>;
    /** The provider and model this engine talks to. */
    getApiConfig(): Omit<ApiConfig, 'apiKey'> | null;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
    private handleOpenAI;
    private handleOpenAIStream;
    /**
     * OpenAI Responses API, streamed. Sends only the fields every Responses route accepts
     * (ChatGPT plan usage rejects sampling settings and `max_output_tokens`), with `store: false`.
     */
    private handleResponsesStream;
    private handleAnthropic;
    private handleAnthropicStream;
    private handleGemini;
    private handleGeminiStream;
}
/** Anthropic takes low…max; OpenAI's lighter levels map to its lightest. */
export declare function anthropicEffort(effort: ReasoningEffort): Exclude<ReasoningEffort, 'none' | 'minimal'>;
/** OpenAI Chat Completions request body (also Grok and any OpenAI-compatible server). */
export declare function openAIChatBody(config: ApiConfig, text: string, options: GenerateOptions, stream: boolean): Record<string, unknown>;
/** OpenAI Responses request body. Leaves out what the ChatGPT-plan route rejects (sampling, max_output_tokens). */
export declare function responsesBody(config: ApiConfig, text: string, options: GenerateOptions): Record<string, unknown>;
/** Anthropic Messages request body (also any Anthropic-compatible server). */
export declare function anthropicBody(config: ApiConfig, text: string, options: GenerateOptions, stream: boolean): Record<string, unknown>;
/** Gemini generateContent request body. */
export declare function geminiBody(text: string, options: GenerateOptions): Record<string, unknown>;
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
export declare function listApiModels(config: ApiConfig, options?: {
    signal?: AbortSignal;
}): Promise<ApiModel[]>;
type Role = 'system' | 'user' | 'assistant';
/** OpenAI / Grok / OpenAI-compatible: system prompt first, then history, then the new user turn. */
export declare function openAIMessages(text: string, options: GenerateOptions): Array<{
    role: Role;
    content: string;
}>;
/** OpenAI Responses: system prompts go in `instructions`; history and the new turn in `input`. */
export declare function responsesInput(text: string, options: GenerateOptions): {
    input: {
        role: Role;
        content: string;
    }[];
    instructions?: string | undefined;
};
/** Anthropic: system prompts go in the top-level `system` field. */
export declare function anthropicMessages(text: string, options: GenerateOptions): {
    messages: {
        role: Role;
        content: string;
    }[];
    system?: string | undefined;
};
/** Gemini: `systemInstruction` + contents with roles `user` / `model`. */
export declare function geminiContents(text: string, options: GenerateOptions): {
    contents: {
        role: string;
        parts: {
            text: string;
        }[];
    }[];
    systemInstruction?: {
        parts: {
            text: string;
        }[];
    } | undefined;
};
/** Parse a Server-Sent Events body into JSON payloads (`data: {...}` lines). Stops at `data: [DONE]`. */
export declare function readSse(response: Response): AsyncGenerator<any, void, unknown>;
/** A provider request that failed. `status` is the HTTP status when there is one (429 = rate limited). */
export declare class ApiRequestError extends Error {
    readonly status?: number | undefined;
    readonly retryAfterSeconds?: number | undefined;
    constructor(message: string, status?: number | undefined, retryAfterSeconds?: number | undefined);
}
export {};
