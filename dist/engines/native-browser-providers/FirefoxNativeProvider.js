import { BaseNativeProvider } from './BaseNativeProvider.js';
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
    async isAvailable() {
        // Not yet available as of January 2026
        return false;
    }
    async initialize() {
        throw new Error('Firefox native AI not yet available. Use WASM fallback.');
    }
    async generate(text, options) {
        throw new Error('Firefox native AI not implemented');
    }
    async *generateStream(text, options) {
        // Firefox native AI not available, throw error
        throw new Error('Firefox native AI not implemented');
    }
    async dispose() {
        // No-op
    }
    getProviderName() {
        return 'Firefox Native (Not Yet Available)';
    }
}
//# sourceMappingURL=FirefoxNativeProvider.js.map