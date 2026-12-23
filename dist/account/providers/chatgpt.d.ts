import type { AbstractInferenceEngine } from '../../engine.js';
import { OAuthPkceProvider, type AuthorizationRequest, type CodeExchange } from '../OAuthPkceProvider.js';
import type { AccountConfig, AccountCredential, AccountStore, SignInContext } from '../types.js';
/** OpenAI's Sign in with ChatGPT endpoints for ChatGPT plan usage in open-source and local apps. */
export declare const CHATGPT_AUTH: {
    readonly issuer: "https://auth.openai.com";
    readonly authorize: "https://auth.openai.com/api/accounts/authorize";
    readonly token: "https://auth.openai.com/api/accounts/oauth/token";
    readonly jwks: "https://auth.openai.com/.well-known/jwks.json";
    readonly discovery: "https://auth.openai.com/.well-known/openid-configuration";
    readonly resource: "https://api.openai.com/v1";
    /** First sign-in registers a client for this app and user; the callback returns its id. */
    readonly dynamicClientId: "dynamic_agent_client";
    readonly scopes: "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
    readonly planScope: "chatgpt.tokens.use.direct";
};
/**
 * Sign in with ChatGPT: eligible Plus and Pro users run requests on their ChatGPT plan (OpenAI's
 * open-source flow). OpenAI allows it only for apps running on the user's own computer and keeps
 * tokens out of browser storage, so web pages use it through the local bridge.
 */
export declare class ChatGptProvider extends OAuthPkceProvider {
    readonly name = "chatgpt";
    readonly displayName = "ChatGPT";
    readonly homepage = "https://developers.openai.com/siwc";
    readonly runsIn: "local";
    readonly defaultModel = "";
    readonly setup: {
        app: string;
        user: string;
    };
    protected readonly callbackPath = "/auth/callback";
    protected readonly callbackPort = 1455;
    protected readonly callbackHost: "127.0.0.1";
    /** One stable id per device, kept across sign-ins and sign-outs (OpenAI's `ext_agent_host_id`). */
    hostId(store: AccountStore): Promise<string>;
    protected authorizationUrl(context: SignInContext, request: AuthorizationRequest): Promise<string>;
    protected exchangeCode(context: SignInContext, exchange: CodeExchange): Promise<AccountCredential>;
    refresh(credential: AccountCredential): Promise<AccountCredential>;
    /** Revoke the refresh token (best effort); the caller clears the local tokens either way. */
    signOut(credential: AccountCredential): Promise<void>;
    /** The models this ChatGPT account may use, in OpenAI's order. */
    listModels(credential: AccountCredential): Promise<Array<{
        id: string;
        name: string;
    }>>;
    createEngine(credential: AccountCredential, config: AccountConfig): Promise<AbstractInferenceEngine>;
}
