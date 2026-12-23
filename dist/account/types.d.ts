import type { AbstractInferenceEngine } from '../engine.js';
/**
 * "Sign in with your account": the user signs in with their own AI-provider account and their plan
 * or credits pay for the requests. Every provider follows the same contract, so adding one is a
 * single registry entry.
 */
export interface AccountConfig {
    /** A provider from `KNOWN_ACCOUNTS`: 'openrouter', 'puter', 'chatgpt'. */
    provider: string;
    /** The provider's model id. Default: the provider's `defaultModel`. */
    model?: string;
    /**
     * Which saved account to use (an id from `listAccounts()`), when the user signed in with more than
     * one. Default: the account used last.
     */
    accountId?: string;
    /**
     * signIn(): add another account instead of replacing the one in use. A sign-in whose identity
     * (account id or e-mail) matches a saved account always updates that account.
     */
    addAccount?: boolean;
    /** Your app's name, shown to the user on the provider's sign-in page (and sent as the OpenRouter title). */
    appName?: string;
    /** Your site's URL (OpenRouter attribution). Browser default: the page's origin. */
    appUrl?: string;
    /** Browser: the page the provider sends the user back to (it must load this library). Default: the current page. */
    callbackUrl?: string;
    /** Keep the sign-in on this device so users stay signed in (default true). false: memory only. */
    remember?: boolean;
    /** Where sign-ins are kept. Browser default: localStorage (site only); Node: a 0600 file in the user's config folder. */
    store?: AccountStore;
    /** Browser, for providers that sign in on the user's computer (ChatGPT): the bridge address. */
    bridgeUrl?: string;
    /** Browser, for providers that sign in on the user's computer: the bridge's pairing code. */
    pairingCode?: string;
    /** Called with the sign-in URL (Node). Default: open the system browser and print the URL. */
    onSignInUrl?: (url: string) => void;
    /** Give up waiting for the user to finish signing in after this many milliseconds (default 5 minutes). */
    signInTimeoutMs?: number;
}
/** What a successful sign-in returns, in one shape for every provider. */
export interface AccountCredential {
    provider: string;
    /** 'api-key': a key the provider issued for this user; 'oauth': access/refresh tokens; 'sdk-session': the provider's SDK keeps the session. */
    kind: 'api-key' | 'oauth' | 'sdk-session';
    /** The API key or access token. Absent for 'sdk-session'. */
    secret?: string;
    refreshToken?: string;
    /** Unix milliseconds when `secret` expires. */
    expiresAt?: number;
    /** OAuth client issued to this app for this user (ChatGPT dynamic registration). */
    clientId?: string;
    idToken?: string;
    scopes?: string[];
    /** Who signed in, when the provider says. */
    account?: AccountInfo;
    /** Unix milliseconds of the sign-in. */
    savedAt: number;
}
export interface AccountInfo {
    id?: string;
    name?: string;
    email?: string;
    plan?: string;
}
/** Key/value storage for credentials and per-device ids (async so files and IndexedDB fit). */
export interface AccountStore {
    get<T = unknown>(key: string): Promise<T | undefined>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
}
/**
 * How a platform shows a sign-in page and receives the provider's answer. Browsers use a popup that
 * returns to this site; Node uses the system browser and a one-shot server on 127.0.0.1.
 */
export interface SignInHost {
    readonly platform: 'browser' | 'node';
    /**
     * Open the provider's page and resolve with the callback's query parameters. `buildUrl` receives
     * the callback URL this host listens on. Node honours `callbackPath` and `port` (0 = any).
     */
    authorize(buildUrl: (redirectUri: string) => string | Promise<string>, options?: SignInOptions): Promise<URLSearchParams>;
    /** Browser: load a provider's SDK script once. */
    loadScript?(src: string): Promise<void>;
}
export interface SignInOptions {
    /** Browser: where the provider returns (default: the current page). */
    callbackUrl?: string;
    /** Node: path of the loopback callback (e.g. '/auth/callback'). */
    callbackPath?: string;
    /** Node: preferred loopback port; another free port is used when it is busy (0 = any). */
    port?: number;
    /** Node: the host name in the callback URL ('127.0.0.1' or 'localhost'). */
    callbackHost?: '127.0.0.1' | 'localhost';
    timeoutMs?: number;
    onUrl?: (url: string) => void;
}
export interface SignInContext {
    host: SignInHost;
    config: AccountConfig;
    /** Per-device values a provider keeps across sign-ins (e.g. ChatGPT's host id); not cleared by sign-out. */
    deviceStore: AccountStore;
    /** The previous credential for this provider, if any (reauthorization hints, issued client id). */
    previous?: AccountCredential;
}
/** One provider: how to sign in, keep the sign-in fresh, and run requests with it. */
export interface AccountProvider {
    name: string;
    displayName: string;
    homepage: string;
    /** 'anywhere': browser and Node; 'browser': needs a page (provider SDK); 'local': only on the user's computer (browsers go through the bridge). */
    runsIn: 'anywhere' | 'browser' | 'local';
    /** What the app owner and the user must do before signing in. */
    setup: {
        app: string;
        user: string;
    };
    /** Model used when `AccountConfig.model` is not set; '' = the account's first available model. */
    defaultModel: string;
    signIn(context: SignInContext): Promise<AccountCredential>;
    /** Renew an expiring credential. Throw `SignInRequiredError` when the user must sign in again. */
    refresh?(credential: AccountCredential, config: AccountConfig): Promise<AccountCredential>;
    /** Tell the provider the sign-in ended (revoke tokens). Best effort. */
    signOut?(credential: AccountCredential, host?: SignInHost): Promise<void>;
    /** Models this account may use (for a model picker). */
    listModels?(credential: AccountCredential): Promise<Array<{
        id: string;
        name: string;
    }>>;
    /** The engine that runs requests with this credential (usually HttpApiEngine). Call `initialize()` on it. */
    createEngine(credential: AccountCredential, config: AccountConfig, host?: SignInHost): Promise<AbstractInferenceEngine>;
}
