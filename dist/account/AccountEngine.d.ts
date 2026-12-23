import { AbstractInferenceEngine, type GenerateOptions, type GenerateResponse, type InitializeOptions } from '../engine.js';
import { AccountManager, type SavedAccount } from './AccountManager.js';
import type { AccountConfig, AccountInfo, AccountProvider, AccountStore, SignInHost } from './types.js';
/** A provider that signs in somewhere else (browsers: on the user's computer, through the bridge). */
export interface RemoteAccountSession {
    /** Connected engine that runs requests once signed in. */
    engine: AbstractInferenceEngine;
    status(): {
        signedIn: boolean;
        account?: AccountInfo;
    };
    signIn(): Promise<{
        signedIn: boolean;
        account?: AccountInfo;
    }>;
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
/**
 * forceEngine 'account': the user signs in with their own AI-provider account (OpenRouter, Puter,
 * ChatGPT, …) and their plan or credits pay for the requests. One lifecycle for every provider:
 * initialize() restores a saved sign-in (or throws SignInRequiredError), signIn() runs the
 * provider's sign-in, and requests go to the engine the provider creates.
 */
export declare class AccountEngine extends AbstractInferenceEngine {
    private readonly platform;
    private config;
    private provider;
    private storeInstance;
    private credential;
    /** Id of the saved account in use. */
    private accountId;
    private delegate;
    private remote;
    private refreshing;
    constructor(platform: AccountPlatform);
    private configure;
    private managerInstance;
    /** The saved accounts on this device (several per provider). */
    get accounts(): AccountManager;
    private get store();
    /** 'here' when this platform signs in itself; 'remote' when it goes through the bridge. */
    private placement;
    private openRemote;
    /** Restore a saved sign-in. Throws SignInRequiredError when the user has to sign in first. */
    initialize(options?: InitializeOptions): Promise<void>;
    /**
     * Run the provider's sign-in (call from a click: it opens a window) and get ready to send requests.
     * Resolves with who signed in, when the provider says.
     */
    signIn(options?: InitializeOptions): Promise<AccountInfo | undefined>;
    /** Saved accounts for this provider (the one in use first). */
    listAccounts(): Promise<SavedAccount[]>;
    /** Id of the saved account in use. */
    getAccountId(): string | undefined;
    /** Use another saved account (no window opens). Throws SignInRequiredError when that account must sign in again. */
    switchAccount(id: string): Promise<AccountInfo | undefined>;
    /** Sign out of one saved account and forget it on this device. Signing out of the one in use stops requests until the next sign-in. */
    removeAccount(id: string): Promise<void>;
    /** End the sign-in on this device (and with the provider, when it supports that). */
    signOut(): Promise<void>;
    isSignedIn(): boolean;
    /** Who is signed in, when the provider says. */
    getAccount(): AccountInfo | undefined;
    /** Models the signed-in account may use, when the provider can list them. */
    listModels(): Promise<Array<{
        id: string;
        name: string;
    }>>;
    private activate;
    /** Renew the credential when it is about to expire; one renewal at a time (refresh tokens rotate). */
    private fresh;
    /** The engine for the next request, with a credential that is still valid. */
    private ready;
    private canRetry;
    generate(text: string, options?: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    getLastMetrics(): import("../engine.js").GenerationMetrics | null;
    private disposeDelegate;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
}
