import { AccountEngine, type AccountStore, type SignInHost, type SignInOptions } from '@ultimate-ai-connector/core';
/** Where Node keeps sign-ins: ~/.config/ultimate-ai-connector/accounts.json (or $ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE). */
export declare function defaultAccountsFile(env?: NodeJS.ProcessEnv): string;
/**
 * Sign-ins in one JSON file readable only by this user (0600), written atomically. Writes are
 * serialised so a token refresh and a sign-in never overwrite each other.
 */
export declare class FileAccountStore implements AccountStore {
    readonly file: string;
    private queue;
    constructor(file?: string);
    private readAll;
    private update;
    get<T>(key: string): Promise<T | undefined>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
}
/** Open a URL in the user's browser (best effort; the URL is also printed). */
export declare function openSystemBrowser(url: string): void;
/**
 * Node sign-in: a one-shot server on the loopback interface receives the provider's callback, and
 * the system browser shows the provider's page.
 */
export declare class LoopbackSignInHost implements SignInHost {
    private readonly open;
    private readonly log;
    readonly platform: "node";
    constructor(open?: (url: string) => void, log?: (message: string) => void);
    authorize(buildUrl: (redirectUri: string) => string | Promise<string>, options?: SignInOptions): Promise<URLSearchParams>;
}
/**
 * forceEngine 'account' in Node: the system browser shows the provider's sign-in, a loopback
 * server receives the answer, and sign-ins are kept in a 0600 file in the user's config folder.
 */
export declare class AccountNodeEngine extends AccountEngine {
    constructor(host?: SignInHost, store?: AccountStore);
}
