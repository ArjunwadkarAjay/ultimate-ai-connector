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
export class ChromeLegacyAIProvider extends BaseNativeProvider {
    
    async isAvailable(): Promise<boolean> {
        try {
            if (typeof window === 'undefined' || !(window as any).ai) {
                return false;
            }

            const ai = (window as any).ai;
            
            if (!ai.languageModel) {
                return false;
            }

            // Check capabilities (legacy API)
            const capabilities = await ai.languageModel.capabilities();
            return capabilities.available !== 'no';
        } catch (error) {
            return false;
        }
    }

    async initialize(): Promise<void> {
        if (typeof window === 'undefined' || !(window as any).ai) {
            throw new Error('window.ai not available');
        }

        const ai = (window as any).ai;

        if (!ai.languageModel) {
            throw new Error('Language Model API not available in window.ai');
        }

        // Check capabilities
        const capabilities = await ai.languageModel.capabilities();
        if (capabilities.available === 'no') {
            throw new Error('Language model not available on this device. Enable chrome://flags "Prompt API for Gemini Nano"');
        }

        // Create session
        this.session = await ai.languageModel.create({
            temperature: 0.7,
            topK: 40,
        });

        console.log('✓ Chrome Legacy window.ai initialized');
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
            throw new Error(`Legacy AI generation failed: ${error.message}`);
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
                // In legacy Chrome API, each chunk is the full accumulated string
                // So we need to yield only the delta (new part) to maintain consistency
                // with other streaming engines that yield individual tokens
                if (fullResponseSoFar.startsWith(previousChunk)) {
                    const newPart = fullResponseSoFar.slice(previousChunk.length);
                    if (newPart) {
                        yield newPart;
                    }
                } else {
                    // Fallback: if the new chunk doesn't start with previous,
                    // just yield the full response (shouldn't happen in practice)
                    yield fullResponseSoFar;
                }
                previousChunk = fullResponseSoFar;
            }
        } catch (error: any) {
            throw new Error(`Legacy AI streaming failed: ${error.message}`);
        }
    }

    async dispose(): Promise<void> {
        if (this.session) {
            try {
                await this.session.destroy();
            } catch (error) {
                console.warn('Session cleanup warning:', error);
            }
            this.session = null;
        }
    }

    getProviderName(): string {
        return 'Chrome Legacy window.ai';
    }
}
