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
export class ChromeLanguageModelProvider extends BaseNativeProvider {

    async isAvailable(): Promise<boolean> {
        try {
            // Check for modern global LanguageModel class
            if (typeof (globalThis as any).LanguageModel === 'undefined') {
                return false;
            }

            const LanguageModel = (globalThis as any).LanguageModel;

            // Check availability status
            const status = await LanguageModel.availability();

            // Accept both 'available' and 'readily' status
            return status === 'available' || status === 'readily';
        } catch (error) {
            return false;
        }
    }

    async initialize(): Promise<void> {
        const LanguageModel = (globalThis as any).LanguageModel;

        if (!LanguageModel) {
            throw new Error('LanguageModel not available. Chrome 138+ required.');
        }

        // Check availability
        const status = await LanguageModel.availability();
        if (status !== 'available' && status !== 'readily') {
            throw new Error(`Language model not available. Status: ${status}. Check chrome://components for Optimization Guide.`);
        }

        // Create session with options
        // Chrome options: temperature, topK
        // maxTokens is not typically supported in create() yet, only in prompt() sometimes or managed internally
        // We will default to standard params
        this.session = await LanguageModel.create({
            temperature: 0.7,
            topK: 40,
        });

        console.log('✓ Chrome LanguageModel (2025 Standard) initialized');
    }

    async generate(text: string, options: GenerateOptions): Promise<GenerateResponse> {
        if (!this.session) {
            throw new Error('Session not initialized');
        }

        const startTime = performance.now();

        try {
            const result = await this.session.prompt(text, {
                signal: options.signal,
            });

            const latency = performance.now() - startTime;

            return {
                content: result || '',
                latency,
                engine: 'native',
            };
        } catch (error: any) {
            throw new Error(`Chrome LanguageModel generation failed: ${error.message}`);
        }
    }

    async * generateStream(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
        if (!this.session) {
            throw new Error('Session not initialized');
        }

        try {
            const stream = this.session.promptStreaming(text, {
                signal: options.signal,
            });

            let previousChunk = '';
            for await (const fullResponseSoFar of stream) {
                // In Chrome Prompt API, each chunk is the full accumulated string.
                // We yield only the delta to be consistent with other engines.
                if (fullResponseSoFar.startsWith(previousChunk)) {
                    const newPart = fullResponseSoFar.slice(previousChunk.length);
                    if (newPart) {
                        yield newPart;
                    }
                } else {
                    // Fallback: if somehow it's not accumulated, yield full
                    yield fullResponseSoFar;
                }
                previousChunk = fullResponseSoFar;
            }
        } catch (error: any) {
            throw new Error(`Chrome LanguageModel streaming failed: ${error.message}`);
        }
    }

    async dispose(): Promise<void> {
        if (this.session) {
            try {
                await this.session.destroy();
            } catch (error) {
                // Some implementations may not have destroy method
                console.warn('Session cleanup warning:', error);
            }
            this.session = null;
        }
    }

    getProviderName(): string {
        return 'Chrome LanguageModel (2025 Standard)';
    }
}
