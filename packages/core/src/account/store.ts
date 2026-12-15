import type { AccountStore } from './types.js';

/** Keeps sign-ins for the life of the page or process only. */
export class MemoryAccountStore implements AccountStore {
    private readonly values = new Map<string, string>();

    async get<T>(key: string): Promise<T | undefined> {
        const value = this.values.get(key);
        return value === undefined ? undefined : JSON.parse(value) as T;
    }

    async set(key: string, value: unknown): Promise<void> {
        this.values.set(key, JSON.stringify(value));
    }

    async remove(key: string): Promise<void> {
        this.values.delete(key);
    }
}

/** Storage keys, one place for every provider. */
export const accountKeys = {
    /** One account's credential; without `id`, the single sign-in saved by versions before multi-account. */
    credential: (provider: string, id?: string) => (id ? `credential:${provider}:${id}` : `credential:${provider}`),
    /** The saved accounts of a provider and which one is active. */
    index: (provider: string) => `accounts:${provider}`,
    /** The app registration (OAuth client) issued for this device, kept across sign-outs. */
    registration: (provider: string) => `registration:${provider}`,
    device: (provider: string, name: string) => `device:${provider}:${name}`,
};
