import { BRIDGE_COMMAND } from '@ultimate-ai-connector/bridge-client';
import { HttpApiEngine } from '../../engines/HttpApiEngine.js';
import type { AbstractInferenceEngine } from '../../engine.js';
import { AccountSetupError, SignInRequiredError } from '../errors.js';
import { verifyIdToken } from '../jwt.js';
import { OAuthError, OAuthPkceProvider, postForm, type AuthorizationRequest, type CodeExchange } from '../OAuthPkceProvider.js';
import { randomUuid } from '../pkce.js';
import { accountKeys } from '../store.js';
import type { AccountConfig, AccountCredential, AccountStore, SignInContext } from '../types.js';

/** OpenAI's Sign in with ChatGPT endpoints for ChatGPT plan usage in open-source and local apps. */
export const CHATGPT_AUTH = {
    issuer: 'https://auth.openai.com',
    authorize: 'https://auth.openai.com/api/accounts/authorize',
    token: 'https://auth.openai.com/api/accounts/oauth/token',
    jwks: 'https://auth.openai.com/.well-known/jwks.json',
    discovery: 'https://auth.openai.com/.well-known/openid-configuration',
    resource: 'https://api.openai.com/v1',
    /** First sign-in registers a client for this app and user; the callback returns its id. */
    dynamicClientId: 'dynamic_agent_client',
    scopes: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
    planScope: 'chatgpt.tokens.use.direct',
} as const;

/** Refresh errors after which the user has to sign in again. */
const TERMINAL_REFRESH_ERRORS = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);

/**
 * Sign in with ChatGPT: eligible Plus and Pro users run requests on their ChatGPT plan (OpenAI's
 * open-source flow). OpenAI allows it only for apps running on the user's own computer and keeps
 * tokens out of browser storage, so web pages use it through the local bridge.
 */
export class ChatGptProvider extends OAuthPkceProvider {
    readonly name = 'chatgpt';
    readonly displayName = 'ChatGPT';
    readonly homepage = 'https://developers.openai.com/siwc';
    readonly runsIn = 'local' as const;
    readonly defaultModel = '';
    readonly setup = {
        app: `Nothing to register for open-source or local use. Hosted or paid web apps need OpenAI's approval (Sign in with ChatGPT interest form). In browsers, users run the local bridge: ${BRIDGE_COMMAND}.`,
        user: 'A ChatGPT Plus or Pro plan. Users review and limit this app\'s usage in ChatGPT Settings → Usage.',
    };
    protected readonly callbackPath = '/auth/callback';
    protected readonly callbackPort = 1455;
    protected readonly callbackHost = '127.0.0.1' as const;

    /** One stable id per device, kept across sign-ins and sign-outs (OpenAI's `ext_agent_host_id`). */
    async hostId(store: AccountStore): Promise<string> {
        const key = accountKeys.device(this.name, 'host-id');
        const saved = await store.get<string>(key);
        if (saved) return saved;
        const id = `urn:uuid:${randomUuid()}`;
        await store.set(key, id);
        return id;
    }

    protected async authorizationUrl(context: SignInContext, request: AuthorizationRequest): Promise<string> {
        const previous = context.previous?.clientId ? context.previous : undefined;
        const url = new URL(CHATGPT_AUTH.authorize);
        const params: Record<string, string | undefined> = {
            client_id: previous?.clientId ?? CHATGPT_AUTH.dynamicClientId,
            agent_name_hint: previous ? undefined : context.config.appName ?? 'ultimate-ai-connector',
            ext_agent_host_id: await this.hostId(context.deviceStore),
            id_token_hint: previous?.idToken,
            login_hint: previous?.account?.email,
            response_type: 'code',
            redirect_uri: request.redirectUri,
            scope: CHATGPT_AUTH.scopes,
            resource: CHATGPT_AUTH.resource,
            state: request.state,
            nonce: request.nonce,
            code_challenge_method: 'S256',
            code_challenge: request.codeChallenge,
        };
        for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
        return url.toString();
    }

    protected async exchangeCode(context: SignInContext, exchange: CodeExchange): Promise<AccountCredential> {
        const savedClientId = context.previous?.clientId;
        const returnedClientId = exchange.callback.get('client_id') ?? undefined;
        if (savedClientId && returnedClientId && returnedClientId !== savedClientId) {
            throw new Error('ChatGPT returned a different app registration than the one saved for this account; sign in again.');
        }
        const clientId = savedClientId ?? returnedClientId;
        if (!clientId || clientId === CHATGPT_AUTH.dynamicClientId) throw new Error('ChatGPT did not finish registering this app (no client id in the callback); sign in again.');
        const tokens = await postForm(CHATGPT_AUTH.token, {
            grant_type: 'authorization_code',
            client_id: clientId,
            code: exchange.code,
            code_verifier: exchange.codeVerifier,
            redirect_uri: exchange.redirectUri,
            resource: CHATGPT_AUTH.resource,
        });
        const claims = await verifyIdToken(tokens.id_token, { jwksUrl: CHATGPT_AUTH.jwks, issuer: CHATGPT_AUTH.issuer, audience: clientId, nonce: exchange.nonce });
        const scopes = String(tokens.scope ?? exchange.callback.get('scope') ?? '').split(/[\s+]+/).filter(Boolean);
        if (!scopes.includes(CHATGPT_AUTH.planScope)) {
            throw new AccountSetupError(this.name, 'ChatGPT plan use was not granted. It needs a ChatGPT Plus or Pro plan, and the user must allow it on the consent screen (or in ChatGPT Settings → Usage).');
        }
        return {
            provider: this.name,
            kind: 'oauth',
            secret: tokens.access_token,
            refreshToken: tokens.refresh_token,
            expiresAt: Date.now() + Number(tokens.expires_in ?? 3600) * 1000,
            clientId,
            idToken: tokens.id_token,
            scopes,
            account: { id: claims.sub, email: claims.email, name: claims.name },
            savedAt: Date.now(),
        };
    }

    async refresh(credential: AccountCredential): Promise<AccountCredential> {
        if (!credential.refreshToken || !credential.clientId) throw new SignInRequiredError(this.displayName);
        try {
            const tokens = await postForm(CHATGPT_AUTH.token, {
                grant_type: 'refresh_token',
                client_id: credential.clientId,
                refresh_token: credential.refreshToken,
                resource: CHATGPT_AUTH.resource,
            });
            return {
                ...credential,
                secret: tokens.access_token,
                refreshToken: tokens.refresh_token ?? credential.refreshToken,
                expiresAt: Date.now() + Number(tokens.expires_in ?? 3600) * 1000,
                idToken: tokens.id_token ?? credential.idToken,
                scopes: tokens.scope ? String(tokens.scope).split(/\s+/) : credential.scopes,
            };
        } catch (error) {
            if (error instanceof OAuthError && error.code && TERMINAL_REFRESH_ERRORS.has(error.code)) {
                throw new SignInRequiredError(this.displayName, 'Your ChatGPT sign-in has ended; sign in again.');
            }
            throw error;
        }
    }

    /** Revoke the refresh token (best effort); the caller clears the local tokens either way. */
    async signOut(credential: AccountCredential): Promise<void> {
        if (!credential.refreshToken || !credential.clientId) return;
        const discovery = await fetch(CHATGPT_AUTH.discovery).then(r => (r.ok ? r.json() : {})).catch(() => ({})) as { revocation_endpoint?: string };
        if (!discovery.revocation_endpoint) return;
        await fetch(discovery.revocation_endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: credential.refreshToken, token_type_hint: 'refresh_token', client_id: credential.clientId }),
        }).catch(() => undefined);
    }

    /** The models this ChatGPT account may use, in OpenAI's order. */
    async listModels(credential: AccountCredential): Promise<Array<{ id: string; name: string }>> {
        const response = await fetch(`${CHATGPT_AUTH.resource}/models`, { headers: { Authorization: `Bearer ${credential.secret}` } });
        if (!response.ok) throw new Error(`Could not list ChatGPT models (${response.status})`);
        const data = await response.json() as { models?: Array<{ slug: string; display_name?: string; visibility?: string }> };
        return (data.models ?? []).filter(m => m.visibility === undefined || m.visibility === 'list').map(m => ({ id: m.slug, name: m.display_name ?? m.slug }));
    }

    async createEngine(credential: AccountCredential, config: AccountConfig): Promise<AbstractInferenceEngine> {
        const model = config.model ?? (await this.listModels(credential))[0]?.id;
        if (!model) throw new AccountSetupError(this.name, 'This ChatGPT account has no models available for apps.');
        const engine = new HttpApiEngine();
        await engine.initialize({ apiConfig: { provider: 'openai-responses', baseUrl: CHATGPT_AUTH.resource, apiKey: credential.secret, modelName: model } });
        return engine;
    }
}
