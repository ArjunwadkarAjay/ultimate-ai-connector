import { AbstractInferenceEngine, ChatMessage, GenerateOptions, GenerateResponse, InitializeOptions } from '@ultimate-ai-connector/core';
/** Max parallel generations (each uses one llama.cpp context sequence). */
export declare const DEFAULT_PARALLEL_SEQUENCES = 4;
export declare class NodeNativeEngine extends AbstractInferenceEngine {
    private llamaModule;
    private llama;
    private model;
    private context;
    private sessions;
    private waiters;
    private maxTokensDefault;
    initialize(options?: InitializeOptions): Promise<void>;
    generate(text: string, options?: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    private run;
    /** Get a chat session for this request: a persistent one for sessionId, otherwise a one-off. */
    private lease;
    private createSession;
    private acquireSequence;
    private evictIdleSession;
    private notifyWaiter;
    /** Number of persistent (sessionId) conversations currently cached. */
    get activeSessionCount(): number;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
}
/** Convert OpenAI-style messages to node-llama-cpp chat history. */
export declare function toChatHistory(systemPrompt: string | undefined, messages: ChatMessage[]): Array<Record<string, unknown>>;
