export const emptyUsageTotals = () => ({ requests: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, estimated: false });
/** Add one finished request to `totals` (a new object). */
export function addUsage(totals, info) {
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
export function estimateTokens(text) {
    return Math.ceil(text.length / 4);
}
/** Estimated prompt tokens of a request: system prompt, history and the new turn. */
export function estimatePromptTokens(text, options = {}) {
    const history = (options.messages ?? []).reduce((sum, message) => sum + estimateTokens(message.content) + 4, 0);
    return estimateTokens(options.systemPrompt ?? '') + history + estimateTokens(text) + 4;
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
    engine;
    options;
    turns;
    totals = emptyUsageTotals();
    last;
    trimmed = 0;
    listeners = new Set();
    constructor(engine, options = {}) {
        this.engine = engine;
        this.options = options;
        this.turns = [...(options.messages ?? [])];
    }
    /** The turns so far (a copy). */
    get messages() {
        return [...this.turns];
    }
    /** Send the user's turn and stream the reply; both are added to the conversation when it finishes. */
    async *stream(text, options = {}) {
        const merged = { ...this.options.generateOptions, ...options };
        this.trimToFit(text, merged.maxTokens);
        let reply = '';
        let finish;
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
    async send(text, options = {}) {
        let content = '';
        for await (const chunk of this.stream(text, options))
            content += chunk;
        return { content, finish: this.last ?? {} };
    }
    /** How full the context is and what the conversation has used. */
    getContext() {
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
    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    /** Forget the turns and the counts. */
    clear() {
        this.turns = [];
        this.totals = emptyUsageTotals();
        this.last = undefined;
        this.trimmed = 0;
        this.emit();
    }
    /** Replace the turns (e.g. after the user edits the history). */
    setMessages(messages) {
        this.turns = [...messages];
        this.last = undefined;
        this.emit();
    }
    /** The turns and system prompt, to save and restore with `new Conversation(engine, saved)`. */
    toJSON() {
        return { ...(this.options.systemPrompt ? { systemPrompt: this.options.systemPrompt } : {}), messages: this.messages };
    }
    contextWindow() {
        return this.options.contextWindow ?? this.last?.context?.contextWindow ?? this.engine.getContextWindow?.();
    }
    /** Drop the oldest user/assistant pairs until the next request fits (leaving room for the reply). */
    trimToFit(text, maxTokens) {
        const window = this.contextWindow();
        if (this.options.trim === false || !window)
            return;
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
    estimate(text, history, reply) {
        return {
            usage: { inputTokens: estimatePromptTokens(text, { systemPrompt: this.options.systemPrompt, messages: history }), outputTokens: estimateTokens(reply) },
            estimated: true,
        };
    }
    record(info) {
        this.last = info;
        this.totals = addUsage(this.totals, info);
        this.emit();
    }
    emit() {
        if (!this.listeners.size)
            return;
        const status = this.getContext();
        for (const listener of this.listeners)
            listener(status);
    }
}
function sumUsage(usage) {
    if (!usage || (usage.inputTokens === undefined && usage.outputTokens === undefined))
        return undefined;
    return (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
}
//# sourceMappingURL=conversation.js.map