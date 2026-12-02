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
export class SafariNativeProvider extends BaseNativeProvider {

    async isAvailable(): Promise<boolean> {
        // Not available as of December 2025
        return false;
    }

    async initialize(): Promise<void> {
        throw new Error('Safari native AI not yet available. Use WASM fallback.');
    }

    async generate(text: string, options: GenerateOptions): Promise<GenerateResponse> {
        throw new Error('Safari native AI not implemented');
    }

    async * generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        // Safari native AI not available, throw error
        throw new Error('Safari native AI not implemented');
    }

    async dispose(): Promise<void> {
        // No-op
    }

    getProviderName(): string {
        return 'Safari Native (Not Yet Available)';
    }
}
