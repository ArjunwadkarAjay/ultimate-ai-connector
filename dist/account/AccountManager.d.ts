import type { AccountCredential, AccountInfo, AccountStore } from './types.js';
/** One account the user signed in with on this device. */
export interface SavedAccount {
    /** Stable id on this device; pass it as `account.accountId` or to `switchAccount()`. */
    id: string;
    provider: string;
    /** Who signed in, when the provider says. */
    account?: AccountInfo;
    /** Unix milliseconds of the last sign-in. */
    savedAt: number;
    /** The account used when no `accountId` is given. */
    active: boolean;
    /** false when the sign-in ended (expired or revoked) and the user must sign in again. */
    signedIn: boolean;
}
/**
 * Several accounts per provider on one device: an index per provider (`accounts:<provider>`), one
 * credential per account (`credential:<provider>:<id>`) and the app registration kept across sign-outs
 * (`registration:<provider>`). A single saved sign-in from earlier versions (`credential:<provider>`)
 * is moved into the index the first time it is read.
 */
export declare class AccountManager {
    private readonly store;
    constructor(store: AccountStore);
    /** Saved accounts of one provider, or of every registered provider. Active account first. */
    list(provider?: string): Promise<SavedAccount[]>;
    /** The id of the account used by default for `provider`. */
    activeId(provider: string): Promise<string | undefined>;
    /** The credential of account `id`, or of the active account. Undefined when that account is signed out. */
    credential(provider: string, id?: string): Promise<{
        id: string;
        credential: AccountCredential;
    } | undefined>;
    /**
     * Save a sign-in and make it the active account. It replaces account `replaceId` when given, else
     * the saved account with the same identity (provider account id or e-mail); otherwise it is added.
     */
    save(credential: AccountCredential, replaceId?: string): Promise<string>;
    /** Replace the stored credential of an account (renewed tokens), keeping it where it is in the list. */
    update(id: string, credential: AccountCredential): Promise<void>;
    /** Forget the tokens of an account but keep it listed, so the user can sign in to it again. */
    markSignedOut(provider: string, id: string): Promise<void>;
    setActive(provider: string, id: string): Promise<void>;
    /** Remove an account from this device. When it was active, the next saved account becomes active. */
    remove(provider: string, id: string): Promise<void>;
    /** The app registration issued for this device (e.g. ChatGPT's OAuth client), kept across sign-outs. */
    registration(provider: string): Promise<AccountCredential | undefined>;
    saveRegistration(credential: AccountCredential): Promise<void>;
    private index;
    /** Move a sign-in saved by an earlier version (one per provider) into the index. */
    private migrate;
    private writeIndex;
}
export declare function hasSession(credential: AccountCredential): boolean;
/** What survives sign-out: the issued app registration and who it belongs to, no tokens. */
export declare function registrationOnly(credential: AccountCredential): AccountCredential;
