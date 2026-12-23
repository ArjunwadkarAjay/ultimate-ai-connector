export interface WorkerMessage {
    type: 'INITIALIZE' | 'GENERATE' | 'GENERATE_STREAM' | 'ABORT_STREAM' | 'DISPOSE' | 'CLEAR_CACHE';
    payload?: any;
    id: string;
}
export interface WorkerResponse {
    type: 'SUCCESS' | 'ERROR' | 'STREAM_TOKEN' | 'STREAM_END' | 'STREAM_ERROR' | 'INIT_PROGRESS' | 'PROGRESS';
    id: string;
    payload?: any;
    error?: string;
}
export declare abstract class BaseEngineWorker {
    protected abortControllers: Map<string, AbortController>;
    protected ctx: Worker;
    constructor(ctx: Worker);
    protected handleMessage(event: MessageEvent<WorkerMessage>): Promise<void>;
    protected abstract handleInitialize(payload: any, id: string): Promise<void>;
    protected abstract handleGenerate(payload: any, id: string): Promise<void>;
    protected abstract handleGenerateStream(payload: any, id: string): Promise<void>;
    protected abstract handleClearCache(id: string): Promise<void>;
    protected abstract handleDispose(id: string): Promise<void>;
    protected handleAbortStream(id: string): void;
    protected postSuccess(id: string, payload?: any): void;
    protected postError(id: string, error: string, type?: 'ERROR' | 'STREAM_ERROR'): void;
    protected postProgress(id: string, progress: number, text: string, type?: 'PROGRESS' | 'INIT_PROGRESS'): void;
    protected postStreamToken(id: string, token: string): void;
    /** End of a stream; `finish` carries the engine's token counts and stop reason when it has them. */
    protected postStreamEnd(id: string, finish?: unknown): void;
}
