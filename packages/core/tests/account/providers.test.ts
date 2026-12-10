import { afterEach, describe, expect, it, vi } from 'vitest';
import { codeChallenge } from '../../src/account/pkce';
import { OpenRouterProvider } from '../../src/account/providers/openrouter';
import { CHATGPT_AUTH, ChatGptProvider } from '../../src/account/providers/chatgpt';
import { PuterChatEngine, PuterProvider } from '../../src/account/providers/puter';
import { MemoryAccountStore } from '../../src/account/store';
import { AccountSetupError, SignInCancelledError, SignInRequiredError } from '../../src/account/errors';
import { getAccountProvider, KNOWN_ACCOUNTS, registerAccountProvider, requireAccountProvider } from '../../src/account/registry';
import { verifyIdToken } from '../../src/account/jwt';
import { fakeHost, idTokenSigner, json, mockFetch, sse } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const context = (host: ReturnType<typeof fakeHost>, config: Record<string, unknown> = {}) => ({
    host,
    config: { provider: 'x', ...config },
    deviceStore: new MemoryAccountStore(),
});

describe('PKCE', () => {
    it('matches the RFC 7636 example', async () => {
        expect(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    });
});

describe('registry', () => {
    it('lists OpenRouter, Puter and ChatGPT with the same contract', () => {
        expect(KNOWN_ACCOUNTS.map(p => p.name)).toEqual(['openrouter', 'puter', 'chatgpt']);
        for (const provider of KNOWN_ACCOUNTS) {
            expect(provider.displayName).toBeTruthy();
            expect(provider.setup.app).toBeTruthy();
            expect(provider.setup.user).toBeTruthy();
            expect(typeof provider.signIn).toBe('function');
            expect(typeof provider.createEngine).toBe('function');
        }
        expect(getAccountProvider('chatgpt')?.runsIn).toBe('local');
        expect(getAccountProvider('puter')?.runsIn).toBe('browser');
        expect(getAccountProvider('openrouter')?.runsIn).toBe('anywhere');
    });

    it('names the known providers for an unknown one, and accepts new ones', () => {
        expect(() => requireAccountProvider('nope')).toThrow(/Known: openrouter, puter, chatgpt/);
        const custom = { ...getAccountProvider('openrouter')!, name: 'custom-test' } as any;
        registerAccountProvider(custom);
        expect(getAccountProvider('custom-test')).toBe(custom);
        KNOWN_ACCOUNTS.splice(KNOWN_ACCOUNTS.indexOf(custom), 1);
    });
});

describe('OpenRouter', () => {
    const provider = new OpenRouterProvider();

    it('signs in with PKCE and exchanges the code for a user key', async () => {
        const calls = mockFetch({ 'https://openrouter.ai/api/v1/auth/keys': () => json({ key: 'sk-or-user', user_id: 'user_1' }) });
        const host = fakeHost(url => ({ code: 'the-code', state: url.searchParams.get('state')! }));
        const credential = await provider.signIn(context(host, { appName: 'My app' }));

        const url = host.visited[0];
        expect(url.origin + url.pathname).toBe('https://openrouter.ai/auth');
        expect(url.searchParams.get('code_challenge_method')).toBe('S256');
        expect(url.searchParams.get('callback_url')).toBe('http://localhost:50000/callback');
        expect(url.searchParams.get('key_label')).toBe('My app');
        const body = JSON.parse(calls[0].body);
        expect(body.code).toBe('the-code');
        expect(await codeChallenge(body.code_verifier)).toBe(url.searchParams.get('code_challenge'));
        expect(credential).toMatchObject({ provider: 'openrouter', kind: 'api-key', secret: 'sk-or-user', account: { id: 'user_1' } });
    });

    it('rejects a callback for another request and reports a declined sign-in', async () => {
        await expect(provider.signIn(context(fakeHost(() => ({ code: 'c', state: 'other' }))))).rejects.toThrow(/state mismatch/);
        await expect(provider.signIn(context(fakeHost(() => ({ error: 'access_denied' }))))).rejects.toBeInstanceOf(SignInCancelledError);
        await expect(provider.signIn(context(fakeHost(() => ({ code: 'c' }))))).rejects.toThrow(/no state/);
    });

    it('runs requests on OpenRouter with the key and attribution headers', async () => {
        const calls = mockFetch({ 'https://openrouter.ai/api/v1/chat/completions': () => json({ choices: [{ message: { content: 'hi' } }] }) });
        const engine = await provider.createEngine({ provider: 'openrouter', kind: 'api-key', secret: 'sk-or-user', savedAt: 0 }, { provider: 'openrouter', appName: 'My app', appUrl: 'https://app.example' });
        expect((await engine.generate('hello', {})).content).toBe('hi');
        const headers = calls[0].init!.headers as Record<string, string>;
        expect(headers.Authorization).toBe('Bearer sk-or-user');
        expect(headers['HTTP-Referer']).toBe('https://app.example');
        expect(headers['X-Title']).toBe('My app');
        expect(JSON.parse(calls[0].body).model).toBe('openrouter/auto');
    });
});

describe('ChatGPT', () => {
    const provider = new ChatGptProvider();

    async function setup(options: { scope?: string; nonce?: (url: URL) => string; clientIdInCallback?: string | null } = {}) {
        const signer = await idTokenSigner();
        const calls = mockFetch({
            [CHATGPT_AUTH.jwks]: () => json(signer.jwks),
            [CHATGPT_AUTH.token]: async ({ body }) => {
                const form = new URLSearchParams(body);
                if (form.get('grant_type') === 'refresh_token') return json({ access_token: 'at-2', refresh_token: 'rt-2', expires_in: 3600 });
                const nonce = lastNonce;
                return json({
                    access_token: 'at-1',
                    refresh_token: 'rt-1',
                    expires_in: 3600,
                    scope: options.scope ?? CHATGPT_AUTH.scopes,
                    id_token: await signer.sign({ iss: CHATGPT_AUTH.issuer, sub: 'user-sub', aud: form.get('client_id'), exp: Math.floor(Date.now() / 1000) + 600, nonce, email: 'u@example.com' }),
                });
            },
        });
        let lastNonce = '';
        const host = fakeHost(url => {
            lastNonce = options.nonce ? options.nonce(url) : url.searchParams.get('nonce')!;
            const answer: Record<string, string> = { code: 'code-1', state: url.searchParams.get('state')! };
            const issued = options.clientIdInCallback === undefined ? 'oaiapp_123' : options.clientIdInCallback;
            if (issued) answer.client_id = issued;
            return answer;
        });
        return { calls, host };
    }

    it('registers dynamically on the first sign-in and validates the ID token and plan scope', async () => {
        const { calls, host } = await setup();
        const ctx = context(host, { appName: 'My app' });
        const credential = await provider.signIn(ctx);

        const url = host.visited[0];
        expect(url.origin + url.pathname).toBe(CHATGPT_AUTH.authorize);
        expect(url.searchParams.get('client_id')).toBe('dynamic_agent_client');
        expect(url.searchParams.get('agent_name_hint')).toBe('My app');
        expect(url.searchParams.get('ext_agent_host_id')).toMatch(/^urn:uuid:/);
        expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:1455/auth/callback');
        expect(url.searchParams.get('resource')).toBe('https://api.openai.com/v1');
        expect(url.searchParams.get('scope')).toBe(CHATGPT_AUTH.scopes);
        expect(host.options[0]).toMatchObject({ callbackPath: '/auth/callback', port: 1455, callbackHost: '127.0.0.1' });

        const exchange = new URLSearchParams(calls.find(c => c.url === CHATGPT_AUTH.token)!.body);
        expect(exchange.get('client_id')).toBe('oaiapp_123');
        expect(exchange.get('redirect_uri')).toBe('http://127.0.0.1:1455/auth/callback');
        expect(exchange.get('resource')).toBe('https://api.openai.com/v1');
        expect(credential).toMatchObject({ kind: 'oauth', secret: 'at-1', refreshToken: 'rt-1', clientId: 'oaiapp_123', account: { id: 'user-sub', email: 'u@example.com' } });

        // The device id stays the same for the next sign-in, which reuses the issued client.
        const again = fakeHost(u => ({ code: 'code-2', state: u.searchParams.get('state')! }));
        await provider.signIn({ ...ctx, host: again, previous: credential }).catch(() => undefined);
        expect(again.visited[0].searchParams.get('client_id')).toBe('oaiapp_123');
        expect(again.visited[0].searchParams.get('agent_name_hint')).toBeNull();
        expect(again.visited[0].searchParams.get('ext_agent_host_id')).toBe(url.searchParams.get('ext_agent_host_id'));
        expect(again.visited[0].searchParams.get('login_hint')).toBe('u@example.com');
    });

    it('refuses sign-ins without the plan scope, a wrong nonce or no issued client', async () => {
        await expect(provider.signIn(context((await setup({ scope: 'openid profile email' })).host))).rejects.toBeInstanceOf(AccountSetupError);
        await expect(provider.signIn(context((await setup({ nonce: () => 'other' })).host))).rejects.toThrow(/nonce/);
        await expect(provider.signIn(context((await setup({ clientIdInCallback: null })).host))).rejects.toThrow(/did not finish registering/);
    });

    it('refreshes with the issued client and asks for a new sign-in on terminal errors', async () => {
        await setup();
        const credential = { provider: 'chatgpt', kind: 'oauth' as const, secret: 'at-1', refreshToken: 'rt-1', clientId: 'oaiapp_123', savedAt: 0 };
        expect(await provider.refresh(credential)).toMatchObject({ secret: 'at-2', refreshToken: 'rt-2', clientId: 'oaiapp_123' });

        mockFetch({ [CHATGPT_AUTH.token]: () => json({ error: 'refresh_token_reused' }, 400) });
        await expect(provider.refresh(credential)).rejects.toBeInstanceOf(SignInRequiredError);
    });

    it('streams the Responses API with only the fields plan usage accepts', async () => {
        const calls = mockFetch({
            'https://api.openai.com/v1/models': () => json({ models: [{ slug: 'hidden', visibility: 'hide' }, { slug: 'gpt-x', display_name: 'GPT X', visibility: 'list' }] }),
            'https://api.openai.com/v1/responses': () => sse([{ type: 'response.output_text.delta', delta: 'Hel' }, { type: 'response.output_text.delta', delta: 'lo' }, { type: 'response.completed' }]),
        });
        const engine = await provider.createEngine({ provider: 'chatgpt', kind: 'oauth', secret: 'at-1', savedAt: 0 }, { provider: 'chatgpt' });
        const reply = await engine.generate('hi', { systemPrompt: 'Be brief', temperature: 0.2, maxTokens: 10 });
        expect(reply.content).toBe('Hello');
        const body = JSON.parse(calls.find(c => c.url.endsWith('/responses'))!.body);
        expect(body).toEqual({ model: 'gpt-x', instructions: 'Be brief', input: [{ role: 'user', content: 'hi' }], store: false, stream: true });
    });

    it('surfaces errors sent inside the stream', async () => {
        mockFetch({ 'https://api.openai.com/v1/responses': () => sse([{ type: 'response.failed', response: { error: { message: 'usage limit' } } }]) });
        const engine = await provider.createEngine({ provider: 'chatgpt', kind: 'oauth', secret: 'at', savedAt: 0 }, { provider: 'chatgpt', model: 'gpt-x' });
        await expect(engine.generate('hi', {})).rejects.toThrow(/usage limit/);
    });
});

describe('ID tokens', () => {
    it('rejects a token from another issuer, for another client or expired', async () => {
        const signer = await idTokenSigner();
        mockFetch({ 'https://keys.test/jwks': () => json(signer.jwks) });
        const base = { iss: 'https://issuer.test', sub: 's', aud: 'client', exp: Math.floor(Date.now() / 1000) + 60 };
        const expected = { jwksUrl: 'https://keys.test/jwks', issuer: 'https://issuer.test', audience: 'client' };
        await expect(verifyIdToken(await signer.sign(base), expected)).resolves.toMatchObject({ sub: 's' });
        await expect(verifyIdToken(await signer.sign({ ...base, iss: 'https://evil.test' }), expected)).rejects.toThrow(/issued by/);
        await expect(verifyIdToken(await signer.sign({ ...base, aud: 'other' }), expected)).rejects.toThrow(/different client/);
        await expect(verifyIdToken(await signer.sign({ ...base, exp: 1 }), expected)).rejects.toThrow(/expired/);
        const forged = (await signer.sign(base)).replace(/\.[^.]+$/, '.AAAA');
        await expect(verifyIdToken(forged, expected)).rejects.toThrow(/signature/);
    });
});

describe('Puter', () => {
    function fakePuter(signedIn = true) {
        return {
            auth: {
                signIn: vi.fn(async () => ({})),
                signOut: vi.fn(),
                isSignedIn: vi.fn(() => signedIn),
                getUser: vi.fn(async () => ({ uuid: 'p-1', username: 'ada' })),
            },
            ai: {
                chat: vi.fn(async () => (async function* () {
                    yield { type: 'text', text: 'Hi ' };
                    yield { type: 'text', text: 'there' };
                })()),
            },
        };
    }

    it('signs in with Puter.js loaded by the host and chats through it', async () => {
        const puter = fakePuter();
        const host = { ...fakeHost(() => ({}), 'browser'), loadScript: vi.fn(async () => vi.stubGlobal('puter', puter)) };
        const provider = new PuterProvider();
        const credential = await provider.signIn({ host, config: { provider: 'puter' }, deviceStore: new MemoryAccountStore() });
        expect(host.loadScript).toHaveBeenCalledWith('https://js.puter.com/v2/');
        expect(credential).toMatchObject({ kind: 'sdk-session', account: { id: 'p-1', name: 'ada' } });

        const engine = await provider.createEngine(credential, { provider: 'puter', model: 'some-model' }, host);
        expect((await engine.generate('hello', { systemPrompt: 'sys' })).content).toBe('Hi there');
        expect(puter.ai.chat).toHaveBeenCalledWith([{ role: 'system', content: 'sys' }, { role: 'user', content: 'hello' }], expect.objectContaining({ stream: true, model: 'some-model' }));
    });

    it('needs a web page, a click, and a live Puter session', async () => {
        const provider = new PuterProvider();
        await expect(provider.signIn({ host: fakeHost(() => ({})), config: { provider: 'puter' }, deviceStore: new MemoryAccountStore() })).rejects.toBeInstanceOf(AccountSetupError);

        const blocked = fakePuter();
        blocked.auth.signIn.mockRejectedValueOnce({ error: 'popup_blocked' });
        const host = { ...fakeHost(() => ({}), 'browser'), loadScript: async () => vi.stubGlobal('puter', blocked) };
        await expect(provider.signIn({ host, config: { provider: 'puter' }, deviceStore: new MemoryAccountStore() })).rejects.toThrow(/from a click/);

        const ended = { ...host, loadScript: async () => vi.stubGlobal('puter', fakePuter(false)) };
        await expect(provider.createEngine({ provider: 'puter', kind: 'sdk-session', savedAt: 0 }, { provider: 'puter' }, ended)).rejects.toBeInstanceOf(SignInRequiredError);
    });

    it('reports error chunks from the stream', async () => {
        const puter = fakePuter();
        puter.ai.chat.mockResolvedValueOnce((async function* () {
            yield { type: 'error', message: 'insufficient funds' };
        })());
        const engine = new PuterChatEngine(puter);
        await expect(engine.generate('x', {})).rejects.toThrow(/insufficient funds/);
    });
});
