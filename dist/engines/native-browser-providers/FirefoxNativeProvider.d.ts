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
export declare class FirefoxNativeProvider extends BaseNativeProvider {
    isAvailable(): Promise<boolean>;
    initialize(): Promise<void>;
    generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    getProviderName(): string;
}
