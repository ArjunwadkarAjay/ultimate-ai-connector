import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbstractInferenceEngine, type GenerateResponse } from '../../src/engine';
import { AccountEngine, type AccountPlatform } from '../../src/account/AccountEngine';
import { AccountManager } from '../../src/account/AccountManager';
import { AccountSetupError, SignInRequiredError } from '../../src/account/errors';
import { KNOWN_ACCOUNTS, registerAccountProvider } from '../../src/account/registry';
import { accountKeys, MemoryAccountStore } from '../../src/account/store';
import type { AccountCredential, AccountInfo, AccountProvider } from '../../src/account/types';
import { fakeHost } from './helpers';

class EchoEngine extends AbstractInferenceEngine {
    constructor(readonly token?: string) {
        super();
    }
    async initialize() {
        this.initialized = true;
    }
    async generate(text: string): Promise<GenerateResponse> {
        return { content: `${this.token}:${text}`, latency: 0, engine: 'http-api' };
    }
    async dispose() {}
    async clearCache() {}
}

/** Signs in as the next user in `users` each time; tokens name the user. */
function multiProvider(users: Array<AccountInfo | undefined>) {
    let n = 0;
    const provider: AccountProvider = {
        name: 'multi',
        displayName: 'Multi',
        homepage: 'https://multi',
        runsIn: 'anywhere',
        setup: { app: '', user: '' },
        defaultModel: 'm',
        signIn: vi.fn(async (): Promise<AccountCredential> => {
            const account = users[n++];
            return { provider: 'multi', kind: 'oauth', secret: `tok-${account?.email ?? n}`, clientId: 'client-1', account, savedAt: n };
        }),
        signOut: vi.fn(async () => undefined),
        createEngine: vi.fn(async (credential: AccountCredential) => new EchoEngine(credential.secret)),
    };
    registerAccountProvider(provider);
    return provider;
}

const platform = (store = new MemoryAccountStore()): AccountPlatform => ({ host: fakeHost(() => ({})), defaultStore: () => store });

afterEach(() => {
    const index = KNOWN_ACCOUNTS.findIndex(p => p.name === 'multi');
    if (index >= 0) KNOWN_ACCOUNTS.splice(index, 1);
});

describe('several accounts per provider', () => {
    it('adds a second account, switches between them, and restores the active one', async () => {
        multiProvider([{ email: 'ada@x' }, { email: 'bob@x' }]);
        const store = new MemoryAccountStore();
        const engine = new AccountEngine(platform(store));
        await engine.signIn({ account: { provider: 'multi' } });
        await engine.signIn({ account: { provider: 'multi', addAccount: true } });

        const accounts = await engine.listAccounts();
        expect(accounts.map(a => [a.id, a.account?.email, a.active])).toEqual([['account-2', 'bob@x', true], ['account-1', 'ada@x', false]]);
        expect(engine.getAccountId()).toBe('account-2');
        expect((await engine.generate('hi')).content).toBe('tok-bob@x:hi');

        expect(await engine.switchAccount('account-1')).toEqual({ email: 'ada@x' });
        expect((await engine.generate('hi')).content).toBe('tok-ada@x:hi');

        // A new page uses the account chosen last, or the one asked for.
        const restored = new AccountEngine(platform(store));
        await restored.initialize({ account: { provider: 'multi' } });
        expect((await restored.generate('x')).content).toBe('tok-ada@x:x');
        const pinned = new AccountEngine(platform(store));
        await pinned.initialize({ account: { provider: 'multi', accountId: 'account-2' } });
        expect((await pinned.generate('x')).content).toBe('tok-bob@x:x');
    });

    it('updates the same person instead of adding them twice', async () => {
        multiProvider([{ email: 'ada@x' }, { email: 'ADA@x', name: 'Ada' }]);
        const engine = new AccountEngine(platform());
        await engine.signIn({ account: { provider: 'multi' } });
        await engine.signIn({ account: { provider: 'multi', addAccount: true } });
        const accounts = await engine.listAccounts();
        expect(accounts).toHaveLength(1);
        expect(accounts[0].account).toEqual({ email: 'ADA@x', name: 'Ada' });
    });

    it('replaces the account in use when signing in again without an identity', async () => {
        const provider = multiProvider([undefined, undefined]);
        const engine = new AccountEngine(platform());
        await engine.signIn({ account: { provider: 'multi' } });
        await engine.signIn({ account: { provider: 'multi' } });
        expect(await engine.listAccounts()).toHaveLength(1);
        // Re-signing passes the old credential to the provider; the first sign-in got nothing.
        expect((provider.signIn as any).mock.calls[0][0].previous).toBeUndefined();
        expect((provider.signIn as any).mock.calls[1][0].previous).toMatchObject({ secret: 'tok-1' });
    });

    it('gives a new account only the app registration as its previous sign-in', async () => {
        const provider = multiProvider([{ email: 'a@x' }, { email: 'b@x' }]);
        const engine = new AccountEngine(platform());
        await engine.signIn({ account: { provider: 'multi' } });
        await engine.signIn({ account: { provider: 'multi', addAccount: true } });
        const previous = (provider.signIn as any).mock.calls[1][0].previous;
        expect(previous).toMatchObject({ clientId: 'client-1' });
        expect(previous.secret).toBeUndefined();
    });

    it('removes an account that is not in use, signing it out with the provider', async () => {
        const provider = multiProvider([{ email: 'a@x' }, { email: 'b@x' }]);
        const store = new MemoryAccountStore();
        const engine = new AccountEngine(platform(store));
        await engine.signIn({ account: { provider: 'multi' } });
        await engine.signIn({ account: { provider: 'multi', addAccount: true } });
        await engine.removeAccount('account-1');
        expect(provider.signOut).toHaveBeenCalledWith(expect.objectContaining({ secret: 'tok-a@x' }), expect.anything());
        expect((await engine.listAccounts()).map(a => a.id)).toEqual(['account-2']);
        expect(engine.isSignedIn()).toBe(true);
        expect(await store.get(accountKeys.credential('multi', 'account-1'))).toBeUndefined();
    });

    it('removing the account in use signs out and makes the next one active', async () => {
        multiProvider([{ email: 'a@x' }, { email: 'b@x' }]);
        const store = new MemoryAccountStore();
        const engine = new AccountEngine(platform(store));
        await engine.signIn({ account: { provider: 'multi' } });
        await engine.signIn({ account: { provider: 'multi', addAccount: true } });
        await engine.removeAccount('account-2');
        expect(engine.isSignedIn()).toBe(false);
        expect(await engine.listAccounts()).toEqual([expect.objectContaining({ id: 'account-1', active: true, signedIn: true })]);
        const next = new AccountEngine(platform(store));
        await next.initialize({ account: { provider: 'multi' } });
        expect((await next.generate('x')).content).toBe('tok-a@x:x');
    });

    it('signing out keeps the account listed so the user can sign in to it again', async () => {
        multiProvider([{ email: 'a@x' }, { email: 'a@x' }]);
        const engine = new AccountEngine(platform());
        await engine.signIn({ account: { provider: 'multi' } });
        await engine.signOut();
        expect(await engine.listAccounts()).toEqual([expect.objectContaining({ id: 'account-1', signedIn: false })]);
        await expect(engine.switchAccount('account-1')).rejects.toBeInstanceOf(SignInRequiredError);
        await engine.signIn({ account: { provider: 'multi' } });
        expect(await engine.listAccounts()).toEqual([expect.objectContaining({ id: 'account-1', signedIn: true })]);
    });

    it('rejects an unknown account id', async () => {
        multiProvider([{ email: 'a@x' }]);
        const engine = new AccountEngine(platform());
        await engine.signIn({ account: { provider: 'multi' } });
        await expect(engine.switchAccount('nope')).rejects.toThrow('No saved Multi account "nope"');
    });

    it('reports the one account of a provider that signs in on the user\'s computer', async () => {
        registerAccountProvider({ ...multiProviderBase(), runsIn: 'local' });
        let signedIn = false;
        const engine = new AccountEngine({
            host: fakeHost(() => ({}), 'browser'),
            defaultStore: () => new MemoryAccountStore(),
            openRemote: async () => ({
                engine: new EchoEngine('remote'),
                status: () => ({ signedIn, account: signedIn ? { email: 'r@x' } : undefined }),
                signIn: async () => { signedIn = true; return { signedIn, account: { email: 'r@x' } }; },
                signOut: async () => { signedIn = false; },
            }),
        });
        await engine.signIn({ account: { provider: 'multi' } });
        expect(await engine.listAccounts()).toEqual([expect.objectContaining({ id: 'remote', account: { email: 'r@x' } })]);
        expect(engine.getAccountId()).toBe('remote');
        await expect(engine.switchAccount('other')).rejects.toBeInstanceOf(AccountSetupError);
        await engine.removeAccount('remote');
        expect(await engine.listAccounts()).toEqual([]);
        expect(engine.getAccountId()).toBeUndefined();
    });
});

function multiProviderBase(): AccountProvider {
    return {
        name: 'multi', displayName: 'Multi', homepage: '', runsIn: 'anywhere', setup: { app: 'run the bridge', user: '' }, defaultModel: '',
        signIn: async () => { throw new Error('unused'); },
        createEngine: async () => new EchoEngine(),
    };
}

describe('AccountManager', () => {
    it('lists every registered provider, migrating a sign-in saved by an earlier version', async () => {
        multiProvider([]);
        const store = new MemoryAccountStore();
        await store.set(accountKeys.credential('multi'), { provider: 'multi', kind: 'api-key', secret: 's', clientId: 'c', account: { name: 'Old' }, savedAt: 5 });
        const manager = new AccountManager(store);
        const all = await manager.list();
        expect(all).toEqual([{ id: 'account-1', provider: 'multi', account: { name: 'Old' }, savedAt: 5, active: true, signedIn: true }]);
        expect(await store.get(accountKeys.credential('multi'))).toBeUndefined();
        expect(await manager.registration('multi')).toMatchObject({ clientId: 'c' });
    });

    it('migrates a registration-only leftover without listing an account', async () => {
        const store = new MemoryAccountStore();
        await store.set(accountKeys.credential('p'), { provider: 'p', kind: 'oauth', clientId: 'c', savedAt: 1 });
        const manager = new AccountManager(store);
        expect(await manager.list('p')).toEqual([]);
        expect(await manager.registration('p')).toMatchObject({ clientId: 'c' });
    });

    it('picks free ids, refuses unknown active ids, and drops the index when empty', async () => {
        const store = new MemoryAccountStore();
        const manager = new AccountManager(store);
        const a = await manager.save({ provider: 'p', kind: 'api-key', secret: '1', savedAt: 1 });
        const b = await manager.save({ provider: 'p', kind: 'api-key', secret: '2', savedAt: 2 }, 'work');
        await manager.remove('p', a);
        const c = await manager.save({ provider: 'p', kind: 'api-key', secret: '3', savedAt: 3, account: { id: 'x' } });
        expect([a, b, c]).toEqual(['account-1', 'work', 'account-2']);
        await expect(manager.setActive('p', 'missing')).rejects.toThrow('No saved p account');
        expect(await manager.credential('p', 'missing')).toBeUndefined();
        await manager.remove('p', b);
        await manager.remove('p', c);
        expect(await store.get(accountKeys.index('p'))).toBeUndefined();
        expect(await manager.activeId('p')).toBeUndefined();
    });
});
