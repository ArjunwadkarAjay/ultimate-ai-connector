import { BaseNativeProvider } from './BaseNativeProvider.js';
import { GenerateOptions, GenerateResponse } from '@ultimate-ai-connector/core';
/**
 * Safari Native Provider (Placeholder)
 *
 * Apple has not announced plans for browser-based on-device LLM inference
 * as of January 2026. Safari focuses on privacy and Apple Intelligence
 * integration at the OS level rather than web APIs.
 *
 * Potential future implementations:
 * - WebKit ML integration
 * - Apple Intelligence Web API (if announced)
 * - Web AI API (under discussion in standards bodies)
 */
export declare class SafariNativeProvider extends BaseNativeProvider {
    isAvailable(): Promise<boolean>;
    initialize(): Promise<void>;
    generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    getProviderName(): string;
}
