export interface WorkerRequest {
    resolve: (value: any) => void;
    reject: (reason?: any) => void;
    onProgress?: (info: any) => void;
}

export class WorkerMessenger {
    private worker: Worker | null = null;
    private pendingRequests = new Map<string, WorkerRequest>();
    private activeStreams = new Map<string, {
        tokenQueue: string[];
        resolveToken: ((value: string | null) => void) | null;
        streamEnded: boolean;
        streamError: any;
        finish?: any;
    }>();

    constructor(worker: Worker) {
        this.worker = worker;
        this.worker.onmessage = this.handleWorkerMessage.bind(this);
        this.worker.onmessageerror = (e) => {
            console.error('Worker message serialization error:', e);
        };
        this.worker.onerror = (e) => {
            console.error('Worker runtime error:', e);
            const errorMsg = 'Worker crashed or failed to load';
            for (const req of this.pendingRequests.values()) {
                req.reject(new Error(errorMsg));
            }
            this.pendingRequests.clear();

            for (const stream of this.activeStreams.values()) {
                stream.streamError = new Error(errorMsg);
                if (stream.resolveToken) {
                    stream.resolveToken(null);
                }
            }
            this.activeStreams.clear();
        };
    }

    getUUID(): string {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) {
            return crypto.randomUUID();
        }
        return Math.random().toString(36).substring(2, 15) +
            Math.random().toString(36).substring(2, 15);
    }

    sendRequest(type: string, payload: any, onProgress?: (info: any) => void): Promise<any> {
        if (!this.worker) return Promise.reject(new Error('No worker'));
        const id = this.getUUID();
        return this.sendRequestWithId(id, type, payload, onProgress);
    }

    sendRequestWithId(id: string, type: string, payload: any, onProgress?: (info: any) => void): Promise<any> {
        return new Promise((resolve, reject) => {
            if (!this.worker) return reject(new Error('No worker'));
            this.pendingRequests.set(id, { resolve, reject, onProgress });
            this.worker.postMessage({ type, payload, id });
        });
    }

    async *generateStream(text: string, options: any, basePayload: any = {}): AsyncGenerator<string, void, unknown> {
        if (!this.worker) {
            throw new Error('Worker not initialized');
        }

        const streamId = this.getUUID();
        const streamState = {
            tokenQueue: [] as string[],
            resolveToken: null as ((value: string | null) => void) | null,
            streamEnded: false,
            streamError: null as any,
            finish: undefined as any,
        };

        this.activeStreams.set(streamId, streamState);

        try {
            const { signal, onFinish, ...rest } = options;
            // Functions cannot cross to a worker (postMessage clones the payload).
            const clonableOptions = Object.fromEntries(Object.entries(rest).filter(([, value]) => typeof value !== 'function'));

            if (signal) {
                if (signal.aborted) {
                    throw new Error('Operation aborted');
                }
                signal.addEventListener('abort', () => {
                    if (this.worker) {
                        this.worker.postMessage({ type: 'ABORT_STREAM', id: streamId });
                    }
                }, { once: true });
            }

            this.worker.postMessage({
                type: 'GENERATE_STREAM',
                payload: {
                    ...basePayload,
                    text,
                    options: clonableOptions
                },
                id: streamId
            });

            while (true) {
                let token: string | null;

                if (streamState.tokenQueue.length > 0) {
                    token = streamState.tokenQueue.shift()!;
                } else if (streamState.streamEnded || streamState.streamError) {
                    break;
                } else {
                    token = await new Promise<string | null>((resolve) => {
                        streamState.resolveToken = resolve;
                    });
                }

                if (token === null) break;
                yield token;
            }

            if (streamState.streamError) {
                throw streamState.streamError;
            }
            // The worker's token counts, when it has them (WebLLM does).
            if (streamState.finish && typeof onFinish === 'function') onFinish(streamState.finish);
        } finally {
            this.activeStreams.delete(streamId);
        }
    }

    terminate() {
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
    }

    hasWorker(): boolean {
        return this.worker !== null;
    }

    private handleWorkerMessage(event: MessageEvent) {
        if (!event.data || typeof event.data !== 'object') return;
        const { type, id, payload, error } = event.data;

        // Handle initialization progress and general progress
        if (type === 'INIT_PROGRESS' || type === 'PROGRESS') {
            const req = this.pendingRequests.get(id);
            if (req && req.onProgress) {
                req.onProgress({
                    progress: payload?.progress || 0,
                    text: payload?.text || 'Loading...'
                });
            }
            return;
        }

        // Handle standard request/response
        const req = this.pendingRequests.get(id);
        if (req) {
            this.pendingRequests.delete(id);
            if (type === 'SUCCESS') {
                req.resolve(payload);
            } else {
                req.reject(new Error(error));
            }
            return;
        }

        // Handle streaming
        const stream = this.activeStreams.get(id);
        if (stream) {
            if (type === 'STREAM_TOKEN') {
                if (payload && payload.token !== undefined) {
                    if (stream.resolveToken) {
                        stream.resolveToken(payload.token);
                        stream.resolveToken = null;
                    } else {
                        stream.tokenQueue.push(payload.token);
                    }
                }
            } else if (type === 'STREAM_END') {
                stream.streamEnded = true;
                stream.finish = payload?.finish;
                if (stream.resolveToken) {
                    stream.resolveToken(null);
                    stream.resolveToken = null;
                }
            } else if (type === 'STREAM_ERROR') {
                stream.streamError = new Error(error);
                if (stream.resolveToken) {
                    stream.resolveToken(null);
                    stream.resolveToken = null;
                }
            }
        }
    }
}
