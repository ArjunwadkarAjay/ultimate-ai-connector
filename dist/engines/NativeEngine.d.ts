import { AbstractInferenceEngine, GenerateOptions, GenerateResponse, InitializeOptions } from '@ultimate-ai-connector/core';
/**
 * Browser Native Engine
 *
 * Automatically detects and selects the best available native browser AI provider.
 * Tries providers in order of preference:
 * 1. Chrome LanguageModel (2025 standard, Chrome 138+)
 * 2. Edge LanguageModel (Edge 138+, Phi-4-mini)
 * 3. Chrome Legacy window.ai (Chrome 127-137)
 * 4. Firefox Native (placeholder for future support)
 * 5. Safari Native (placeholder for future support)
 *
 * Falls back to WASM if no native provider is available.
 */
export declare class NativeEngine extends AbstractInferenceEngine {
    private provider;
    private readonly providers;
    constructor();
    initialize(options?: InitializeOptions): Promise<void>;
    generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
}
