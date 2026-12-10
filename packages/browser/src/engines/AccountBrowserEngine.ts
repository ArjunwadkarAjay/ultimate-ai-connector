import {
    AccountEngine,
    AccountSetupError,
    SignInCancelledError,
    type AccountConfig,
    type AccountInfo,
    type AccountProvider,
    type AccountStore,
    type RemoteAccountSession,
    type SignInHost,
    type SignInOptions,
} from '@ultimate-ai-connector/core';
import { AcpBridgeEngine } from './AcpBridgeEngine.js';

const CHANNEL = 'ultimate-ai-connector-signin';
const PENDING_PREFIX = 'uac:signin:';
const STORE_PREFIX = 'uac:account:';

/** Sign-ins kept in this site's localStorage (other sites cannot read them). */
export class LocalStorageAccountStore implements AccountStore {
    constructor(private readonly storage: Storage = globalThis.localStorage, private readonly prefix = STORE_PREFIX) {}

    async get<T>(key: string): Promise<T | undefined> {
        const value = this.storage.getItem(this.prefix + key);
        if (value === null) return undefined;
        try {
            return JSON.parse(value) as T;
        } catch {
            return undefined;
        }
    }

    async set(key: string, value: unknown): Promise<void> {
        this.storage.setItem(this.prefix + key, JSON.stringify(value));
    }

    async remove(key: string): Promise<void> {
        this.storage.removeItem(this.prefix + key);
    }
}

interface CallbackMessage {
    state: string;
    params: string;
}

/**
 * Finish a sign-in in the popup: when this page was opened as a provider's callback, hand the
 * answer to the page that started the sign-in and close the popup. BrowserEngine calls it for
 * you; call it yourself on a dedicated callback page (`account.callbackUrl`). Returns true when it
 * handled a callback.
 */
export function handleSignInCallback(location: Location = globalThis.location): boolean {
    if (!location || typeof localStorage === 'undefined') return false;
    const params = new URLSearchParams(location.search);
    let state = params.get('state');
    if (!state && params.get('error')) {
        // Some providers leave out `state` when the user declines: answer the only pending sign-in.
        const pending = Object.keys(localStorage).filter(key => key.startsWith(PENDING_PREFIX));
        if (pending.length === 1) state = pending[0].slice(PENDING_PREFIX.length);
    }
    if (!state || localStorage.getItem(PENDING_PREFIX + state) === null) return false;
    localStorage.removeItem(PENDING_PREFIX + state);
    const message: CallbackMessage = { state, params: params.toString() };
    try {
        const channel = new BroadcastChannel(CHANNEL);
        channel.postMessage(message);
        channel.close();
    } catch {
        // No BroadcastChannel: the opener reads the popup's address instead.
    }
    // Drop the code from the address bar, then close the popup.
    history.replaceState(null, '', location.pathname + location.hash);
    if ((globalThis as { opener?: unknown }).opener) setTimeout(() => globalThis.close(), 50);
    return true;
}

/** Browser sign-in: a popup to the provider that comes back to this site. */
export class PopupSignInHost implements SignInHost {
    readonly platform = 'browser' as const;
    private readonly scripts = new Map<string, Promise<void>>();

    async authorize(buildUrl: (redirectUri: string) => string | Promise<string>, options: SignInOptions = {}): Promise<URLSearchParams> {
        // Open the window first, while the click still counts as a user action (popup blockers).
        const popup = globalThis.open('', 'ultimate-ai-connector-signin', 'popup,width=520,height=720');
        if (!popup) throw new AccountSetupError('sign-in', 'The browser blocked the sign-in window: call signIn() from a click or tap, or allow pop-ups for this site.');
        const redirectUri = options.callbackUrl ?? `${location.origin}${location.pathname}`;
        let url: string;
        try {
            url = await buildUrl(redirectUri);
        } catch (error) {
            popup.close();
            throw error;
        }
        const state = new URL(url).searchParams.get('state') ?? '';
        localStorage.setItem(PENDING_PREFIX + state, String(Date.now()));
        try {
            popup.location.href = url;
            return await waitForCallback(popup, state, options.timeoutMs ?? 300_000);
        } finally {
            localStorage.removeItem(PENDING_PREFIX + state);
        }
    }

    loadScript(src: string): Promise<void> {
        let loading = this.scripts.get(src);
        if (!loading) {
            loading = new Promise<void>((resolve, reject) => {
                if (document.querySelector(`script[src="${src}"]`)) return resolve();
                const script = document.createElement('script');
                script.src = src;
                script.async = true;
                script.onload = () => resolve();
                script.onerror = () => {
                    this.scripts.delete(src);
                    reject(new Error(`Could not load ${src}`));
                };
                document.head.appendChild(script);
            });
            this.scripts.set(src, loading);
        }
        return loading;
    }
}

/** Resolve with the callback's parameters, from the BroadcastChannel or by reading the popup's address. */
function waitForCallback(popup: Window, state: string, timeoutMs: number): Promise<URLSearchParams> {
    return new Promise((resolve, reject) => {
        const opened = Date.now();
        // Providers that isolate their pages (COOP) make the popup look closed right after it leaves
        // this site; only a window that looked open for a while and then closed means the user closed it.
        let seenOpen = false;
        let channel: BroadcastChannel | undefined;
        const finish = (result: URLSearchParams | Error) => {
            clearInterval(timer);
            channel?.close();
            try {
                if (!popup.closed) popup.close();
            } catch {
                // already gone
            }
            if (result instanceof Error) reject(result);
            else resolve(result);
        };
        try {
            channel = new BroadcastChannel(CHANNEL);
            channel.onmessage = (event: MessageEvent<CallbackMessage>) => {
                if (event.data?.state === state) finish(new URLSearchParams(event.data.params));
            };
        } catch {
            channel = undefined;
        }
        const timer = setInterval(() => {
            if (Date.now() - opened > timeoutMs) return finish(new SignInCancelledError('the provider', 'Sign-in timed out.'));
            let closed = true;
            try {
                closed = popup.closed;
            } catch {
                closed = false;
            }
            if (!closed && Date.now() - opened > 3000) seenOpen = true;
            if (closed) {
                if (seenOpen) finish(new SignInCancelledError('the provider', 'The sign-in window was closed.'));
                return;
            }
            try {
                // Readable only once the popup is back on this site.
                const search = popup.location.search;
                if (!search) return;
                const params = new URLSearchParams(search);
                if (params.get('state') === state || (params.get('error') && !params.get('state'))) finish(params);
            } catch {
                // Still on the provider's site.
            }
        }, 250);
    });
}

/**
 * Providers that sign in only on the user's computer (ChatGPT): the bridge's agent of the same
 * name signs in there and runs the requests; this page never sees the tokens.
 */
export async function openBridgeAccount(provider: AccountProvider, config: AccountConfig): Promise<RemoteAccountSession> {
    const engine = new AcpBridgeEngine();
    try {
        await engine.initialize({ agent: { name: provider.name, bridgeUrl: config.bridgeUrl, pairingCode: config.pairingCode } });
    } catch (error) {
        throw new AccountSetupError(provider.name, `${provider.displayName} sign-in runs on your computer through the local bridge, which could not be reached: ${(error as Error)?.message ?? error}. ${provider.setup.app}`);
    }
    let status = readStatus(engine.getAgentInfo()?.meta);
    return {
        engine,
        status: () => status,
        async signIn() {
            // authenticate resolves once the user finished signing in on their computer.
            const reply = readStatus(await engine.authenticate(provider.name));
            status = { signedIn: true, account: reply.account };
            return status;
        },
        async signOut() {
            await engine.logout();
            status = { signedIn: false };
        },
    };
}

/** The sign-in status ultimate-ai-connector's agent reports in `_meta`. */
function readStatus(meta: Record<string, unknown> | undefined): { signedIn: boolean; account?: AccountInfo } {
    const status = meta?.['ultimate-ai-connector/account'] as { signedIn?: boolean; account?: AccountInfo } | undefined;
    return { signedIn: Boolean(status?.signedIn), account: status?.account };
}

/**
 * forceEngine 'account' in browsers: sign-in popups that return to this site, sign-ins kept in this
 * site's localStorage, provider SDKs loaded on demand, and ChatGPT through the local bridge.
 */
export class AccountBrowserEngine extends AccountEngine {
    constructor() {
        super({
            host: new PopupSignInHost(),
            defaultStore: () => new LocalStorageAccountStore(),
            openRemote: openBridgeAccount,
        });
    }
}
