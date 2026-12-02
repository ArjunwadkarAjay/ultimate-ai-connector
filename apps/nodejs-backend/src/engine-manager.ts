import { NodeEngine, NodeEngineOptions } from '@ultimate-ai-connector/node';
import type { GenerateOptions, GenerateResponse, InitializeOptions, InitializeProgress, ResolvedConfig } from '@ultimate-ai-connector/core';

export type EngineState = 'idle' | 'loading' | 'ready' | 'failed';

/** The subset of the engine API the server uses (lets tests swap in a fake engine). */
export interface ChatEngine {
    initialize(options?: InitializeOptions): Promise<void>;
    generate(prompt: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream?(prompt: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    getResolvedConfig?(): ResolvedConfig | null;
    dispose(): Promise<void>;
}

export class EngineManager {
    private engine: ChatEngine | null = null;
    private _state: EngineState = 'idle';
    private _error: string | null = null;

    constructor(private readonly createEngine: (options: NodeEngineOptions) => ChatEngine = options => new NodeEngine(options)) {}

    get state(): EngineState {
        return this._state;
    }

    get error(): string | null {
        return this._error;
    }

    async initialize(options: NodeEngineOptions = {}, onProgress?: (info: InitializeProgress) => void): Promise<void> {
        this._state = 'loading';
        this._error = null;
        try {
            const engine = this.createEngine(options);
            await engine.initialize({ onProgress });
            this.engine = engine;
            this._state = 'ready';
        } catch (error) {
            this._state = 'failed';
            this._error = error instanceof Error ? error.message : String(error);
            throw error;
        }
    }

    private requireEngine(): ChatEngine {
        if (!this.engine || this._state !== 'ready') {
            throw new EngineNotReadyError(this._state, this._error);
        }
        return this.engine;
    }

    async generate(prompt: string, options: GenerateOptions): Promise<GenerateResponse> {
        return this.requireEngine().generate(prompt, options);
    }

    async *generateStream(prompt: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        const engine = this.requireEngine();
        if (!engine.generateStream) {
            yield (await engine.generate(prompt, options)).content;
            return;
        }
        yield* engine.generateStream(prompt, options);
    }

    getResolvedConfig(): ResolvedConfig | null {
        return this.engine?.getResolvedConfig?.() ?? null;
    }

    async dispose(): Promise<void> {
        const engine = this.engine;
        this.engine = null;
        this._state = 'idle';
        await engine?.dispose();
    }
}

export class EngineNotReadyError extends Error {
    constructor(public readonly state: EngineState, reason: string | null) {
        super(state === 'failed' ? `Model failed to load: ${reason}` : 'Model is still loading. Retry shortly.');
    }
}

export const engineManager = new EngineManager();
