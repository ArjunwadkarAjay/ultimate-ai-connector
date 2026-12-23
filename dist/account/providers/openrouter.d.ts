import type { AbstractInferenceEngine } from '../../engine.js';
import { OAuthPkceProvider, type AuthorizationRequest, type CodeExchange } from '../OAuthPkceProvider.js';
import type { AccountConfig, AccountCredential, SignInContext } from '../types.js';
export declare const OPENROUTER_API_URL = "https://openrouter.ai/api/v1";
/**
 * OpenRouter: the user approves a key for this app in one click; requests are billed to their
 * OpenRouter credits. Works in browsers (popup back to this site) and Node (localhost callback).
 */
export declare class OpenRouterProvider extends OAuthPkceProvider {
    readonly name = "openrouter";
    readonly displayName = "OpenRouter";
    readonly homepage = "https://openrouter.ai";
    readonly runsIn: "anywhere";
    readonly defaultModel = "openrouter/auto";
    protected readonly callbackHost: "localhost";
    readonly setup: {
        app: string;
        user: string;
    };
    protected authorizationUrl(context: SignInContext, request: AuthorizationRequest): string;
    protected exchangeCode(_context: SignInContext, exchange: CodeExchange): Promise<AccountCredential>;
    createEngine(credential: AccountCredential, config: AccountConfig): Promise<AbstractInferenceEngine>;
}
