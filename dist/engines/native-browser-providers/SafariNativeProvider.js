import { BaseNativeProvider } from './BaseNativeProvider.js';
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
    async isAvailable() {
        // Not available as of December 2025
        return false;
    }
    async initialize() {
        throw new Error('Safari native AI not yet available. Use WASM fallback.');
    }
    async generate(text, options) {
        throw new Error('Safari native AI not implemented');
    }
    async *generateStream(text, options) {
        // Safari native AI not available, throw error
        throw new Error('Safari native AI not implemented');
    }
    async dispose() {
        // No-op
    }
    getProviderName() {
        return 'Safari Native (Not Yet Available)';
    }
}
//# sourceMappingURL=SafariNativeProvider.js.map