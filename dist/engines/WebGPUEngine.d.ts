import { AbstractInferenceEngine, GenerateOptions, GenerateResponse, InitializeOptions, ResolvedWebGPUModel } from '@ultimate-ai-connector/core';
export declare class WebGPUEngine extends AbstractInferenceEngine {
    private messenger;
    private modelId;
    private resolvedModel;
    constructor();
    initialize(options?: InitializeOptions): Promise<void>;
    getResolvedModel(): ResolvedWebGPUModel | undefined;
    generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
}
