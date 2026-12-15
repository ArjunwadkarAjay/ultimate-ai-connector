import { mkdtemp, readFile, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import * as acp from '@agentclientprotocol/sdk';
import { createConnectorAgent, type AgentAccount, type AgentEngine } from '../../src/acp/ConnectorAcpAgent.js';
import { accountHooks, parseCli, runAccountAction, type AccountCliEngine } from '../../src/acp/cli.js';
import { AccountNodeEngine, defaultAccountsFile, FileAccountStore, LoopbackSignInHost, openSystemBrowser } from '../../src/engines/AccountNodeEngine.js';
import { SignInRequiredError } from '@ultimate-ai-connector/core';

const engine: AgentEngine = {
    async *generateStream() {
        yield 'answer';
    },
};

function account(): AgentAccount & { signedIn: boolean } {
    const state = {
        signedIn: false,
        method: { id: 'chatgpt', name: 'Sign in with ChatGPT' },
        status: () => ({ signedIn: state.signedIn, account: state.signedIn ? { email: 'u@example.com' } : undefined }),
        signIn: vi.fn(async () => {
            state.signedIn = true;
            return state.status();
        }),
        signOut: vi.fn(async () => {
            state.signedIn = false;
        }),
    };
    return state;
}

describe('ultimate-ai-connector-acp --account', () => {
    it('offers the sign-in, requires it before sessions, and signs out', async () => {
        const hooks = account();
        const agentApp = await createConnectorAgent(engine, { account: hooks });
        const client = acp.client({ name: 'test' });
        await client.connectWith(agentApp, async ctx => {
            const init = await ctx.request(acp.methods.agent.initialize, { protocolVersion: 1, clientCapabilities: {} });
            expect(init.authMethods).toEqual([{ id: 'chatgpt', name: 'Sign in with ChatGPT' }]);
            expect(init._meta).toEqual({ 'ultimate-ai-connector/account': { signedIn: false } });

            await expect(ctx.buildSession('/work').start()).rejects.toMatchObject({ code: -32000 });
            await expect(ctx.request(acp.methods.agent.authenticate, { methodId: 'other' })).rejects.toThrow(/Unknown sign-in method/);

            const reply = await ctx.request(acp.methods.agent.authenticate, { methodId: 'chatgpt' });
            expect(reply._meta).toEqual({ 'ultimate-ai-connector/account': { signedIn: true, account: { email: 'u@example.com' } } });
            const session = await ctx.buildSession('/work').start();
            const done = session.prompt('hi');
            expect(await session.readText()).toBe('answer');
            await done;

            await ctx.request(acp.methods.agent.logout, {});
            expect(hooks.signOut).toHaveBeenCalledTimes(1);
            await expect(ctx.buildSession('/work').start()).rejects.toMatchObject({ code: -32000 });
        });
    });

    it('parses --account, --login and --logout', () => {
        expect(parseCli(['--account', 'chatgpt'], {})).toMatchObject({ title: 'Your ChatGPT account', engine: { forceEngine: 'account', account: { provider: 'chatgpt' } } });
        expect(parseCli(['--account', 'chatgpt', '--model', 'gpt-x', '--login'], {})).toMatchObject({ accountAction: 'login', engine: { account: { model: 'gpt-x' } } });
        expect(parseCli(['--account', 'openrouter', '--logout'], {}).accountAction).toBe('logout');
        expect(() => parseCli(['--account', 'puter'], {})).toThrow(/only in a web page/);
        expect(() => parseCli(['--account', 'nope'], {})).toThrow(/--account: use openrouter, chatgpt/);
        expect(() => parseCli(['--login'], {})).toThrow(/need --account/);
    });
});

function cliEngine(initialize: () => Promise<void> = async () => undefined) {
    const state = { signedIn: false };
    const engine = {
        initialize: vi.fn(initialize),
        isSignedIn: () => state.signedIn,
        getAccount: () => (state.signedIn ? { email: 'u@example.com' } : undefined),
        signIn: vi.fn(async () => {
            state.signedIn = true;
            return { email: 'u@example.com' };
        }),
        signOut: vi.fn(async () => {
            state.signedIn = false;
        }),
        dispose: vi.fn(async () => undefined),
    };
    return engine as unknown as AccountCliEngine & typeof engine;
}

describe('ultimate-ai-connector-acp account helpers', () => {
    it('restores a saved sign-in, then signs in and out for the client', async () => {
        const log = vi.fn();
        const engine = cliEngine(async () => {
            throw new SignInRequiredError('chatgpt');
        });
        const hooks = await accountHooks(engine, 'chatgpt', log);
        expect(log).not.toHaveBeenCalled();
        expect(hooks.method).toMatchObject({ id: 'chatgpt', name: 'Sign in with ChatGPT' });
        expect(hooks.status()).toEqual({ signedIn: false, account: undefined });
        expect(await hooks.signIn()).toEqual({ signedIn: true, account: { email: 'u@example.com' } });
        await hooks.signOut();
        expect(engine.signOut).toHaveBeenCalled();
    });

    it('logs a saved sign-in it cannot use', async () => {
        const log = vi.fn();
        await accountHooks(cliEngine(async () => {
            throw new Error('file is corrupt');
        }), 'chatgpt', log);
        expect(log).toHaveBeenCalledWith(expect.stringMatching(/saved sign-in not usable: file is corrupt/));
    });

    it('--login signs in and --logout signs out, even when not signed in', async () => {
        const say = vi.fn();
        const engine = cliEngine();
        await runAccountAction(engine, 'login', 'chatgpt', say);
        expect(say).toHaveBeenLastCalledWith('Signed in to ChatGPT as u@example.com.');
        expect(engine.dispose).toHaveBeenCalled();

        const named = cliEngine();
        named.signIn.mockResolvedValueOnce({ name: 'Ada' } as never);
        await runAccountAction(named, 'login', 'openrouter', say);
        expect(say).toHaveBeenLastCalledWith('Signed in to OpenRouter as Ada.');
        named.signIn.mockResolvedValueOnce(undefined as never);
        await runAccountAction(named, 'login', 'openrouter', say);
        expect(say).toHaveBeenLastCalledWith('Signed in to OpenRouter.');

        const out = cliEngine(async () => {
            throw new SignInRequiredError('chatgpt');
        });
        await runAccountAction(out, 'logout', 'chatgpt', say);
        expect(out.signOut).toHaveBeenCalled();
        expect(say).toHaveBeenLastCalledWith('Signed out of ChatGPT.');
    });
});

describe('AccountNodeEngine', () => {
    it('finds the accounts file from the environment', () => {
        expect(defaultAccountsFile({ ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE: '/x/a.json' })).toBe('/x/a.json');
        expect(defaultAccountsFile({ XDG_CONFIG_HOME: '/cfg' })).toBe(path.join('/cfg', 'ultimate-ai-connector', 'accounts.json'));
        expect(defaultAccountsFile({})).toBe(path.join(os.homedir(), '.config', 'ultimate-ai-connector', 'accounts.json'));
    });

    it('signs in with the injected host and store, and remembers it', async () => {
        const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'uac-accounts-')), 'accounts.json');
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({ key: 'sk-or-user', user_id: 'u1' }), { headers: { 'content-type': 'application/json' } }));
        vi.stubGlobal('fetch', fetchMock);
        try {
            const host = { platform: 'node' as const, authorize: vi.fn(async (build: (uri: string) => string | Promise<string>) => {
                const url = new URL(await build('http://localhost:5555/callback'));
                return new URLSearchParams({ code: 'c', state: url.searchParams.get('state')! });
            }) };
            const engine = new AccountNodeEngine(host, new FileAccountStore(file));
            const info = await engine.signIn({ account: { provider: 'openrouter' } });
            expect(info).toEqual({ id: 'u1' });
            const saved = JSON.parse(await readFile(file, 'utf8'));
            expect(saved['credential:openrouter:account-1']).toMatchObject({ secret: 'sk-or-user' });
            expect(saved['accounts:openrouter']).toMatchObject({ active: 'account-1', accounts: [{ id: 'account-1', account: { id: 'u1' } }] });
            await engine.dispose();

            // Default store: the accounts file from the environment.
            process.env.ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE = file;
            const restored = new AccountNodeEngine();
            await restored.initialize({ account: { provider: 'openrouter' } });
            expect(restored.isSignedIn()).toBe(true);
            await restored.dispose();
        } finally {
            delete process.env.ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE;
            vi.unstubAllGlobals();
        }
    });

    it('opens the system browser without throwing when no opener exists', () => {
        const path = process.env.PATH;
        process.env.PATH = '/nonexistent';
        try {
            expect(() => openSystemBrowser('https://example.test/')).not.toThrow();
        } finally {
            process.env.PATH = path;
        }
    });
});

describe('LoopbackSignInHost', () => {
    it('serves the callback on 127.0.0.1 at the provider\'s path and returns its query', async () => {
        let opened = '';
        const host = new LoopbackSignInHost(url => {
            opened = url;
        }, () => undefined);
        const result = host.authorize(redirectUri => {
            // The "provider" redirects the browser back to the callback.
            setTimeout(() => void fetch(`${redirectUri}?code=abc&state=xyz`), 10);
            return `https://provider.test/authorize?redirect_uri=${encodeURIComponent(redirectUri)}`;
        }, { callbackPath: '/auth/callback', port: 0 });
        const params = await result;
        expect(params.get('code')).toBe('abc');
        expect(params.get('state')).toBe('xyz');
        expect(decodeURIComponent(opened)).toMatch(/redirect_uri=http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
    });

    it('answers 404 off the callback path and hands the URL to onUrl', async () => {
        let shown = '';
        let status = 0;
        const result = new LoopbackSignInHost(() => {
            throw new Error('should not open');
        }, () => undefined).authorize(redirectUri => {
            setTimeout(async () => {
                status = (await fetch(new URL('/other', redirectUri))).status;
                await fetch(`${redirectUri}?code=1`);
            }, 10);
            return 'https://provider.test/';
        }, { onUrl: url => (shown = url) });
        expect((await result).get('code')).toBe('1');
        expect(status).toBe(404);
        expect(shown).toBe('https://provider.test/');
    });

    it('closes its server when building the URL fails', async () => {
        await expect(new LoopbackSignInHost(() => undefined, () => undefined).authorize(() => {
            throw new Error('no url');
        })).rejects.toThrow('no url');
    });

    it('uses another port when the preferred one is taken, and times out', async () => {
        const first = new LoopbackSignInHost(() => undefined, () => undefined);
        let firstUri = '';
        const pending = first.authorize(uri => {
            firstUri = uri;
            return 'https://provider.test/';
        }, { port: 0, timeoutMs: 400 });
        await vi.waitFor(() => expect(firstUri).not.toBe(''));
        const busyPort = Number(new URL(firstUri).port);
        const second = new LoopbackSignInHost(() => undefined, () => undefined);
        let secondUri = '';
        await expect(second.authorize(uri => {
            secondUri = uri;
            return 'https://provider.test/';
        }, { port: busyPort, timeoutMs: 50, callbackHost: 'localhost' })).rejects.toThrow(/timed out/);
        expect(new URL(secondUri).port).not.toBe(String(busyPort));
        expect(new URL(secondUri).hostname).toBe('localhost');
        await expect(pending).rejects.toThrow(/timed out/);
    });
});

describe('FileAccountStore', () => {
    it('keeps values in a file only this user can read', async () => {
        const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'uac-accounts-')), 'nested', 'accounts.json');
        const store = new FileAccountStore(file);
        expect(await store.get('credential:x')).toBeUndefined();
        await Promise.all([store.set('a', { secret: 1 }), store.set('b', 2)]);
        expect(await store.get('a')).toEqual({ secret: 1 });
        expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ a: { secret: 1 }, b: 2 });
        if (process.platform !== 'win32') expect((await stat(file)).mode & 0o777).toBe(0o600);
        await store.remove('a');
        expect(await new FileAccountStore(file).get('a')).toBeUndefined();
        expect(await store.get('b')).toBe(2);
    });

    it('reports an unreadable file and treats a non-object as empty', async () => {
        const dir = await mkdtemp(path.join(os.tmpdir(), 'uac-accounts-'));
        const { writeFile } = await import('fs/promises');
        await writeFile(path.join(dir, 'bad.json'), '{not json');
        await expect(new FileAccountStore(path.join(dir, 'bad.json')).get('a')).rejects.toThrow(/Could not read/);
        await writeFile(path.join(dir, 'null.json'), 'null');
        expect(await new FileAccountStore(path.join(dir, 'null.json')).get('a')).toBeUndefined();
    });
});
