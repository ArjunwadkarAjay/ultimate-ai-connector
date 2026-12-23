import { type AIState, type ChatMessage, type DownloadPolicy, type GenerateOptions, type LocalBridgeStatus, type RunnableTask, type SavedAccount, type SourceAvailability, type TaskCalls, type TaskState } from '@ultimate-ai-connector/core';
/** The engine's state (status, source, progress, pending download, account…), re-rendering on every change. */
export declare function useAIState(): AIState;
export interface ChatOptions {
    /** System prompt for every turn. */
    systemPrompt?: string;
    initialMessages?: ChatMessage[];
    /** Download policy while this chat is mounted. Default 'ask': a chat always asks before downloading a model. */
    downloadPolicy?: DownloadPolicy;
    /** Extra options for each request (maxTokens, temperature…). */
    generateOptions?: Omit<GenerateOptions, 'messages' | 'systemPrompt' | 'signal'>;
    /** Called with the full reply once it has finished. */
    onReply?: (reply: ChatMessage) => void;
}
export interface Chat {
    messages: ChatMessage[];
    /** A reply is streaming in. */
    streaming: boolean;
    error: Error | null;
    /** Send a message (the user's turn) and stream the reply. */
    send(text: string): Promise<void>;
    /** Stop the reply that is streaming in. */
    stop(): void;
    /** Forget the conversation. */
    clear(): void;
    setMessages(messages: ChatMessage[]): void;
}
/**
 * A conversation with the engine's current source: keeps the turns, streams the reply, stops on
 * request. While mounted, model downloads need the user's consent (`downloadPolicy`, default 'ask').
 */
export declare function useChat(options?: ChatOptions): Chat;
export interface TaskHandle<T extends RunnableTask> {
    state: TaskState | undefined;
    /** Run the task (loading its model on first use): same arguments as the engine's method. */
    run(...args: Parameters<TaskCalls[T]>): ReturnType<TaskCalls[T]>;
    /** Load the model now instead of on first use. */
    prepare(): Promise<void>;
}
/** One task (speech-to-text, image-upscale, …): its loading state and a function that runs it. */
export declare function useTask<T extends RunnableTask>(task: T): TaskHandle<T>;
export interface Accounts {
    /** Saved accounts (of `provider`, or every provider), the one in use first. */
    accounts: SavedAccount[];
    busy: boolean;
    error: Error | null;
    refresh(): Promise<void>;
    /** Sign in (from a click: a window opens) and use the account. */
    signIn(provider?: string): Promise<void>;
    /** Sign in with another account, keeping the others. */
    addAccount(provider?: string): Promise<void>;
    switchAccount(id: string, provider?: string): Promise<void>;
    removeAccount(id: string, provider?: string): Promise<void>;
    signOut(): Promise<void>;
}
/** The accounts the user signed in with on this device, and the actions on them. */
export declare function useAccounts(provider?: string): Accounts;
/** What the user can use (device model, browser AI, local agent, saved accounts), detected once on mount. */
export declare function useSources(): {
    sources: SourceAvailability | null;
    loading: boolean;
    refresh(): Promise<void>;
};
/** Whether the local bridge is running and which agents it offers, for a pairing code. */
export declare function useLocalBridge(options?: {
    bridgeUrl?: string;
    pairingCode?: string;
}): {
    status: LocalBridgeStatus | null;
    refresh(): Promise<void>;
};
