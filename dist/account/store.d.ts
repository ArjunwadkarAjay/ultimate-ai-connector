import type { AccountStore } from './types.js';
/** Keeps sign-ins for the life of the page or process only. */
export declare class MemoryAccountStore implements AccountStore {
    private readonly values;
    get<T>(key: string): Promise<T | undefined>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
}
/** Storage keys, one place for every provider. */
export declare const accountKeys: {
    /** One account's credential; without `id`, the single sign-in saved by versions before multi-account. */
    credential: (provider: string, id?: string) => string;
    /** The saved accounts of a provider and which one is active. */
    index: (provider: string) => string;
    /** The app registration (OAuth client) issued for this device, kept across sign-outs. */
    registration: (provider: string) => string;
    device: (provider: string, name: string) => string;
};
