import { BaseNativeProvider } from './BaseNativeProvider.js';
import { GenerateOptions, GenerateResponse } from '@ultimate-ai-connector/core';

/**
 * Firefox Native Provider (Placeholder)
 * 
 * Firefox is exploring local AI models but has not yet implemented
 * a standardized web API as of January 2026. This is a placeholder
 * for future implementation.
 * 
 * Potential future APIs:
 * - Mozilla's MLEngine (experimental)
 * - WebNN integration
 * - Web AI API (under discussion)
 */
export class FirefoxNativeProvider extends BaseNativeProvider {

    async isAvailable(): Promise<boolean> {
        // Not yet available as of January 2026
        return false;
    }

    async initialize(): Promise<void> {
        throw new Error('Firefox native AI not yet available. Use WASM fallback.');
    }

    async generate(text: string, options: GenerateOptions): Promise<GenerateResponse> {
        throw new Error('Firefox native AI not implemented');
    }

    async * generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        // Firefox native AI not available, throw error
        throw new Error('Firefox native AI not implemented');
    }

    async dispose(): Promise<void> {
        // No-op
    }

    getProviderName(): string {
        return 'Firefox Native (Not Yet Available)';
    }
}
