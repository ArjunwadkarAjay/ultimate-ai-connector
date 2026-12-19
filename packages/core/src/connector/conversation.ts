import type { ChatMessage, FinishInfo, GenerateOptions, TokenUsage } from '../engine.js';

/** Token use added up over many requests. */
export interface UsageTotals {
    requests: number;
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    cacheWriteTokens: number;
    /** Some of the counts are estimates (engines that report no token counts). */
    estimated: boolean;
}

export const emptyUsageTotals = (): UsageTotals => ({ requests: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, estimated: false });

/** Add one finished request to `totals` (a new object). */
export function addUsage(totals: UsageTotals, info: FinishInfo): UsageTotals {
    const usage = info.usage ?? {};
    return {
        requests: totals.requests + 1,
        inputTokens: totals.inputTokens + (usage.inputTokens ?? 0),
        outputTokens: totals.outputTokens + (usage.outputTokens ?? 0),
        cachedInputTokens: totals.cachedInputTokens + (usage.cachedInputTokens ?? 0),
        cacheWriteTokens: totals.cacheWriteTokens + (usage.cacheWriteTokens ?? 0),
        estimated: totals.estimated || Boolean(info.estimated),
    };
}

/** About 4 characters a token: good enough for a context meter, not for billing. */
export function estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
}

/** Estimated prompt tokens of a request: system prompt, history and the new turn. */
export function estimatePromptTokens(text: string, options: Pick<GenerateOptions, 'systemPrompt' | 'messages'> = {}): number {
    const history = (options.messages ?? []).reduce((sum, message) => sum + estimateTokens(message.content) + 4, 0);
    return estimateTokens(options.systemPrompt ?? '') + history + estimateTokens(text) + 4;
}

/** How full a conversation's context is, and what it has used so far. */
export interface ContextStatus {
    /** Tokens in the context after the last turn (prompt + reply), or the estimate before any turn. */
    usedTokens: number;
    /** The model's context window, when known. */
    contextWindow?: number;
    /** usedTokens / contextWindow, 0…1, when the window is known. */
    fraction?: number;
    /** usedTokens is an estimate. */
    estimated: boolean;
    /** Every request of this conversation, added up. */
    totals: UsageTotals;
    /** What the last turn reported. */
    lastTurn?: FinishInfo;
    /** Turns dropped from the start to stay inside the window (`trim`). */
    trimmedMessages: number;
    messages: number;
}

/** What a Conversation needs from an engine: any engine or `UltimateAIConnector` will do. */
export interface ConversationEngine {
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    /** The context window of the current model, when known. */
    getContextWindow?(): number | undefined;
}

export interface ConversationOptions {
    systemPrompt?: string;
    /** Start from these turns (e.g. a conversation saved with `toJSON()`). */
    messages?: ChatMessage[];
    /** Options for every request (maxTokens, effort, temperature…); per-call options win. */
    generateOptions?: Omit<GenerateOptions, 'messages' | 'systemPrompt'>;
    /** Override the context window (when the engine does not know it). */
    contextWindow?: number;
    /**
     * Drop the oldest turns before a request that would not fit in the context window (default
     * true). The window must be known; the reply's `maxTokens` (or 1024) is kept free.
     */
    trim?: boolean;
}

export interface ConversationReply {
    content: string;
    finish: FinishInfo;
}

/**
 * A conversation with memory: keeps the turns, sends them with each request, and tracks how full
 * the context is and how many tokens every turn used. Works with every source (device, key,
 * account, agent); engines that report no counts get estimates.
 *
 *     const chat = ai.conversation({ systemPrompt: 'Be brief.' });
 *     for await (const chunk of chat.stream('Hello')) print(chunk);
 *     chat.getContext(); // { usedTokens, contextWindow, fraction, totals, … }
 */
export class Conversation {
    private turns: ChatMessage[];
    private totals = emptyUsageTotals();
    private last: FinishInfo | undefined;
    private trimmed = 0;
    private listeners = new Set<(status: ContextStatus) => void>();

    constructor(private readonly engine: ConversationEngine, private readonly options: ConversationOptions = {}) {
        this.turns = [...(options.messages ?? [])];
    }

    /** The turns so far (a copy). */
    get messages(): ChatMessage[] {
        return [...this.turns];
    }

    /** Send the user's turn and stream the reply; both are added to the conversation when it finishes. */
    async *stream(text: string, options: Omit<GenerateOptions, 'messages' | 'systemPrompt'> = {}): AsyncGenerator<string, void, unknown> {
        const merged = { ...this.options.generateOptions, ...options };
        this.trimToFit(text, merged.maxTokens);
        let reply = '';
        let finish: FinishInfo | undefined;
        const history = [...this.turns];
        for await (const chunk of this.engine.generateStream(text, {
            ...merged,
            systemPrompt: this.options.systemPrompt,
            messages: history,
            onFinish: info => {
                finish = info;
                merged.onFinish?.(info);
            },
        })) {
            reply += chunk;
            yield chunk;
        }
        this.turns.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
        this.record(finish ?? this.estimate(text, history, reply));
    }

    /** Send the user's turn and wait for the whole reply. */
    async send(text: string, options: Omit<GenerateOptions, 'messages' | 'systemPrompt'> = {}): Promise<ConversationReply> {
        let content = '';
        for await (const chunk of this.stream(text, options)) content += chunk;
        return { content, finish: this.last ?? {} };
    }

    /** How full the context is and what the conversation has used. */
    getContext(): ContextStatus {
        const contextWindow = this.contextWindow();
        const reported = this.last?.context?.usedTokens ?? sumUsage(this.last?.usage);
        const usedTokens = reported ?? estimatePromptTokens('', { systemPrompt: this.options.systemPrompt, messages: this.turns });
        return {
            usedTokens,
            ...(contextWindow ? { contextWindow, fraction: Math.min(1, usedTokens / contextWindow) } : {}),
            estimated: reported === undefined || Boolean(this.last?.estimated),
            totals: { ...this.totals },
            ...(this.last ? { lastTurn: this.last } : {}),
            trimmedMessages: this.trimmed,
            messages: this.turns.length,
        };
    }

    /** Called after every turn and change; returns an unsubscribe function. */
    subscribe(listener: (status: ContextStatus) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /** Forget the turns and the counts. */
    clear(): void {
        this.turns = [];
        this.totals = emptyUsageTotals();
        this.last = undefined;
        this.trimmed = 0;
        this.emit();
    }

    /** Replace the turns (e.g. after the user edits the history). */
    setMessages(messages: ChatMessage[]): void {
        this.turns = [...messages];
        this.last = undefined;
        this.emit();
    }

    /** The turns and system prompt, to save and restore with `new Conversation(engine, saved)`. */
    toJSON(): { systemPrompt?: string; messages: ChatMessage[] } {
        return { ...(this.options.systemPrompt ? { systemPrompt: this.options.systemPrompt } : {}), messages: this.messages };
    }

    private contextWindow(): number | undefined {
        return this.options.contextWindow ?? this.last?.context?.contextWindow ?? this.engine.getContextWindow?.();
    }

    /** Drop the oldest user/assistant pairs until the next request fits (leaving room for the reply). */
    private trimToFit(text: string, maxTokens?: number): void {
        const window = this.contextWindow();
        if (this.options.trim === false || !window) return;
        const reserve = maxTokens && maxTokens > 0 ? maxTokens : 1024;
        let dropped = 0;
        while (this.turns.length > 0 && estimatePromptTokens(text, { systemPrompt: this.options.systemPrompt, messages: this.turns }) + reserve > window) {
            // Keep pairs together so the history still alternates.
            const drop = this.turns[0].role === 'user' && this.turns[1]?.role === 'assistant' ? 2 : 1;
            this.turns.splice(0, drop);
            dropped += drop;
        }
        if (dropped) {
            this.trimmed += dropped;
            this.emit();
        }
    }

    private estimate(text: string, history: ChatMessage[], reply: string): FinishInfo {
        return {
            usage: { inputTokens: estimatePromptTokens(text, { systemPrompt: this.options.systemPrompt, messages: history }), outputTokens: estimateTokens(reply) },
            estimated: true,
        };
    }

    private record(info: FinishInfo): void {
        this.last = info;
        this.totals = addUsage(this.totals, info);
        this.emit();
    }

    private emit(): void {
        if (!this.listeners.size) return;
        const status = this.getContext();
        for (const listener of this.listeners) listener(status);
    }
}

function sumUsage(usage: TokenUsage | undefined): number | undefined {
    if (!usage || (usage.inputTokens === undefined && usage.outputTokens === undefined)) return undefined;
    return (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
}
