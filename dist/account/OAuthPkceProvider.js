import { SignInCancelledError } from './errors.js';
import { createPkce, randomToken } from './pkce.js';
/**
 * The OAuth 2.0 authorization-code flow with PKCE (S256), shared by every provider that uses it.
 * A provider supplies only its authorization URL, its code exchange and its engine (template method).
 */
export class OAuthPkceProvider {
    /** Node: path and port of the loopback callback (port 0 = any free port). */
    callbackPath = '/callback';
    callbackPort = 0;
    callbackHost = '127.0.0.1';
    async signIn(context) {
        const pkce = await createPkce();
        const state = randomToken(16);
        const nonce = randomToken(16);
        let redirectUri = '';
        const callback = await context.host.authorize(uri => {
            redirectUri = uri;
            return this.authorizationUrl(context, { redirectUri: uri, state, nonce, codeChallenge: pkce.challenge });
        }, { callbackUrl: context.config.callbackUrl, callbackPath: this.callbackPath, port: this.callbackPort, callbackHost: this.callbackHost, timeoutMs: context.config.signInTimeoutMs, onUrl: context.config.onSignInUrl });
        const returnedState = callback.get('state');
        // Some providers leave out `state` on errors; when it is there it must match.
        if (returnedState !== null && returnedState !== state)
            throw new Error(`${this.displayName} sign-in answered a different request (state mismatch); try again.`);
        const error = callback.get('error');
        if (error) {
            if (error === 'access_denied')
                throw new SignInCancelledError(this.displayName, `You declined access in ${this.displayName}.`);
            throw new Error(`${this.displayName} sign-in failed: ${callback.get('error_description') ?? error}`);
        }
        if (returnedState === null && this.requiresState)
            throw new Error(`${this.displayName} sign-in returned no state; try again.`);
        const code = callback.get('code');
        if (!code)
            throw new Error(`${this.displayName} sign-in returned no code; try again.`);
        return this.exchangeCode(context, { code, codeVerifier: pkce.verifier, redirectUri, nonce, callback });
    }
    /** Providers that always echo `state` on success should reject callbacks without it. */
    requiresState = true;
}
/** POST a form and return the JSON answer, with the provider's error text when it fails. */
export async function postForm(url, form) {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(form))
        if (value !== undefined)
            body.set(key, value);
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body });
    return readJson(response, url);
}
export async function postJson(url, json) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
    return readJson(response, url);
}
/** An error from an OAuth endpoint, with its machine-readable `code` (e.g. invalid_grant). */
export class OAuthError extends Error {
    status;
    code;
    constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
        this.name = 'OAuthError';
    }
}
async function readJson(response, url) {
    const text = await response.text().catch(() => '');
    let data;
    try {
        data = text ? JSON.parse(text) : {};
    }
    catch {
        data = undefined;
    }
    if (!response.ok) {
        const code = typeof data?.error === 'string' ? data.error : data?.error?.code ?? data?.code;
        const description = data?.error_description ?? data?.error?.message ?? data?.message ?? text.slice(0, 300);
        throw new OAuthError(`${new URL(url).host} answered ${response.status}${code ? ` (${code})` : ''}: ${description}`, response.status, code);
    }
    if (data === undefined)
        throw new Error(`${new URL(url).host} returned a reply that is not JSON`);
    return data;
}
//# sourceMappingURL=OAuthPkceProvider.js.map