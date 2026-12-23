import { HttpApiEngine } from '../../engines/HttpApiEngine.js';
import { OAuthPkceProvider, postJson } from '../OAuthPkceProvider.js';
const AUTH_URL = 'https://openrouter.ai/auth';
const KEYS_URL = 'https://openrouter.ai/api/v1/auth/keys';
export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1';
/**
 * OpenRouter: the user approves a key for this app in one click; requests are billed to their
 * OpenRouter credits. Works in browsers (popup back to this site) and Node (localhost callback).
 */
export class OpenRouterProvider extends OAuthPkceProvider {
    name = 'openrouter';
    displayName = 'OpenRouter';
    homepage = 'https://openrouter.ai';
    runsIn = 'anywhere';
    defaultModel = 'openrouter/auto';
    // OpenRouter accepts localhost callbacks on any port.
    callbackHost = 'localhost';
    setup = {
        app: 'Nothing to register. Serve hosted apps over https:// (OpenRouter shows localhost apps under their host and port).',
        user: 'An OpenRouter account with credits. The user can set a spending limit and expiry on the key they approve.',
    };
    authorizationUrl(context, request) {
        const url = new URL(AUTH_URL);
        url.searchParams.set('callback_url', request.redirectUri);
        url.searchParams.set('code_challenge', request.codeChallenge);
        url.searchParams.set('code_challenge_method', 'S256');
        url.searchParams.set('state', request.state);
        if (context.config.appName)
            url.searchParams.set('key_label', context.config.appName);
        return url.toString();
    }
    async exchangeCode(_context, exchange) {
        const data = await postJson(KEYS_URL, { code: exchange.code, code_verifier: exchange.codeVerifier, code_challenge_method: 'S256' });
        if (typeof data?.key !== 'string' || !data.key)
            throw new Error('OpenRouter returned no key');
        return {
            provider: this.name,
            kind: 'api-key',
            secret: data.key,
            account: typeof data.user_id === 'string' ? { id: data.user_id } : undefined,
            savedAt: Date.now(),
        };
    }
    async createEngine(credential, config) {
        const engine = new HttpApiEngine();
        const appUrl = config.appUrl ?? globalThis.location?.origin;
        await engine.initialize({
            apiConfig: {
                provider: 'openai-compatible',
                baseUrl: OPENROUTER_API_URL,
                apiKey: credential.secret,
                modelName: config.model ?? this.defaultModel,
                headers: { ...(appUrl ? { 'HTTP-Referer': appUrl } : {}), ...(config.appName ? { 'X-Title': config.appName } : {}) },
            },
        });
        return engine;
    }
}
//# sourceMappingURL=openrouter.js.map