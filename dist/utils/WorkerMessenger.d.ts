export interface WorkerRequest {
    resolve: (value: any) => void;
    reject: (reason?: any) => void;
    onProgress?: (info: any) => void;
}
export declare class WorkerMessenger {
    private worker;
    private pendingRequests;
    private activeStreams;
    constructor(worker: Worker);
    getUUID(): string;
    sendRequest(type: string, payload: any, onProgress?: (info: any) => void): Promise<any>;
    sendRequestWithId(id: string, type: string, payload: any, onProgress?: (info: any) => void): Promise<any>;
    generateStream(text: string, options: any, basePayload?: any): AsyncGenerator<string, void, unknown>;
    terminate(): void;
    hasWorker(): boolean;
    private handleWorkerMessage;
}
