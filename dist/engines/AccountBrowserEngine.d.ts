import { AccountEngine, type AccountConfig, type AccountProvider, type AccountStore, type RemoteAccountSession, type SignInHost, type SignInOptions } from '@ultimate-ai-connector/core';
/** Sign-ins kept in this site's localStorage (other sites cannot read them). */
export declare class LocalStorageAccountStore implements AccountStore {
    private readonly storage;
    private readonly prefix;
    constructor(storage?: Storage, prefix?: string);
    get<T>(key: string): Promise<T | undefined>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
}
/**
 * Finish a sign-in in the popup: when this page was opened as a provider's callback, hand the
 * answer to the page that started the sign-in (BroadcastChannel, which still works when the site's
 * cross-origin isolation cut the popup off from its opener) and close the popup. BrowserEngine calls
 * it for you; call it first thing on your callback page. Returns true when it handled a callback, so
 * the page can skip rendering.
 */
export declare function handleSignInCallback(location?: Location): boolean;
/**
 * Open the sign-in window now, while the click is still being handled. Safari (and Firefox) allow a
 * popup only when it is opened directly in the click; the sign-in itself first reads saved accounts and
 * prepares PKCE, so its own `window.open` would come too late and be blocked. The sign-in then loads
 * the provider's page into this window. Returns a function that closes the window if the sign-in did not
 * use it (also done after 60 s).
 */
export declare function reserveSignInWindow(): () => void;
/** Whether this browser has a saved sign-in for `provider` (synchronous, for deciding in a click). */
export declare function hasSavedSignIn(provider: string, storage?: Storage | undefined): boolean;
/** Browser sign-in: a popup to the provider that comes back to this site. */
export declare class PopupSignInHost implements SignInHost {
    readonly platform: "browser";
    private readonly scripts;
    authorize(buildUrl: (redirectUri: string) => string | Promise<string>, options?: SignInOptions): Promise<URLSearchParams>;
    loadScript(src: string): Promise<void>;
}
/**
 * Providers that sign in only on the user's computer (ChatGPT): the bridge's agent of the same
 * name signs in there and runs the requests; this page never sees the tokens.
 */
export declare function openBridgeAccount(provider: AccountProvider, config: AccountConfig): Promise<RemoteAccountSession>;
/**
 * forceEngine 'account' in browsers: sign-in popups that return to this site, sign-ins kept in this
 * site's localStorage, provider SDKs loaded on demand, and ChatGPT through the local bridge.
 */
export declare class AccountBrowserEngine extends AccountEngine {
    constructor();
}
