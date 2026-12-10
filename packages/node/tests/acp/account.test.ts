import { mkdtemp, readFile, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import * as acp from '@agentclientprotocol/sdk';
import { createConnectorAgent, type AgentAccount, type AgentEngine } from '../../src/acp/ConnectorAcpAgent.js';
import { parseCli } from '../../src/acp/cli.js';
import { FileAccountStore, LoopbackSignInHost } from '../../src/engines/AccountNodeEngine.js';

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
});
