import { BaseNativeProvider } from './BaseNativeProvider.js';
import { GenerateOptions, GenerateResponse } from '@ultimate-ai-connector/core';
/**
 * Chrome Legacy Provider (Transitional)
 * Uses window.ai.languageModel namespace (Chrome 127-137)
 *
 * Requirements:
 * - Chrome 127-137
 * - "Prompt API for Gemini Nano" enabled in chrome://flags
 * - "Optimization Guide On Device Model" enabled
 */
export declare class ChromeLegacyAIProvider extends BaseNativeProvider {
    isAvailable(): Promise<boolean>;
    initialize(): Promise<void>;
    generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    getProviderName(): string;
}
