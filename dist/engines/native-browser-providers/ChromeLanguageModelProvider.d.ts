import { BaseNativeProvider } from './BaseNativeProvider.js';
import { GenerateOptions, GenerateResponse } from '@ultimate-ai-connector/core';
/**
 * Chrome 2025+ Standard Provider
 * Uses the global LanguageModel class (Chrome 138+)
 *
 * Requirements:
 * - Chrome 138+
 * - 4+ CPU cores, 16GB RAM recommended
 * - Optimization Guide component installed
 * - chrome://flags - Enable "optimization-guide-on-device-model" with BypassPrefRequirement
 */
export declare class ChromeLanguageModelProvider extends BaseNativeProvider {
    isAvailable(): Promise<boolean>;
    initialize(): Promise<void>;
    generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    getProviderName(): string;
}
