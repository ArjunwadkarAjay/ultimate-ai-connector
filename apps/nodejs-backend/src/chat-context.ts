import { REASONING_EFFORTS, type ChatMessage, type FinishInfo, type ReasoningEffort } from '@ultimate-ai-connector/core';
import type { EngineManager } from './engine-manager.js';
import type { BackendConfig } from './config.js';

export type Message = ChatMessage;

export interface ChatRequest {
    message: string;
    messages?: Message[];
    summary?: string | null;
    documentContent?: string | null;
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    systemPrompt?: string | null;
    /** Cloud backends (API_KEY): how much the model reasons. Ignored by the on-device model. */
    effort?: ReasoningEffort;
    /** Cloud backends: 'fast' asks for the provider's fast mode. */
    speed?: 'standard' | 'fast';
}

export interface ChatResponse {
    response: string;
    updatedSummary: string | null;
    updatedHistory: Message[];
    model: string;
    engine: string;
    latencyMs: number;
    /** Why the reply ended ('max_tokens' = cut off). */
    stopReason?: FinishInfo['stopReason'];
    /** Tokens used (estimated for the on-device model). */
    usage?: FinishInfo['usage'];
}

export interface PreparedChat {
    /** The new user message (sent as the next turn). */
    message: string;
    /** Prior turns sent to the model (after summarisation). */
    history: Message[];
    systemPrompt: string;
    /** History to return to the client, including the new user message. */
    activeHistory: Message[];
    updatedSummary: string | null;
}

export class ValidationError extends Error {}

const ROLES = new Set(['user', 'assistant', 'system']);

/** Validate and normalise an untrusted request body. Throws ValidationError with a client-safe message. */
export function parseChatRequest(body: unknown, config: BackendConfig): ChatRequest {
    if (typeof body !== 'object' || body === null) throw new ValidationError('Request body must be a JSON object');
    const b = body as Record<string, unknown>;
    if (typeof b.message !== 'string' || !b.message.trim()) throw new ValidationError('Missing required field: message');
    if (b.message.length > config.maxInputChars) throw new ValidationError(`message exceeds ${config.maxInputChars} characters`);

    let messages: Message[] | undefined;
    if (b.messages !== undefined) {
        if (!Array.isArray(b.messages)) throw new ValidationError('messages must be an array');
        if (b.messages.length > config.maxHistoryMessages) throw new ValidationError(`messages exceeds ${config.maxHistoryMessages} entries`);
        messages = b.messages.map((m, i) => {
            if (typeof m !== 'object' || m === null || !ROLES.has((m as Message).role) || typeof (m as Message).content !== 'string') {
                throw new ValidationError(`messages[${i}] must be { role: 'user' | 'assistant' | 'system', content: string }`);
            }
            if ((m as Message).content.length > config.maxInputChars) throw new ValidationError(`messages[${i}].content is too long`);
            return { role: (m as Message).role, content: (m as Message).content };
        });
    }

    const optionalString = (key: string, max: number): string | null | undefined => {
        const value = b[key];
        if (value === undefined || value === null) return value as null | undefined;
        if (typeof value !== 'string') throw new ValidationError(`${key} must be a string`);
        if (value.length > max) throw new ValidationError(`${key} exceeds ${max} characters`);
        return value;
    };
    const number = (key: string, min: number, max: number): number | undefined => {
        const value = b[key];
        if (value === undefined || value === null) return undefined;
        if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
            throw new ValidationError(`${key} must be a number between ${min} and ${max}`);
        }
        return value;
    };
    const choice = <T extends string>(key: string, allowed: readonly T[]): T | undefined => {
        const value = b[key];
        if (value === undefined || value === null) return undefined;
        if (typeof value !== 'string' || !allowed.includes(value as T)) throw new ValidationError(`${key} must be one of ${allowed.join(', ')}`);
        return value as T;
    };

    return {
        message: b.message,
        messages,
        summary: optionalString('summary', config.maxInputChars),
        documentContent: optionalString('documentContent', config.maxDocumentChars),
        systemPrompt: optionalString('systemPrompt', config.maxInputChars),
        temperature: number('temperature', 0, 2),
        topP: number('topP', 0, 1),
        maxTokens: number('maxTokens', 1, config.maxTokensLimit),
        effort: choice('effort', REASONING_EFFORTS),
        speed: choice('speed', ['standard', 'fast'] as const),
    };
}

async function summarize(engine: EngineManager, config: BackendConfig, currentSummary: string | null, messages: Message[]): Promise<string> {
    const transcript = messages.map(m => `${m.role}: ${m.content}`).join('\n');
    const prompt = `${currentSummary ? `Previous summary: ${currentSummary}\n\n` : ''}Conversation:\n${transcript}\n\n` +
        `Summarise the conversation above in under ${config.summaryMaxTokens} tokens. Keep key facts, user preferences and open questions.`;
    const result = await engine.generate(prompt, {
        maxTokens: config.summaryMaxTokens,
        temperature: 0.3,
        systemPrompt: 'You write concise, factual conversation summaries.',
    });
    return result.content.trim();
}

/**
 * Turn a chat request into a system prompt + message history for the engine's chat template.
 * Long histories are summarised so the context window is not exceeded.
 */
export async function prepareChatContext(request: ChatRequest, engine: EngineManager, config: BackendConfig): Promise<PreparedChat> {
    const prior: Message[] = (request.messages ?? []).filter(m => m.role !== 'system');
    const extraSystem = (request.messages ?? []).filter(m => m.role === 'system').map(m => m.content);
    let updatedSummary = request.summary ?? null;
    let history = prior;

    if (prior.length + 1 > config.summaryThreshold) {
        const keep = Math.max(0, config.retentionCount - 1);
        const older = prior.slice(0, prior.length - keep);
        history = prior.slice(prior.length - keep);
        updatedSummary = await summarize(engine, config, updatedSummary, older);
    }

    const parts = [request.systemPrompt || 'You are a helpful AI assistant.', ...extraSystem];
    if (updatedSummary) parts.push(`Summary of the earlier conversation:\n${updatedSummary}`);
    if (request.documentContent) parts.push(`Reference document provided by the user:\n<document>\n${request.documentContent}\n</document>`);

    return {
        message: request.message,
        history,
        systemPrompt: parts.join('\n\n'),
        activeHistory: [...history, { role: 'user', content: request.message }],
        updatedSummary,
    };
}
