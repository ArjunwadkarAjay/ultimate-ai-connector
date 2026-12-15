export interface WorkerMessage {
    type: 'INITIALIZE' | 'GENERATE' | 'GENERATE_STREAM' | 'ABORT_STREAM' | 'DISPOSE' | 'CLEAR_CACHE';
    payload?: any;
    id: string; // To correlate responses
}

export interface WorkerResponse {
    type: 'SUCCESS' | 'ERROR' | 'STREAM_TOKEN' | 'STREAM_END' | 'STREAM_ERROR' | 'INIT_PROGRESS' | 'PROGRESS';
    id: string;
    payload?: any;
    error?: string;
}

export abstract class BaseEngineWorker {
    protected abortControllers = new Map<string, AbortController>();
    protected ctx: Worker;

    constructor(ctx: Worker) {
        this.ctx = ctx;
        this.ctx.onmessage = this.handleMessage.bind(this);
    }

    protected async handleMessage(event: MessageEvent<WorkerMessage>) {
        const { type, payload, id } = event.data;

        try {
            switch (type) {
                case 'INITIALIZE':
                    await this.handleInitialize(payload, id);
                    break;
                case 'GENERATE':
                    await this.handleGenerate(payload, id);
                    break;
                case 'GENERATE_STREAM':
                    await this.handleGenerateStream(payload, id);
                    break;
                case 'ABORT_STREAM':
                    this.handleAbortStream(id);
                    break;
                case 'CLEAR_CACHE':
                    await this.handleClearCache(id);
                    break;
                case 'DISPOSE':
                    await this.handleDispose(id);
                    break;
                default:
                    this.postSuccess(id); // Ack unknowns gracefully
                    break;
            }
        } catch (error: any) {
            this.postError(
                id,
                error.message || 'Unknown error occurred in worker',
                type === 'GENERATE_STREAM' ? 'STREAM_ERROR' : 'ERROR'
            );
        }
    }

    // Abstract methods to be implemented by specific worker engines
    protected abstract handleInitialize(payload: any, id: string): Promise<void>;

    protected abstract handleGenerate(payload: any, id: string): Promise<void>;

    protected abstract handleGenerateStream(payload: any, id: string): Promise<void>;

    protected abstract handleClearCache(id: string): Promise<void>;

    protected abstract handleDispose(id: string): Promise<void>;

    // Common controller management
    protected handleAbortStream(id: string): void {
        const controller = this.abortControllers.get(id);
        if (controller) {
            controller.abort();
            this.abortControllers.delete(id);
        }
        this.postSuccess(id);
    }

    // Response helpers
    protected postSuccess(id: string, payload?: any): void {
        this.ctx.postMessage({ type: 'SUCCESS', id, payload });
    }

    protected postError(id: string, error: string, type: 'ERROR' | 'STREAM_ERROR' = 'ERROR'): void {
        this.ctx.postMessage({ type, id, error });
    }

    protected postProgress(id: string, progress: number, text: string, type: 'PROGRESS' | 'INIT_PROGRESS' = 'PROGRESS'): void {
        this.ctx.postMessage({ type, id, payload: { progress, text } });
    }

    protected postStreamToken(id: string, token: string): void {
        this.ctx.postMessage({ type: 'STREAM_TOKEN', id, payload: { token } });
    }

    /** End of a stream; `finish` carries the engine's token counts and stop reason when it has them. */
    protected postStreamEnd(id: string, finish?: unknown): void {
        this.ctx.postMessage({ type: 'STREAM_END', id, ...(finish ? { payload: { finish } } : {}) });
    }
}
