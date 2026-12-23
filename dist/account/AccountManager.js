import { KNOWN_ACCOUNTS } from './registry.js';
import { accountKeys } from './store.js';
/**
 * Several accounts per provider on one device: an index per provider (`accounts:<provider>`), one
 * credential per account (`credential:<provider>:<id>`) and the app registration kept across sign-outs
 * (`registration:<provider>`). A single saved sign-in from earlier versions (`credential:<provider>`)
 * is moved into the index the first time it is read.
 */
export class AccountManager {
    store;
    constructor(store) {
        this.store = store;
    }
    /** Saved accounts of one provider, or of every registered provider. Active account first. */
    async list(provider) {
        const providers = provider ? [provider] : KNOWN_ACCOUNTS.map(p => p.name);
        const result = [];
        for (const name of providers) {
            const index = await this.index(name);
            const entries = [...index.accounts].sort((a, b) => Number(b.id === index.active) - Number(a.id === index.active));
            for (const entry of entries) {
                const credential = await this.store.get(accountKeys.credential(name, entry.id));
                result.push({ id: entry.id, provider: name, account: entry.account, savedAt: entry.savedAt, active: entry.id === index.active, signedIn: Boolean(credential && hasSession(credential)) });
            }
        }
        return result;
    }
    /** The id of the account used by default for `provider`. */
    async activeId(provider) {
        return (await this.index(provider)).active;
    }
    /** The credential of account `id`, or of the active account. Undefined when that account is signed out. */
    async credential(provider, id) {
        const index = await this.index(provider);
        const chosen = id ?? index.active;
        if (!chosen || !index.accounts.some(a => a.id === chosen))
            return undefined;
        const credential = await this.store.get(accountKeys.credential(provider, chosen));
        return credential && hasSession(credential) ? { id: chosen, credential } : undefined;
    }
    /**
     * Save a sign-in and make it the active account. It replaces account `replaceId` when given, else
     * the saved account with the same identity (provider account id or e-mail); otherwise it is added.
     */
    async save(credential, replaceId) {
        const provider = credential.provider;
        const index = await this.index(provider);
        const identity = identityOf(credential.account);
        const existing = (replaceId && index.accounts.find(a => a.id === replaceId))
            || (identity && index.accounts.find(a => identityOf(a.account) === identity))
            || undefined;
        const id = existing?.id ?? replaceId ?? newId(index);
        const entry = { id, account: credential.account ?? existing?.account, savedAt: credential.savedAt };
        index.accounts = existing ? index.accounts.map(a => (a.id === id ? entry : a)) : [...index.accounts, entry];
        index.active = id;
        await this.store.set(accountKeys.credential(provider, id), credential);
        await this.writeIndex(provider, index);
        if (credential.clientId)
            await this.store.set(accountKeys.registration(provider), registrationOnly(credential));
        return id;
    }
    /** Replace the stored credential of an account (renewed tokens), keeping it where it is in the list. */
    async update(id, credential) {
        await this.store.set(accountKeys.credential(credential.provider, id), credential);
    }
    /** Forget the tokens of an account but keep it listed, so the user can sign in to it again. */
    async markSignedOut(provider, id) {
        await this.store.remove(accountKeys.credential(provider, id));
    }
    async setActive(provider, id) {
        const index = await this.index(provider);
        if (!index.accounts.some(a => a.id === id))
            throw new Error(`No saved ${provider} account "${id}".`);
        index.active = id;
        await this.writeIndex(provider, index);
    }
    /** Remove an account from this device. When it was active, the next saved account becomes active. */
    async remove(provider, id) {
        const index = await this.index(provider);
        index.accounts = index.accounts.filter(a => a.id !== id);
        if (index.active === id)
            index.active = index.accounts[0]?.id;
        await this.store.remove(accountKeys.credential(provider, id));
        await this.writeIndex(provider, index);
    }
    /** The app registration issued for this device (e.g. ChatGPT's OAuth client), kept across sign-outs. */
    async registration(provider) {
        return this.store.get(accountKeys.registration(provider));
    }
    async saveRegistration(credential) {
        await this.store.set(accountKeys.registration(credential.provider), registrationOnly(credential));
    }
    async index(provider) {
        const saved = await this.store.get(accountKeys.index(provider));
        if (saved)
            return { active: saved.active, accounts: [...saved.accounts] };
        return this.migrate(provider);
    }
    /** Move a sign-in saved by an earlier version (one per provider) into the index. */
    async migrate(provider) {
        const legacy = await this.store.get(accountKeys.credential(provider));
        const index = { accounts: [] };
        if (!legacy)
            return index;
        await this.store.remove(accountKeys.credential(provider));
        if (legacy.clientId)
            await this.store.set(accountKeys.registration(provider), registrationOnly(legacy));
        if (!hasSession(legacy))
            return index;
        const id = newId(index);
        index.accounts.push({ id, account: legacy.account, savedAt: legacy.savedAt });
        index.active = id;
        await this.store.set(accountKeys.credential(provider, id), legacy);
        await this.writeIndex(provider, index);
        return index;
    }
    async writeIndex(provider, index) {
        if (index.accounts.length === 0)
            await this.store.remove(accountKeys.index(provider));
        else
            await this.store.set(accountKeys.index(provider), index);
    }
}
export function hasSession(credential) {
    return credential.kind === 'sdk-session' || Boolean(credential.secret);
}
/** What survives sign-out: the issued app registration and who it belongs to, no tokens. */
export function registrationOnly(credential) {
    return { provider: credential.provider, kind: credential.kind, clientId: credential.clientId, account: credential.account, savedAt: credential.savedAt };
}
function identityOf(account) {
    const value = account?.id ?? account?.email;
    return value ? String(value).toLowerCase() : undefined;
}
function newId(index) {
    for (let n = index.accounts.length + 1;; n++) {
        const id = `account-${n}`;
        if (!index.accounts.some(a => a.id === id))
            return id;
    }
}
//# sourceMappingURL=AccountManager.js.map