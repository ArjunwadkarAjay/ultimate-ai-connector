/** Keeps sign-ins for the life of the page or process only. */
export class MemoryAccountStore {
    values = new Map();
    async get(key) {
        const value = this.values.get(key);
        return value === undefined ? undefined : JSON.parse(value);
    }
    async set(key, value) {
        this.values.set(key, JSON.stringify(value));
    }
    async remove(key) {
        this.values.delete(key);
    }
}
/** Storage keys, one place for every provider. */
export const accountKeys = {
    /** One account's credential; without `id`, the single sign-in saved by versions before multi-account. */
    credential: (provider, id) => (id ? `credential:${provider}:${id}` : `credential:${provider}`),
    /** The saved accounts of a provider and which one is active. */
    index: (provider) => `accounts:${provider}`,
    /** The app registration (OAuth client) issued for this device, kept across sign-outs. */
    registration: (provider) => `registration:${provider}`,
    device: (provider, name) => `device:${provider}:${name}`,
};
//# sourceMappingURL=store.js.map