import { AbstractInferenceEngine, type GenerateOptions, type GenerateResponse, type InitializeOptions } from '../engine.js';
import { ApiRequestError } from '../engines/HttpApiEngine.js';
import { AccountSetupError, SignInRequiredError } from './errors.js';
import { requireAccountProvider } from './registry.js';
import { MemoryAccountStore } from './store.js';
import { AccountManager, hasSession, type SavedAccount } from './AccountManager.js';
import type { AccountConfig, AccountCredential, AccountInfo, AccountProvider, AccountStore, SignInHost } from './types.js';

/** A provider that signs in somewhere else (browsers: on the user's computer, through the bridge). */
export interface RemoteAccountSession {
    /** Connected engine that runs requests once signed in. */
    engine: AbstractInferenceEngine;
    status(): { signedIn: boolean; account?: AccountInfo };
    signIn(): Promise<{ signedIn: boolean; account?: AccountInfo }>;
    signOut(): Promise<void>;
}

/** What each platform supplies to AccountEngine (like AcpEngine's transport). */
export interface AccountPlatform {
    host: SignInHost;
    /** Where sign-ins are kept when the app passes no `store` and `remember` is not false. */
    defaultStore(): AccountStore;
    /** Browsers: run a `runsIn: 'local'` provider through the bridge. Leave out where that is not possible. */
    openRemote?(provider: AccountProvider, config: AccountConfig): Promise<RemoteAccountSession>;
}

/** Renew tokens this long before they expire. */
const REFRESH_MARGIN_MS = 60_000;

/**
 * forceEngine 'account': the user signs in with their own AI-provider account (OpenRouter, Puter,
 * ChatGPT, …) and their plan or credits pay for the requests. One lifecycle for every provider:
 * initialize() restores a saved sign-in (or throws SignInRequiredError), signIn() runs the
 * provider's sign-in, and requests go to the engine the provider creates.
 */
export class AccountEngine extends AbstractInferenceEngine {
    private config: AccountConfig | null = null;
    private provider: AccountProvider | null = null;
    private storeInstance: AccountStore | null = null;
    private credential: AccountCredential | null = null;
    /** Id of the saved account in use. */
    private accountId: string | undefined;
    private delegate: AbstractInferenceEngine | null = null;
    private remote: RemoteAccountSession | null = null;
    private refreshing: Promise<AccountCredential> | null = null;

    constructor(private readonly platform: AccountPlatform) {
        super();
    }

    private configure(options?: InitializeOptions): { config: AccountConfig; provider: AccountProvider } {
        if (options?.account && options.account !== this.config) {
            this.config = options.account;
            this.provider = requireAccountProvider(options.account.provider);
            this.storeInstance = null;
            this.managerInstance = null;
        }
        if (!this.config || !this.provider) throw new Error("forceEngine 'account' needs `account`, e.g. { provider: 'openrouter' }");
        return { config: this.config, provider: this.provider };
    }

    private managerInstance: AccountManager | null = null;

    /** The saved accounts on this device (several per provider). */
    get accounts(): AccountManager {
        if (!this.managerInstance) this.managerInstance = new AccountManager(this.store);
        return this.managerInstance;
    }

    private get store(): AccountStore {
        if (!this.storeInstance) {
            this.storeInstance = this.config?.store ?? (this.config?.remember === false ? new MemoryAccountStore() : this.platform.defaultStore());
        }
        return this.storeInstance;
    }

    /** 'here' when this platform signs in itself; 'remote' when it goes through the bridge. */
    private placement(provider: AccountProvider): 'here' | 'remote' {
        const platform = this.platform.host.platform;
        if (provider.runsIn === 'local' && platform === 'browser') {
            if (!this.platform.openRemote) throw new AccountSetupError(provider.name, `${provider.displayName} sign-in runs only on the user's computer. ${provider.setup.app}`);
            return 'remote';
        }
        if (provider.runsIn === 'browser' && platform !== 'browser') {
            throw new AccountSetupError(provider.name, `${provider.displayName} sign-in runs only in a web page.`);
        }
        return 'here';
    }

    private async openRemote(provider: AccountProvider, config: AccountConfig): Promise<RemoteAccountSession> {
        if (!this.remote) this.remote = await this.platform.openRemote!(provider, config);
        return this.remote;
    }

    /** Restore a saved sign-in. Throws SignInRequiredError when the user has to sign in first. */
    async initialize(options?: InitializeOptions): Promise<void> {
        if (this.initialized) return;
        const { config, provider } = this.configure(options);
        if (this.placement(provider) === 'remote') {
            const remote = await this.openRemote(provider, config);
            if (!remote.status().signedIn) throw new SignInRequiredError(provider.displayName);
            this.delegate = remote.engine;
            this.initialized = true;
            return;
        }
        const saved = await this.accounts.credential(provider.name, config.accountId);
        if (!saved) throw new SignInRequiredError(provider.displayName);
        this.accountId = saved.id;
        await this.activate(saved.credential);
    }

    /**
     * Run the provider's sign-in (call from a click: it opens a window) and get ready to send requests.
     * Resolves with who signed in, when the provider says.
     */
    async signIn(options?: InitializeOptions): Promise<AccountInfo | undefined> {
        const { config, provider } = this.configure(options);
        if (this.placement(provider) === 'remote') {
            const remote = await this.openRemote(provider, config);
            const status = await remote.signIn();
            if (!status.signedIn) throw new SignInRequiredError(provider.displayName);
            this.delegate = remote.engine;
            this.initialized = true;
            return status.account;
        }
        // Re-signing an account passes its old credential (reauthorization hints); a new account gets only the app registration.
        const replaceId = config.addAccount ? undefined : config.accountId ?? this.accountId ?? await this.accounts.activeId(provider.name);
        const current = replaceId ? await this.accounts.credential(provider.name, replaceId) : undefined;
        const previous = current?.credential ?? await this.accounts.registration(provider.name);
        const credential = await provider.signIn({ host: this.platform.host, config, deviceStore: this.store, previous });
        this.accountId = await this.accounts.save(credential, replaceId);
        await this.activate(credential);
        return credential.account;
    }

    /** Saved accounts for this provider (the one in use first). */
    async listAccounts(): Promise<SavedAccount[]> {
        const { provider } = this.configure();
        if (this.remote) {
            const status = this.remote.status();
            return status.signedIn ? [{ id: 'remote', provider: provider.name, account: status.account, savedAt: 0, active: true, signedIn: true }] : [];
        }
        return this.accounts.list(provider.name);
    }

    /** Id of the saved account in use. */
    getAccountId(): string | undefined {
        return this.remote ? (this.remote.status().signedIn ? 'remote' : undefined) : this.accountId;
    }

    /** Use another saved account (no window opens). Throws SignInRequiredError when that account must sign in again. */
    async switchAccount(id: string): Promise<AccountInfo | undefined> {
        const { provider } = this.configure();
        if (this.remote) throw new AccountSetupError(provider.name, `${provider.displayName} keeps one account, on the user's computer.`);
        const saved = await this.accounts.credential(provider.name, id);
        if (!saved) {
            if ((await this.accounts.list(provider.name)).some(a => a.id === id)) throw new SignInRequiredError(provider.displayName);
            throw new Error(`No saved ${provider.displayName} account "${id}".`);
        }
        await this.accounts.setActive(provider.name, id);
        this.accountId = id;
        await this.activate(saved.credential);
        return saved.credential.account;
    }

    /** Sign out of one saved account and forget it on this device. Signing out of the one in use stops requests until the next sign-in. */
    async removeAccount(id: string): Promise<void> {
        const { provider } = this.configure();
        if (this.remote || id === this.accountId) {
            await this.signOut();
            if (!this.remote) await this.accounts.remove(provider.name, id);
            return;
        }
        const saved = await this.accounts.credential(provider.name, id);
        if (saved) await provider.signOut?.(saved.credential, this.platform.host).catch(() => undefined);
        await this.accounts.remove(provider.name, id);
    }

    /** End the sign-in on this device (and with the provider, when it supports that). */
    async signOut(): Promise<void> {
        const { provider } = this.configure();
        if (this.remote) {
            await this.remote.signOut();
        } else {
            const id = this.accountId ?? await this.accounts.activeId(provider.name);
            const saved = this.credential ?? (id ? (await this.accounts.credential(provider.name, id))?.credential : undefined);
            if (saved) await provider.signOut?.(saved, this.platform.host).catch(() => undefined);
            // The account stays listed (signed out) and the app registration is kept, so the next sign-in reuses it.
            if (saved?.clientId) await this.accounts.saveRegistration(saved);
            if (id) await this.accounts.markSignedOut(provider.name, id);
        }
        this.credential = null;
        await this.disposeDelegate();
        this.initialized = false;
    }

    isSignedIn(): boolean {
        if (this.remote) return this.remote.status().signedIn;
        return Boolean(this.credential && hasSession(this.credential));
    }

    /** Who is signed in, when the provider says. */
    getAccount(): AccountInfo | undefined {
        if (this.remote) return this.remote.status().account;
        return this.credential?.account;
    }

    /** Models the signed-in account may use, when the provider can list them. */
    async listModels(): Promise<Array<{ id: string; name: string }>> {
        const { provider } = this.configure();
        if (!provider.listModels || !this.credential) return [];
        return provider.listModels(await this.fresh(this.credential));
    }

    private async activate(credential: AccountCredential): Promise<void> {
        const { config, provider } = this.configure();
        this.credential = await this.fresh(credential);
        const engine = await provider.createEngine(this.credential, config, this.platform.host);
        await this.disposeDelegate();
        this.delegate = engine;
        this.initialized = true;
    }

    /** Renew the credential when it is about to expire; one renewal at a time (refresh tokens rotate). */
    private async fresh(credential: AccountCredential, force = false): Promise<AccountCredential> {
        const { config, provider } = this.configure();
        const expiring = credential.expiresAt !== undefined && credential.expiresAt - REFRESH_MARGIN_MS <= Date.now();
        if ((!expiring && !force) || !provider.refresh) return credential;
        if (!this.refreshing) {
            this.refreshing = provider.refresh(credential, config)
                .then(async renewed => {
                    if (this.accountId) await this.accounts.update(this.accountId, renewed);
                    return renewed;
                })
                .catch(async error => {
                    if (error instanceof SignInRequiredError) {
                        if (credential.clientId) await this.accounts.saveRegistration(credential);
                        if (this.accountId) await this.accounts.markSignedOut(provider.name, this.accountId);
                        this.credential = null;
                        this.initialized = false;
                    }
                    throw error;
                })
                .finally(() => {
                    this.refreshing = null;
                });
        }
        return this.refreshing;
    }

    /** The engine for the next request, with a credential that is still valid. */
    private async ready(force = false): Promise<AbstractInferenceEngine> {
        if (!this.initialized) await this.initialize();
        if (this.remote) return this.delegate!;
        const current = this.credential!;
        const renewed = await this.fresh(current, force);
        if (renewed !== current) await this.activate(renewed);
        return this.delegate!;
    }

    private canRetry(error: unknown): boolean {
        return !this.remote && Boolean(this.provider?.refresh) && error instanceof ApiRequestError && error.status === 401;
    }

    async generate(text: string, options: GenerateOptions = {}): Promise<GenerateResponse> {
        let engine = await this.ready();
        try {
            return { ...await engine.generate(text, options), engine: 'account' };
        } catch (error) {
            if (!this.canRetry(error)) throw error;
            // The access token was rejected early (revoked or clock skew): renew once and retry.
            engine = await this.ready(true);
            return { ...await engine.generate(text, options), engine: 'account' };
        }
    }

    async *generateStream(text: string, options: GenerateOptions = {}): AsyncGenerator<string, void, unknown> {
        let engine = await this.ready();
        let started = false;
        try {
            for await (const chunk of streamOf(engine, text, options)) {
                started = true;
                yield chunk;
            }
        } catch (error) {
            if (started || !this.canRetry(error)) throw error;
            engine = await this.ready(true);
            yield* streamOf(engine, text, options);
        }
    }

    getLastMetrics() {
        return this.delegate ? this.delegate.getLastMetrics() : super.getLastMetrics();
    }

    private async disposeDelegate(): Promise<void> {
        const engine = this.delegate;
        this.delegate = null;
        if (engine && engine !== this.remote?.engine) await engine.dispose().catch(() => undefined);
    }

    async dispose(): Promise<void> {
        await this.disposeDelegate();
        const remote = this.remote;
        this.remote = null;
        if (remote) await remote.engine.dispose().catch(() => undefined);
        this.initialized = false;
    }

    async clearCache(): Promise<void> {
        return;
    }
}

async function* streamOf(engine: AbstractInferenceEngine, text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown> {
    if (engine.generateStream) {
        yield* engine.generateStream(text, options);
        return;
    }
    yield (await engine.generate(text, options)).content;
}
