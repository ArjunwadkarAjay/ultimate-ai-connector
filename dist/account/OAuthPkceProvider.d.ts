import type { AbstractInferenceEngine } from '../engine.js';
import type { AccountConfig, AccountCredential, AccountProvider, SignInContext, SignInHost } from './types.js';
export interface AuthorizationRequest {
    redirectUri: string;
    state: string;
    nonce: string;
    codeChallenge: string;
}
export interface CodeExchange {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    nonce: string;
    /** Every query parameter the callback received (some providers add their own, e.g. an issued client id). */
    callback: URLSearchParams;
}
/**
 * The OAuth 2.0 authorization-code flow with PKCE (S256), shared by every provider that uses it.
 * A provider supplies only its authorization URL, its code exchange and its engine (template method).
 */
export declare abstract class OAuthPkceProvider implements AccountProvider {
    abstract readonly name: string;
    abstract readonly displayName: string;
    abstract readonly homepage: string;
    abstract readonly runsIn: AccountProvider['runsIn'];
    abstract readonly setup: AccountProvider['setup'];
    abstract readonly defaultModel: string;
    /** Node: path and port of the loopback callback (port 0 = any free port). */
    protected readonly callbackPath: string;
    protected readonly callbackPort: number;
    protected readonly callbackHost: '127.0.0.1' | 'localhost';
    protected abstract authorizationUrl(context: SignInContext, request: AuthorizationRequest): string | Promise<string>;
    protected abstract exchangeCode(context: SignInContext, exchange: CodeExchange): Promise<AccountCredential>;
    abstract createEngine(credential: AccountCredential, config: AccountConfig, host?: SignInHost): Promise<AbstractInferenceEngine>;
    signIn(context: SignInContext): Promise<AccountCredential>;
    /** Providers that always echo `state` on success should reject callbacks without it. */
    protected readonly requiresState: boolean;
}
/** POST a form and return the JSON answer, with the provider's error text when it fails. */
export declare function postForm(url: string, form: Record<string, string | undefined>): Promise<any>;
export declare function postJson(url: string, json: unknown): Promise<any>;
/** An error from an OAuth endpoint, with its machine-readable `code` (e.g. invalid_grant). */
export declare class OAuthError extends Error {
    readonly status: number;
    readonly code?: string | undefined;
    constructor(message: string, status: number, code?: string | undefined);
}
