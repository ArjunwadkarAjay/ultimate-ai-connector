import { AbstractInferenceEngine, GenerateOptions, GenerateResponse, Engine, InitializeOptions, ResolvedWebGPUModel } from '@ultimate-ai-connector/core';
import { DEFAULT_WEBLLM_MODEL_ID, webllmChatOptions } from '@ultimate-ai-connector/core';
import { WorkerMessenger } from '../utils/WorkerMessenger.js';

/** How long dispose() waits for the worker to unload the model before terminating it. */
const DISPOSE_TIMEOUT_MS = 3000;

export class WebGPUEngine extends AbstractInferenceEngine {
    private messenger: WorkerMessenger | null = null;
    private modelId: string = '';
    private resolvedModel: ResolvedWebGPUModel | null = null;

    constructor() {
        super();
        this.modelId = DEFAULT_WEBLLM_MODEL_ID;
    }

    async initialize(options?: InitializeOptions): Promise<void> {
        if (this.initialized) return;

        console.log('Initializing WebGPU Engine with Worker...');

        this.modelId = options?.webllmModel?.model_id ??
            options?.webllmModelId ??
            (options?.modelUrl && !options.modelUrl.startsWith('http') ? options.modelUrl : this.modelId);

        // Create worker
        const worker = new Worker(new URL('./workers/webgpu.worker.js', import.meta.url), { type: 'module' });
        this.messenger = new WorkerMessenger(worker);

        try {
            const initId = this.messenger.getUUID();

            const result = await this.messenger.sendRequestWithId(initId, 'INITIALIZE', {
                modelId: this.modelId,
                webllmModel: options?.webllmModel,
                webgpuModelSearch: options?.webgpuModelSearch,
                webgpuMemoryBudgetGB: options?.webgpuMemoryBudgetGB,
                webgpuFeatures: options?.webgpuFeatures,
                webgpuBufferSizeBytes: options?.webgpuBufferSizeBytes,
                chatOptions: webllmChatOptions(options?.webllmKvCache),
                options: {}
            }, options?.onProgress);

            this.resolvedModel = result?.resolvedModel ?? null;
            if (this.resolvedModel) {
                this.modelId = this.resolvedModel.modelId;
            }
            this.initialized = true;
            console.log('WebGPU Engine initialized via Worker.');
        } catch (error: any) {
            console.error('WebGPU Init Failed:', error);
            throw new Error(`WebGPU initialization failed: ${error.message}`);
        }
    }

    getResolvedModel(): ResolvedWebGPUModel | undefined {
        return this.resolvedModel ?? undefined;
    }

    async generate(text: string, options: GenerateOptions): Promise<GenerateResponse> {
        if (!this.initialized || !this.messenger || !this.messenger.hasWorker()) {
            throw new Error('WebGPU engine not initialized');
        }

        const startTime = performance.now();
        let content = '';
        let firstTokenTime = 0;
        let internalTokenCount = 0;

        try {
            for await (const chunk of this.generateStream(text, options)) {
                if (firstTokenTime === 0 && chunk.trim().length > 0) {
                    firstTokenTime = performance.now();
                }
                content += chunk;
                internalTokenCount++;
            }
            
            const timeTaken = performance.now() - startTime;
            const ttftMs = firstTokenTime > 0 ? (firstTokenTime - startTime) : timeTaken;
            const approxTokens = Math.max(internalTokenCount, content.length / 4);
            const tps = approxTokens / (timeTaken / 1000);

            this.lastMetrics = {
                latencyMs: timeTaken,
                timeToFirstTokenMs: ttftMs,
                tokensPerSecond: tps,
                totalTokens: approxTokens
            };

            return {
                content,
                latency: timeTaken,
                engine: 'webgpu' as any,
                timeToFirstTokenMs: ttftMs,
                tokensPerSecond: tps
            };
        } catch (error: any) {
            throw new Error(`WebGPU generation failed: ${error.message}`);
        }
    }

    async * generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        if (!this.initialized || !this.messenger || !this.messenger.hasWorker()) {
            throw new Error('WebGPU engine not initialized');
        }

        const baseOptions = {
            useCache: this.cachingEnabled && (options.useCache ?? true),
        };

        const startTime = performance.now();
        let firstTokenTime = 0;
        let internalTokenCount = 0;
        let contentLen = 0;

        try {
            for await (const chunk of this.messenger.generateStream(text, { ...options, ...baseOptions })) {
                if (firstTokenTime === 0 && chunk.trim().length > 0) {
                    firstTokenTime = performance.now();
                }
                internalTokenCount++;
                contentLen += chunk.length;
                yield chunk;
            }
        } finally {
            const timeTaken = performance.now() - startTime;
            const ttftMs = firstTokenTime > 0 ? (firstTokenTime - startTime) : timeTaken;
            const approxTokens = Math.max(internalTokenCount, contentLen / 4);
            const tps = approxTokens / (timeTaken / 1000);
            
            this.lastMetrics = {
                latencyMs: timeTaken,
                timeToFirstTokenMs: ttftMs,
                tokensPerSecond: tps,
                totalTokens: approxTokens
            };
        }
    }

    async dispose(): Promise<void> {
        if (this.messenger) {
            try {
                // A worker whose GPU was lost can hang while unloading: give it a few seconds, then stop it anyway.
                await Promise.race([
                    this.messenger.sendRequest('DISPOSE', {}),
                    new Promise(resolve => setTimeout(resolve, DISPOSE_TIMEOUT_MS)),
                ]);
            } catch {
                // The worker could not unload cleanly; terminating it frees the GPU memory.
            }
            this.messenger.terminate();
            this.messenger = null;
        }
        this.initialized = false;
    }

    async clearCache(): Promise<void> {
        if (this.messenger) {
            await this.messenger.sendRequest('CLEAR_CACHE', {});
        }
    }
}
