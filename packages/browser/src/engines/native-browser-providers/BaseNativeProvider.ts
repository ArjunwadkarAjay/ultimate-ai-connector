import { GenerateOptions, GenerateResponse } from '@ultimate-ai-connector/core';

/**
 * Abstract base class for browser-native AI providers
 * Each browser/implementation extends this with specific API details
 */
export abstract class BaseNativeProvider {
    protected session: any = null;

    /**
     * Check if this provider is available in the current environment
     */
    abstract isAvailable(): Promise<boolean>;

    /**
     * Initialize the provider and create a session
     */
    abstract initialize(): Promise<void>;

    /**
     * Generate text using the provider's API
     */
    abstract generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;

    /**
     * Generate text as a stream using the provider's API (optional)
     */
    generateStream?(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;

    /**
     * Clean up resources
     */
    abstract dispose(): Promise<void>;

    /**
     * Get the name of this provider (for debugging/logging)
     */
    abstract getProviderName(): string;
}
