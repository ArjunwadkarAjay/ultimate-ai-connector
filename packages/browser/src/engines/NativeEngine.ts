import { AbstractInferenceEngine, GenerateOptions, GenerateResponse, InitializeOptions } from '@ultimate-ai-connector/core';
import { BaseNativeProvider } from './native-browser-providers/BaseNativeProvider.js';
import { ChromeLanguageModelProvider } from './native-browser-providers/ChromeLanguageModelProvider.js';
import { ChromeLegacyAIProvider } from './native-browser-providers/ChromeLegacyAIProvider.js';
import { EdgeLanguageModelProvider } from './native-browser-providers/EdgeLanguageModelProvider.js';
import { FirefoxNativeProvider } from './native-browser-providers/FirefoxNativeProvider.js';
import { SafariNativeProvider } from './native-browser-providers/SafariNativeProvider.js';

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
export class NativeEngine extends AbstractInferenceEngine {
    private provider: BaseNativeProvider | null = null;
    private readonly providers: BaseNativeProvider[] = [
        new ChromeLanguageModelProvider(),
        new EdgeLanguageModelProvider(),
        new ChromeLegacyAIProvider(),
        new FirefoxNativeProvider(),
        new SafariNativeProvider(),
    ];

    constructor() {
        super();
    }

    async initialize(options?: InitializeOptions): Promise<void> {
        // Try each provider in order until one is available
        for (const provider of this.providers) {
            try {
                const isAvailable = await provider.isAvailable();
                if (isAvailable) {
                    if (options?.onProgress) {
                        options.onProgress({ progress: 1.0, text: `Connecting to ${provider.getProviderName()}...` });
                    }
                    await provider.initialize();
                    this.provider = provider;
                    this.initialized = true;
                    console.log(`✓ NativeEngine using: ${provider.getProviderName()}`);
                    return;
                }
            } catch (error) {
                // Continue to next provider
                continue;
            }
        }

        // No provider available
        throw new Error('No native browser AI provider available. Chrome 127+ with Gemini Nano required, or use WASM fallback.');
    }

    async generate(text: string, options: GenerateOptions): Promise<GenerateResponse> {
        if (!this.provider) {
            throw new Error('Native engine not initialized');
        }

        return this.provider.generate(text, {
            ...options,
            useCache: this.cachingEnabled && (options.useCache ?? true)
        });
    }

    async * generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        if (!this.provider) {
            throw new Error('Native engine not initialized');
        }

        if (this.provider.generateStream) {
            yield* this.provider.generateStream(text, {
                ...options,
                useCache: this.cachingEnabled && (options.useCache ?? true)
            });
        } else {
            // Fallback if provider doesn't support streaming
            const response = await this.provider.generate(text, options);
            yield response.content;
        }
    }

    async dispose(): Promise<void> {
        if (this.provider) {
            await this.provider.dispose();
            this.provider = null;
        }
    }

    async clearCache(): Promise<void> {
        if (this.provider) {
            await this.provider.dispose();
            this.initialized = false;
        }
    }
}
