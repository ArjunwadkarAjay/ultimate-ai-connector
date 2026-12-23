import { BaseNativeProvider } from './BaseNativeProvider.js';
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
export class EdgeLanguageModelProvider extends BaseNativeProvider {
    async isAvailable() {
        try {
            // Edge uses global LanguageModel (same as Chrome's newer API)
            // Check if we're in a browser environment first
            if (typeof globalThis === 'undefined') {
                console.log('[Edge] Not in browser environment');
                return false;
            }
            // Check for global LanguageModel object
            const LanguageModel = globalThis.LanguageModel;
            if (!LanguageModel) {
                console.log('[Edge] Global LanguageModel not found. Enable edge://flags "Prompt API for Phi mini"');
                return false;
            }
            console.log('[Edge] LanguageModel found, checking availability...');
            // Check availability status
            const availability = await LanguageModel.availability();
            console.log('[Edge] Availability status:', availability);
            // Check if the model is available or can be downloaded
            // Edge returns: 'available', 'downloadable', 'downloading', or 'unavailable'
            const isAvail = availability !== 'unavailable';
            console.log('[Edge] isAvailable result:', isAvail);
            return isAvail;
        }
        catch (error) {
            console.log('[Edge] Error checking availability:', error);
            return false;
        }
    }
    async initialize() {
        const LanguageModel = globalThis.LanguageModel;
        if (!LanguageModel) {
            throw new Error('LanguageModel not available. Edge 138+ with Prompt API flag required.');
        }
        // Check availability status
        const availability = await LanguageModel.availability();
        if (availability === 'unavailable') {
            throw new Error('The on-device AI model is not available. Check edge://on-device-internals for device compatibility.');
        }
        if (availability === 'downloadable' || availability === 'downloading') {
            console.log('📥 Phi-4-mini model needs to be downloaded. This may take a few minutes on first run...');
        }
        // Create session with download progress monitoring
        this.session = await LanguageModel.create({
            monitor: (m) => {
                m.addEventListener('downloadprogress', (event) => {
                    const percentComplete = ((event.loaded / event.total) * 100).toFixed(1);
                    console.log(`📥 Downloading Phi-4-mini: ${percentComplete}% complete`);
                });
            }
        });
        console.log('✓ Edge LanguageModel (Phi-4-mini) initialized');
    }
    async generate(text, options) {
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
        }
        catch (error) {
            if (error.name === 'AbortError') {
                throw error;
            }
            throw new Error(`Edge LanguageModel generation failed: ${error.message}`);
        }
    }
    async *generateStream(text, options) {
        if (!this.session) {
            throw new Error('Session not initialized');
        }
        try {
            const stream = this.session.promptStreaming(text, {
                signal: options.signal,
            });
            let previousChunk = '';
            for await (const fullResponseSoFar of stream) {
                // Edge's streaming API returns accumulated responses
                // Yield only the delta (new part) for consistency
                if (fullResponseSoFar.startsWith(previousChunk)) {
                    const newPart = fullResponseSoFar.slice(previousChunk.length);
                    if (newPart) {
                        yield newPart;
                    }
                }
                else {
                    // Fallback: yield full response if not accumulated
                    yield fullResponseSoFar;
                }
                previousChunk = fullResponseSoFar;
            }
        }
        catch (error) {
            if (error.name === 'AbortError') {
                return;
            }
            throw new Error(`Edge LanguageModel streaming failed: ${error.message}`);
        }
    }
    /**
     * Generate with structured output using JSON schema constraint
     * Edge supports responseConstraint option for structured JSON output
     */
    async generateStructured(text, schema, options) {
        if (!this.session) {
            throw new Error('Session not initialized');
        }
        try {
            const result = await this.session.prompt(text, {
                signal: options.signal,
                responseConstraint: schema,
            });
            return JSON.parse(result);
        }
        catch (error) {
            throw new Error(`Edge structured generation failed: ${error.message}`);
        }
    }
    async dispose() {
        if (this.session) {
            try {
                await this.session.destroy();
            }
            catch (error) {
                console.warn('Edge session cleanup warning:', error);
            }
            this.session = null;
        }
    }
    getProviderName() {
        return 'Edge LanguageModel (Phi-4-mini)';
    }
}
//# sourceMappingURL=EdgeLanguageModelProvider.js.map