/** WebLLM's ChatOptions for a KV cache choice (only the fields that are set). */
export function webllmChatOptions(kv) {
    if (!kv)
        return undefined;
    const options = {};
    if (kv.contextWindow !== undefined)
        options.context_window_size = kv.contextWindow;
    if (kv.slidingWindow !== undefined)
        options.sliding_window_size = kv.slidingWindow;
    if (kv.attentionSink !== undefined)
        options.attention_sink_size = kv.attentionSink;
    return Object.keys(options).length ? options : undefined;
}
export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
export class AbstractInferenceEngine {
    initialized = false;
    cachingEnabled = true;
    lastMetrics = null;
    async checkCacheStatus() {
        return { cached: false };
    }
    setCachingEnabled(enabled) {
        this.cachingEnabled = enabled;
    }
    isCachingEnabled() {
        return this.cachingEnabled;
    }
    isInitialized() {
        return this.initialized;
    }
    /**
     * Retrieve the performance metrics measured during the last generation run.
     * Guaranteed to be populated after generate() or generateStream() finishes.
     */
    getLastMetrics() {
        return this.lastMetrics;
    }
}
//# sourceMappingURL=engine.js.map