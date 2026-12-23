export class BaseEngineWorker {
    abortControllers = new Map();
    ctx;
    constructor(ctx) {
        this.ctx = ctx;
        this.ctx.onmessage = this.handleMessage.bind(this);
    }
    async handleMessage(event) {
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
        }
        catch (error) {
            this.postError(id, error.message || 'Unknown error occurred in worker', type === 'GENERATE_STREAM' ? 'STREAM_ERROR' : 'ERROR');
        }
    }
    // Common controller management
    handleAbortStream(id) {
        const controller = this.abortControllers.get(id);
        if (controller) {
            controller.abort();
            this.abortControllers.delete(id);
        }
        this.postSuccess(id);
    }
    // Response helpers
    postSuccess(id, payload) {
        this.ctx.postMessage({ type: 'SUCCESS', id, payload });
    }
    postError(id, error, type = 'ERROR') {
        this.ctx.postMessage({ type, id, error });
    }
    postProgress(id, progress, text, type = 'PROGRESS') {
        this.ctx.postMessage({ type, id, payload: { progress, text } });
    }
    postStreamToken(id, token) {
        this.ctx.postMessage({ type: 'STREAM_TOKEN', id, payload: { token } });
    }
    /** End of a stream; `finish` carries the engine's token counts and stop reason when it has them. */
    postStreamEnd(id, finish) {
        this.ctx.postMessage({ type: 'STREAM_END', id, ...(finish ? { payload: { finish } } : {}) });
    }
}
//# sourceMappingURL=BaseEngineWorker.js.map