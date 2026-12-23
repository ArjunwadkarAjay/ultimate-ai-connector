import { BaseNativeProvider } from './BaseNativeProvider.js';
import { GenerateOptions, GenerateResponse } from '@ultimate-ai-connector/core';
/**
 * Microsoft Edge Language Model Provider
 * Uses the global LanguageModel API (Edge 138+, Phi-4-mini model)
 *
 * Prerequisites for end-users:
 * - Microsoft Edge Canary or Dev channel (version 138.0.3309.2 or newer)
 * - Navigate to edge://flags/
 * - Search for "Prompt API for Phi mini"
 * - Select "Enabled" from the dropdown
 * - Restart the browser
 *
 * Check device compatibility at: edge://on-device-internals
 * Device performance class should be "High" or greater.
 *
 * Note: First-time use will download the Phi-4-mini model (several GB).
 */
export declare class EdgeLanguageModelProvider extends BaseNativeProvider {
    isAvailable(): Promise<boolean>;
    initialize(): Promise<void>;
    generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    /**
     * Generate with structured output using JSON schema constraint
     * Edge supports responseConstraint option for structured JSON output
     */
    generateStructured<T>(text: string, schema: object, options: GenerateOptions): Promise<T>;
    dispose(): Promise<void>;
    getProviderName(): string;
}
