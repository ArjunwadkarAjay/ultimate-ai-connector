import type { ChatMessage, FinishInfo, GenerateOptions } from '../engine.js';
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
export declare const emptyUsageTotals: () => UsageTotals;
/** Add one finished request to `totals` (a new object). */
export declare function addUsage(totals: UsageTotals, info: FinishInfo): UsageTotals;
/** About 4 characters a token: good enough for a context meter, not for billing. */
export declare function estimateTokens(text: string): number;
/** Estimated prompt tokens of a request: system prompt, history and the new turn. */
export declare function estimatePromptTokens(text: string, options?: Pick<GenerateOptions, 'systemPrompt' | 'messages'>): number;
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
export declare class Conversation {
    private readonly engine;
    private readonly options;
    private turns;
    private totals;
    private last;
    private trimmed;
    private listeners;
    constructor(engine: ConversationEngine, options?: ConversationOptions);
    /** The turns so far (a copy). */
    get messages(): ChatMessage[];
    /** Send the user's turn and stream the reply; both are added to the conversation when it finishes. */
    stream(text: string, options?: Omit<GenerateOptions, 'messages' | 'systemPrompt'>): AsyncGenerator<string, void, unknown>;
    /** Send the user's turn and wait for the whole reply. */
    send(text: string, options?: Omit<GenerateOptions, 'messages' | 'systemPrompt'>): Promise<ConversationReply>;
    /** How full the context is and what the conversation has used. */
    getContext(): ContextStatus;
    /** Called after every turn and change; returns an unsubscribe function. */
    subscribe(listener: (status: ContextStatus) => void): () => void;
    /** Forget the turns and the counts. */
    clear(): void;
    /** Replace the turns (e.g. after the user edits the history). */
    setMessages(messages: ChatMessage[]): void;
    /** The turns and system prompt, to save and restore with `new Conversation(engine, saved)`. */
    toJSON(): {
        systemPrompt?: string;
        messages: ChatMessage[];
    };
    private contextWindow;
    /** Drop the oldest user/assistant pairs until the next request fits (leaving room for the reply). */
    private trimToFit;
    private estimate;
    private record;
    private emit;
}
