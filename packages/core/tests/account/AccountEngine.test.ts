import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbstractInferenceEngine, type GenerateResponse } from '../../src/engine';
import { AccountEngine, type AccountPlatform } from '../../src/account/AccountEngine';
import { AccountSetupError, SignInRequiredError } from '../../src/account/errors';
import { KNOWN_ACCOUNTS, registerAccountProvider } from '../../src/account/registry';
import { accountKeys, MemoryAccountStore } from '../../src/account/store';
import { ApiRequestError } from '../../src/engines/HttpApiEngine';
import type { AccountCredential, AccountProvider } from '../../src/account/types';
import { SmartModeEngine } from '../../src/utils/SmartModeEngine';
import { fakeHost } from './helpers';

class EchoEngine extends AbstractInferenceEngine {
    constructor(readonly token?: string, private readonly fail?: () => Error | undefined) {
        super();
    }
    async initialize() {
        this.initialized = true;
    }
    async generate(text: string): Promise<GenerateResponse> {
        const error = this.fail?.();
        if (error) throw error;
        return { content: `${this.token}:${text}`, latency: 0, engine: 'http-api' };
    }
    async dispose() {}
    async clearCache() {}
}

/** A provider that issues token "t1", then "t2", … and can be told to reject a token once. */
function testProvider(overrides: Partial<AccountProvider> = {}) {
    let issued = 0;
    const rejected = new Set<string>();
    const provider: AccountProvider & { rejected: Set<string> } = {
        name: 'test-provider',
        displayName: 'Test',
        homepage: 'https://test',
        runsIn: 'anywhere',
        setup: { app: 'nothing', user: 'an account' },
        defaultModel: 'm',
        rejected,
        signIn: vi.fn(async (): Promise<AccountCredential> => ({ provider: 'test-provider', kind: 'oauth', secret: `t${++issued}`, refreshToken: 'r', expiresAt: Date.now() + 3_600_000, clientId: 'client-1', account: { name: 'Ada' }, savedAt: Date.now() })),
        refresh: vi.fn(async (credential: AccountCredential) => ({ ...credential, secret: `t${++issued}`, expiresAt: Date.now() + 3_600_000 })),
        signOut: vi.fn(async () => undefined),
        createEngine: vi.fn(async (credential: AccountCredential) => new EchoEngine(credential.secret, () => {
            if (rejected.has(credential.secret!)) return new ApiRequestError('expired', 401);
            return undefined;
        })),
        ...overrides,
    };
    registerAccountProvider(provider);
    return provider;
}

const platform = (store = new MemoryAccountStore(), kind: 'browser' | 'node' = 'node'): AccountPlatform => ({ host: fakeHost(() => ({}), kind), defaultStore: () => store });

afterEach(() => {
    const index = KNOWN_ACCOUNTS.findIndex(p => p.name === 'test-provider');
    if (index >= 0) KNOWN_ACCOUNTS.splice(index, 1);
});

describe('AccountEngine', () => {
    it('asks for a sign-in, then remembers it on this device', async () => {
        const provider = testProvider();
        const store = new MemoryAccountStore();
        const engine = new AccountEngine(platform(store));
        await expect(engine.initialize({ account: { provider: 'test-provider' } })).rejects.toBeInstanceOf(SignInRequiredError);
        expect(engine.isSignedIn()).toBe(false);

        expect(await engine.signIn()).toEqual({ name: 'Ada' });
        expect(engine.isSignedIn()).toBe(true);
        expect((await engine.generate('hi')).content).toBe('t1:hi');
        expect((await engine.generate('hi')).engine).toBe('account');

        // A new page or process restores the saved sign-in without opening a window.
        const restored = new AccountEngine(platform(store));
        await restored.initialize({ account: { provider: 'test-provider' } });
        expect((await restored.generate('again')).content).toBe('t1:again');
        expect(provider.signIn).toHaveBeenCalledTimes(1);
    });

    it('keeps nothing when remember is false', async () => {
        testProvider();
        const store = new MemoryAccountStore();
        const engine = new AccountEngine(platform(store));
        await engine.signIn({ account: { provider: 'test-provider', remember: false } });
        expect(await store.get(accountKeys.credential('test-provider'))).toBeUndefined();
    });

    it('renews an expiring token before a request, once for concurrent requests', async () => {
        const provider = testProvider();
        const store = new MemoryAccountStore();
        await store.set(accountKeys.credential('test-provider'), { provider: 'test-provider', kind: 'oauth', secret: 'old', refreshToken: 'r', expiresAt: Date.now() + 1000, savedAt: 0 });
        const engine = new AccountEngine(platform(store));
        await engine.initialize({ account: { provider: 'test-provider' } });
        expect(provider.refresh).toHaveBeenCalledTimes(1);
        const [a, b] = await Promise.all([engine.generate('a'), engine.generate('b')]);
        expect(a.content).toBe('t1:a');
        expect(b.content).toBe('t1:b');
        expect(provider.refresh).toHaveBeenCalledTimes(1);
        // The single sign-in an earlier version saved was moved into the account list, and renewed there.
        expect(await store.get(accountKeys.credential('test-provider'))).toBeUndefined();
        expect((await store.get<AccountCredential>(accountKeys.credential('test-provider', 'account-1')))?.secret).toBe('t1');
    });

    it('renews once and retries when the provider rejects the token', async () => {
        const provider = testProvider();
        const engine = new AccountEngine(platform());
        await engine.signIn({ account: { provider: 'test-provider' } });
        provider.rejected.add('t1');
        expect((await engine.generate('hi')).content).toBe('t2:hi');
        expect(provider.refresh).toHaveBeenCalledTimes(1);
    });

    it('asks for a new sign-in when renewal ends, keeping the app registration', async () => {
        testProvider({ refresh: async () => { throw new SignInRequiredError('Test'); } });
        const store = new MemoryAccountStore();
        await store.set(accountKeys.credential('test-provider'), { provider: 'test-provider', kind: 'oauth', secret: 'old', expiresAt: 0, clientId: 'client-1', savedAt: 0 });
        const engine = new AccountEngine(platform(store));
        await expect(engine.initialize({ account: { provider: 'test-provider' } })).rejects.toBeInstanceOf(SignInRequiredError);
        const kept = await store.get<AccountCredential>(accountKeys.registration('test-provider'));
        expect(kept).toMatchObject({ clientId: 'client-1' });
        expect(kept?.secret).toBeUndefined();
        expect(await store.get(accountKeys.credential('test-provider', 'account-1'))).toBeUndefined();
        expect(await engine.listAccounts()).toEqual([expect.objectContaining({ id: 'account-1', signedIn: false })]);
    });

    it('signs out with the provider and forgets the tokens', async () => {
        const provider = testProvider();
        const store = new MemoryAccountStore();
        const engine = new AccountEngine(platform(store));
        await engine.signIn({ account: { provider: 'test-provider' } });
        await engine.signOut();
        expect(provider.signOut).toHaveBeenCalledTimes(1);
        expect(engine.isSignedIn()).toBe(false);
        const kept = await store.get<AccountCredential>(accountKeys.credential('test-provider'));
        expect(kept?.secret).toBeUndefined();
        await expect(engine.generate('x')).rejects.toBeInstanceOf(SignInRequiredError);
    });

    it('sends local-only providers through the platform bridge in browsers', async () => {
        testProvider({ runsIn: 'local' });
        let signedIn = false;
        const bridged = new EchoEngine('bridge');
        const openRemote = vi.fn(async () => ({
            engine: bridged,
            status: () => ({ signedIn, account: signedIn ? { email: 'u@example.com' } : undefined }),
            signIn: async () => {
                signedIn = true;
                return { signedIn, account: { email: 'u@example.com' } };
            },
            signOut: async () => {
                signedIn = false;
            },
        }));
        const engine = new AccountEngine({ ...platform(new MemoryAccountStore(), 'browser'), openRemote });
        await expect(engine.initialize({ account: { provider: 'test-provider' } })).rejects.toBeInstanceOf(SignInRequiredError);
        expect(await engine.signIn()).toEqual({ email: 'u@example.com' });
        expect((await engine.generate('hi')).content).toBe('bridge:hi');
        await engine.signOut();
        expect(engine.isSignedIn()).toBe(false);
        expect(openRemote).toHaveBeenCalledTimes(1);

        const noBridge = new AccountEngine(platform(new MemoryAccountStore(), 'browser'));
        await expect(noBridge.initialize({ account: { provider: 'test-provider' } })).rejects.toBeInstanceOf(AccountSetupError);
    });

    it('refuses browser-only providers in Node', async () => {
        testProvider({ runsIn: 'browser' });
        await expect(new AccountEngine(platform()).signIn({ account: { provider: 'test-provider' } })).rejects.toThrow(/only in a web page/);
    });
});

describe('SmartModeEngine with forceEngine "account"', () => {
    const detector = { getProfile: async () => ({ memoryGB: 8, logicalCores: 4, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } }) } as any;

    function smart(options: Record<string, unknown> = {}) {
        const created: AccountEngine[] = [];
        const store = new MemoryAccountStore();
        const engine = new SmartModeEngine({
            platform: 'node',
            capabilitiesDetector: detector,
            engineFactory: type => {
                if (type !== 'account') throw new Error(`no ${type}`);
                const account = new AccountEngine(platform(store));
                created.push(account);
                return account;
            },
            logger: false,
            forceEngine: 'account',
            account: { provider: 'test-provider' },
            ...options,
        } as any);
        return { engine, created };
    }

    it('plans without signing in, signs in from a click, and runs on the account', async () => {
        testProvider();
        const { engine, created } = smart();
        await engine.initialize({ dryRun: true });
        expect(engine.getResolvedConfig()).toMatchObject({ engine: 'account', model: { id: 'account:test-provider:default' }, isCloudFallback: true });

        const fresh = smart();
        await expect(fresh.engine.generate('hi')).rejects.toBeInstanceOf(SignInRequiredError);
        expect(await fresh.engine.signIn()).toEqual({ name: 'Ada' });
        expect(fresh.engine.isSignedIn()).toBe(true);
        expect(fresh.engine.getAccount()).toEqual({ name: 'Ada' });
        expect((await fresh.engine.generate('hi')).content).toBe('t1:hi');
        expect(fresh.engine.getResolvedConfig()?.warnings.join(' ')).toMatch(/billed to the account/);
        // The engine signed in during the click is the one used afterwards.
        expect(fresh.created).toHaveLength(2);

        await fresh.engine.signOut();
        expect(fresh.engine.isSignedIn()).toBe(false);
        expect(created).toHaveLength(0);
    });

    it('checks its options and reports nothing before anyone signs in', async () => {
        testProvider();
        const { engine } = smart({ account: undefined });
        await expect(engine.initialize()).rejects.toThrow(/forceEngine 'account' requires account/);
        await expect(engine.signIn()).rejects.toThrow(/signIn\(\) needs account/);
        expect(engine.isSignedIn()).toBe(false);
        expect(engine.getAccount()).toBeUndefined();
        expect(await engine.listAccountModels()).toEqual([]);
        await engine.signOut();

        const named = smart({ account: { provider: 'test-provider', model: 'm-1' } });
        await named.engine.initialize({ dryRun: true });
        expect(named.engine.getResolvedConfig()?.model.id).toBe('account:test-provider:m-1');

        const none = new SmartModeEngine({ platform: 'node', capabilitiesDetector: detector, engineFactory: () => ({}) as never, logger: false, forceEngine: 'account', account: { provider: 'test-provider' } } as any);
        await expect(none.signIn()).rejects.toThrow(/no account engine/);
    });

    it('signs in again on the engine in use, and lists its models', async () => {
        testProvider();
        const { engine, created } = smart();
        await engine.signIn();
        expect(created).toHaveLength(1);
        expect(await engine.signIn()).toEqual({ name: 'Ada' });
        expect(created).toHaveLength(1);
        expect(await engine.listAccountModels()).toEqual(await created[0].listModels());
    });

    it('falls back when the user has not signed in', async () => {
        testProvider();
        const { engine } = smart({ fallback: ['http-api'], apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'm' } });
        await expect(engine.initialize()).rejects.toThrow(/Sign in with Test first.*http-api: no http-api/);
    });
});
