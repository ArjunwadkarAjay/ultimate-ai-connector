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

/** A sign-in this page started: kept after it finishes so a late popup still knows to close. */
interface PendingSignIn {
    at: number;
    done?: boolean;
}

function readPending(state: string): PendingSignIn | undefined {
    const raw = localStorage.getItem(PENDING_PREFIX + state);
    if (raw === null) return undefined;
    try {
        const value = JSON.parse(raw);
        return typeof value === 'object' && value ? value : { at: Number(value) || 0 };
    } catch {
        return { at: 0 };
    }
}

/** Forget sign-ins older than ten minutes. */
function dropStalePending(now = Date.now()): void {
    for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(PENDING_PREFIX)) continue;
        const pending = readPending(key.slice(PENDING_PREFIX.length));
        if (!pending || now - pending.at > 600_000) localStorage.removeItem(key);
    }
}

/**
 * Finish a sign-in in the popup: when this page was opened as a provider's callback, hand the
 * answer to the page that started the sign-in (BroadcastChannel, which still works when the site's
 * cross-origin isolation cut the popup off from its opener) and close the popup. BrowserEngine calls
 * it for you; call it first thing on your callback page. Returns true when it handled a callback, so
 * the page can skip rendering.
 */
export function handleSignInCallback(location: Location = globalThis.location): boolean {
    if (!location || typeof localStorage === 'undefined') return false;
    const params = new URLSearchParams(location.search);
    if (!params.has('code') && !params.has('error')) return false;
    let state = params.get('state');
    if (!state && params.get('error')) {
        // Some providers leave out `state` when the user declines: answer the only pending sign-in.
        const pending = Object.keys(localStorage).filter(key => key.startsWith(PENDING_PREFIX) && !readPending(key.slice(PENDING_PREFIX.length))?.done);
        if (pending.length === 1) state = pending[0].slice(PENDING_PREFIX.length);
    }
    const pending = state ? readPending(state) : undefined;
    if (!state || !pending) return false;
    if (!pending.done) {
        const message: CallbackMessage = { state, params: params.toString() };
        try {
            const channel = new BroadcastChannel(CHANNEL);
            channel.postMessage(message);
            channel.close();
        } catch {
            // No BroadcastChannel: the opener reads the popup's address instead.
        }
    }
    // Drop the code from the address bar, then close the popup (allowed: it was opened by a script,
    // or has a single history entry after isolation replaced its browsing context).
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => globalThis.close(), 50);
    return true;
}

const WINDOW_NAME = 'ultimate-ai-connector-signin';
const WINDOW_FEATURES = 'popup,width=520,height=720';
let reserved: Window | null = null;

/**
 * Open the sign-in window now, while the click is still being handled. Safari (and Firefox) allow a
 * popup only when it is opened directly in the click; the sign-in itself first reads saved accounts and
 * prepares PKCE, so its own `window.open` would come too late and be blocked. The sign-in then loads
 * the provider's page into this window. Returns a function that closes the window if the sign-in did not
 * use it (also done after 60 s).
 */
export function reserveSignInWindow(): () => void {
    if (typeof document === 'undefined' || typeof globalThis.open !== 'function') return () => undefined;
    if (!reserved || reserved.closed) {
        const win = globalThis.open('about:blank', WINDOW_NAME, WINDOW_FEATURES);
        if (!win) return () => undefined;
        try {
            win.document.title = 'Sign in';
            win.document.body.innerHTML = '<p style="font:15px system-ui,sans-serif;color:#555;text-align:center;margin-top:40vh">Opening sign-in…</p>';
        } catch {
            // Not scriptable: it still works as the sign-in window.
        }
        reserved = win;
    }
    const mine = reserved;
    const release = () => {
        clearTimeout(timer);
        if (reserved !== mine) return; // the sign-in took it
        reserved = null;
        try {
            if (!mine.closed) mine.close();
        } catch {
            // already gone
        }
    };
    const timer = setTimeout(release, 60_000);
    return release;
}

/** Whether this browser has a saved sign-in for `provider` (synchronous, for deciding in a click). */
export function hasSavedSignIn(provider: string, storage: Storage | undefined = globalThis.localStorage): boolean {
    try {
        return Boolean(storage?.getItem(`${STORE_PREFIX}accounts:${provider}`) || storage?.getItem(`${STORE_PREFIX}credential:${provider}`));
    } catch {
        return false;
    }
}

/** Browser sign-in: a popup to the provider that comes back to this site. */
export class PopupSignInHost implements SignInHost {
    readonly platform = 'browser' as const;
    private readonly scripts = new Map<string, Promise<void>>();

    async authorize(buildUrl: (redirectUri: string) => string | Promise<string>, options: SignInOptions = {}): Promise<URLSearchParams> {
        // Open the window first, while the click still counts as a user action (popup blockers).
        // A window reserved in the click (reserveSignInWindow) is used as it is; otherwise open one now.
        const popup = reserved && !reserved.closed ? reserved : globalThis.open('', WINDOW_NAME, WINDOW_FEATURES);
        reserved = null;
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
        dropStalePending();
        localStorage.setItem(PENDING_PREFIX + state, JSON.stringify({ at: Date.now() } satisfies PendingSignIn));
        try {
            popup.location.href = url;
            return await waitForCallback(popup, state, options.timeoutMs ?? 300_000);
        } finally {
            // Keep the marker (as done) so the popup still closes itself if it loads after this.
            localStorage.setItem(PENDING_PREFIX + state, JSON.stringify({ at: Date.now(), done: true } satisfies PendingSignIn));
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

/** How long a popup that looks closed may still answer (isolated sites cut the opener off on return). */
const CLOSED_GRACE_MS = 15_000;

/** Resolve with the callback's parameters, from the BroadcastChannel or by reading the popup's address. */
function waitForCallback(popup: Window, state: string, timeoutMs: number): Promise<URLSearchParams> {
    return new Promise((resolve, reject) => {
        const opened = Date.now();
        // A popup can look closed without being closed: when the provider's or this site's pages are
        // cross-origin isolated (COOP), the browser cuts the popup off from this page. The answer
        // then still arrives on the BroadcastChannel, so wait a little before calling it cancelled.
        let closedSince = 0;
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
            const now = Date.now();
            if (now - opened > timeoutMs) return finish(new SignInCancelledError('the provider', 'Sign-in timed out.'));
            let closed = true;
            try {
                closed = popup.closed;
            } catch {
                closed = false;
            }
            if (closed) {
                closedSince ||= now;
                const grace = channel ? CLOSED_GRACE_MS : 0;
                if (now - closedSince >= grace) finish(new SignInCancelledError('the provider', 'The sign-in window was closed.'));
                return;
            }
            closedSince = 0;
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
