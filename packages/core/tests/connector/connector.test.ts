import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    AbstractCapabilitiesDetector,
    AbstractInferenceEngine,
    AccountEngine,
    DeviceProfile,
    DownloadDeclinedError,
    DownloadNotAllowedError,
    Engine,
    GenerateResponse,
    KNOWN_ACCOUNTS,
    MemoryAccountStore,
    registerAccountProvider,
    describeSource,
    sourceFromOptions,
    sourceToOptions,
    isCachedInBrowser,
    type AccountCredential,
    type AIState,
    type DownloadRequest,
} from '../../src/index.js';
import { SmartEngineOptions, SmartModeEngine } from '../../src/utils/SmartModeEngine.js';
import { fakeHost } from '../account/helpers.js';
import { detector, fakeTransformers } from '../tasks/fakeTransformers.js';

const cpu8: DeviceProfile = { memoryGB: 8, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } };

class FakeEngine extends AbstractInferenceEngine {
    constructor(readonly type: Engine, private readonly fail?: string) {
        super();
    }
    initialize = vi.fn(async (options?: { onProgress?: (p: { progress: number; text: string }) => void }) => {
        if (this.fail) throw new Error(this.fail);
        options?.onProgress?.({ progress: 0.5, text: 'half' });
        this.initialized = true;
    });
    generate = vi.fn(async (text: string): Promise<GenerateResponse> => ({ content: `${this.type}:${text}`, latency: 0, engine: this.type }));
    async * generateStream(text: string) {
        yield `${this.type}:`;
        yield text;
    }
    dispose = vi.fn(async () => undefined);
    clearCache = vi.fn(async () => undefined);
}

let accountStore = new MemoryAccountStore();

function harness(options: Partial<Omit<SmartEngineOptions, 'capabilitiesDetector' | 'engineFactory'>> & { failFor?: Partial<Record<Engine, string>>; tasks?: boolean } = {}) {
    const { failFor = {}, ...rest } = options;
    const engines: AbstractInferenceEngine[] = [];
    const engineFactory = vi.fn((type: Engine) => {
        const engine = type === 'account'
            ? new AccountEngine({ host: fakeHost(() => ({})), defaultStore: () => accountStore })
            : new FakeEngine(type, failFor[type]);
        engines.push(engine);
        return engine;
    });
    const fake = fakeTransformers();
    const ai = new SmartModeEngine({
        logger: false,
        platform: 'node',
        capabilitiesDetector: { getProfile: vi.fn().mockResolvedValue(cpu8) } as unknown as AbstractCapabilitiesDetector,
        engineFactory,
        transformers: async () => fake.module,
        isModelCached: async () => false,
        ...rest,
    });
    return { ai, engines, engineFactory, fake };
}

function record(ai: SmartModeEngine) {
    const states: AIState[] = [];
    ai.subscribe(state => states.push(state));
    return states;
}

function testProvider(users: Array<{ email: string }>) {
    let n = 0;
    registerAccountProvider({
        name: 'acme',
        displayName: 'Acme',
        homepage: '',
        runsIn: 'anywhere',
        setup: { app: '', user: '' },
        defaultModel: 'm',
        signIn: async (): Promise<AccountCredential> => {
            const account = users[n++];
            return { provider: 'acme', kind: 'api-key', secret: account.email, account, savedAt: n };
        },
        createEngine: async (credential: AccountCredential) => {
            const engine = new FakeEngine(`account-${credential.secret}` as Engine);
            return engine;
        },
    });
}

afterEach(() => {
    accountStore = new MemoryAccountStore();
    const index = KNOWN_ACCOUNTS.findIndex(p => p.name === 'acme');
    if (index >= 0) KNOWN_ACCOUNTS.splice(index, 1);
    vi.unstubAllGlobals();
});

describe('sources', () => {
    it('maps every source to engine options, keeping the constructor settings that still apply', () => {
        const base = { apiConfig: { provider: 'openai' as const, apiKey: 'k', headers: { a: 'b' } }, account: { provider: 'openrouter', appName: 'App', model: 'x' }, agent: { name: 'codex', pairingCode: 'p', command: 'run' }, model: 'm1' };
        expect(sourceToOptions({ kind: 'device' }, base)).toEqual({ forceEngine: undefined, model: 'm1', family: undefined, fallback: [] });
        expect(sourceToOptions({ kind: 'device', model: 'm2', family: 'qwen' })).toMatchObject({ model: 'm2', family: 'qwen' });
        expect(sourceToOptions({ kind: 'browser' })).toEqual({ forceEngine: 'native', fallback: [] });
        expect(sourceToOptions({ kind: 'key', provider: 'openai', model: 'gpt' }, base).apiConfig).toEqual({ provider: 'openai', apiKey: 'k', headers: { a: 'b' }, modelName: 'gpt' });
        expect(sourceToOptions({ kind: 'key', provider: 'anthropic', apiKey: 'z', baseUrl: 'u', headers: {} }, base).apiConfig).toEqual({ provider: 'anthropic', apiKey: 'z', baseUrl: 'u', headers: {} });
        expect(sourceToOptions({ kind: 'account', provider: 'openrouter', accountId: 'a1' }, base).account).toEqual({ provider: 'openrouter', appName: 'App', model: 'x', accountId: 'a1' });
        expect(sourceToOptions({ kind: 'account', provider: 'puter' }, base).account).toMatchObject({ provider: 'puter', model: undefined });
        expect(sourceToOptions({ kind: 'agent', name: 'claude' }, base).agent).toEqual({ name: 'claude', pairingCode: 'p' });
        expect(sourceToOptions({ kind: 'agent', command: 'x', args: ['--acp'], bridgeUrl: 'ws://b' }).agent).toEqual({ command: 'x', args: ['--acp'], bridgeUrl: 'ws://b' });
    });

    it('reads the source back from forceEngine options and describes it', () => {
        expect(sourceFromOptions({})).toEqual({ kind: 'device' });
        expect(sourceFromOptions({ model: 'm', family: 'f' } as never)).toEqual({ kind: 'device', model: 'm', family: 'f' });
        expect(sourceFromOptions({ forceEngine: 'native' })).toEqual({ kind: 'browser' });
        expect(sourceFromOptions({ forceEngine: 'http-api', apiConfig: { provider: 'gemini', modelName: 'g' } })).toEqual({ kind: 'key', provider: 'gemini', model: 'g', baseUrl: undefined });
        expect(sourceFromOptions({ forceEngine: 'http-api' })).toEqual({ kind: 'key', provider: 'openai' });
        expect(sourceFromOptions({ forceEngine: 'account' })).toMatchObject({ kind: 'account', provider: '' });
        expect(sourceFromOptions({ forceEngine: 'acp', agent: { name: 'pi' } })).toMatchObject({ kind: 'agent', name: 'pi' });
        expect([
            describeSource({ kind: 'device' }), describeSource({ kind: 'device', model: 'q' }), describeSource({ kind: 'browser' }),
            describeSource({ kind: 'key', provider: 'openai' }), describeSource({ kind: 'key', provider: 'openai', model: 'g' }),
            describeSource({ kind: 'account', provider: 'puter' }), describeSource({ kind: 'agent', name: 'codex' }), describeSource({ kind: 'agent' }),
        ]).toEqual(['On this device', 'On this device (q)', 'Built-in browser AI', 'openai key', 'openai key (g)', 'puter account', 'codex agent', 'local agent']);
    });
});

describe('use() and state', () => {
    it('reports loading → ready with progress, then switches to a key without a new engine object', async () => {
        const { ai, engines } = harness();
        const states = record(ai);
        expect(ai.getState()).toMatchObject({ status: 'idle', source: { kind: 'device' }, generating: false });
        await ai.initialize();
        expect(states.map(s => s.status)).toEqual(['loading', 'loading', 'ready']);
        expect(states[1].progress).toEqual({ progress: 0.5, text: 'half' });
        expect(ai.getState().config?.engine).toBe('node-native');
        expect(ai.describeSource()).toBe('On this device');

        const state = await ai.use({ kind: 'key', provider: 'openai', apiKey: 'sk', model: 'gpt' });
        expect(state).toMatchObject({ status: 'ready', source: { kind: 'key', provider: 'openai' } });
        expect(engines[0].dispose).toHaveBeenCalled();
        expect((await ai.generate('hi')).content).toBe('http-api:hi');
        expect(ai.getResolvedConfig()?.engine).toBe('http-api');

        await ai.use({ kind: 'device' }, { load: false });
        expect(ai.getState().status).toBe('idle');
        expect((await ai.generate('x')).content).toBe('node-native:x');
    });

    it('a message sent while use() is still releasing the old model waits for the switch', async () => {
        const { ai, engines } = harness();
        await ai.initialize();
        let release!: () => void;
        (engines[0] as FakeEngine).dispose.mockImplementationOnce(() => new Promise<undefined>(resolve => { release = () => resolve(undefined); }));
        const switching = ai.use({ kind: 'key', provider: 'openai', apiKey: 'sk', model: 'gpt' }, { load: false });
        const reply = ai.generate('hi');
        const chunks: string[] = [];
        const streamed = (async () => { for await (const chunk of ai.generateStream('yo')) chunks.push(chunk); })();
        await new Promise(resolve => setTimeout(resolve, 10));
        release();
        await switching;
        expect((await reply).content).toBe('http-api:hi');
        await streamed;
        expect(chunks.join('')).toBe('http-api:yo');
    });

    it('marks generating while requests run, for both generate and generateStream', async () => {
        const { ai } = harness();
        const states = record(ai);
        await ai.generate('a');
        let text = '';
        for await (const chunk of ai.generateStream('b')) text += chunk;
        expect(text).toBe('node-native:b');
        expect(states.filter(s => s.generating !== states[states.indexOf(s) - 1]?.generating).map(s => s.generating)).toEqual([false, true, false, true, false]);
    });

    it('rejects with the error and reports it in the state', async () => {
        const { ai } = harness({ failFor: { 'http-api': 'bad key' } });
        await expect(ai.use({ kind: 'key', provider: 'openai', apiKey: 'x' })).rejects.toThrow('bad key');
        expect(ai.getState()).toMatchObject({ status: 'error', error: expect.objectContaining({ message: 'bad key' }) });
    });

    it('uses an explicit fallback for a chosen source', async () => {
        const { ai } = harness({ failFor: { acp: 'no bridge' } });
        const state = await ai.use({ kind: 'agent', name: 'opencode' }, { fallback: ['device'] });
        expect(state.status).toBe('ready');
        expect(ai.getResolvedConfig()?.warnings[0]).toMatch(/Fell back to device/);
    });

    it('keeps working when a listener throws, and stops calling it after unsubscribe', async () => {
        const { ai } = harness();
        const warn = vi.fn();
        (ai as any).logger = { info: vi.fn(), warn };
        const bad = vi.fn(() => { throw new Error('ui'); });
        const off = ai.subscribe(bad);
        await ai.initialize();
        expect(warn).toHaveBeenCalled();
        off();
        const calls = bad.mock.calls.length;
        await ai.dispose();
        expect(bad).toHaveBeenCalledTimes(calls);
        expect(ai.getState()).toMatchObject({ status: 'idle', config: null });
    });

    it('starts from the forceEngine source and switches to the browser AI', async () => {
        const { ai } = harness({ forceEngine: 'http-api', apiConfig: { provider: 'grok', apiKey: 'k' } });
        expect(ai.getSource()).toMatchObject({ kind: 'key', provider: 'grok' });
        await ai.use({ kind: 'browser' });
        expect(ai.getResolvedConfig()?.engine).toBe('native');
    });
});

describe('download consent', () => {
    it("'auto' downloads without asking", async () => {
        const onDownloadRequest = vi.fn();
        const { ai } = harness({ onDownloadRequest });
        await ai.initialize();
        expect(onDownloadRequest).not.toHaveBeenCalled();
    });

    it("'ask' calls onDownloadRequest with the model and size, and stops when it says no", async () => {
        const onDownloadRequest = vi.fn(async (request: DownloadRequest) => request.downloadMB < 0);
        const { ai, engines } = harness({ downloadPolicy: 'ask', onDownloadRequest });
        await expect(ai.initialize()).rejects.toBeInstanceOf(DownloadDeclinedError);
        const request = onDownloadRequest.mock.calls[0][0];
        expect(request).toMatchObject({ task: 'text-generation', cached: false, engine: 'node-native' });
        expect(request.downloadMB).toBeGreaterThan(100);
        expect(request.url).toMatch(/^https:\/\/huggingface.co\//);
        expect(request.repo).toMatch(/\//);
        expect(request.license).toBeTruthy();
        expect(engines).toHaveLength(0);
        expect(ai.getState()).toMatchObject({ status: 'idle', error: expect.any(DownloadDeclinedError) });
    });

    it("'ask' waits in 'needs-consent' for a UI to approve, and remembers 'always'", async () => {
        const consentStore = new MemoryAccountStore();
        const { ai } = harness({ downloadPolicy: 'ask', consentStore });
        const states = record(ai);
        const loading = ai.initialize();
        await vi.waitFor(() => expect(ai.getState().status).toBe('needs-consent'));
        expect(ai.getPendingDownload()?.modelName).toBeTruthy();
        expect(ai.getState().download?.task).toBe('text-generation');
        await ai.approveDownload({ remember: true });
        await loading;
        expect(ai.getState().status).toBe('ready');
        expect(states.map(s => s.status)).toContain('needs-consent');
        expect(await consentStore.get('download-consent')).toBe('always');

        // Another engine on the same site does not ask again.
        const other = harness({ downloadPolicy: 'ask', consentStore, onDownloadRequest: () => false });
        await other.ai.initialize();
        await other.ai.forgetDownloadConsent();
        expect(await consentStore.get('download-consent')).toBeUndefined();
    });

    it('a UI can decline; nothing falls back to another backend', async () => {
        const { ai, engines } = harness({ downloadPolicy: 'ask', fallback: ['http-api'], apiConfig: { provider: 'openai', apiKey: 'k' } });
        ai.subscribe(() => undefined);
        const loading = ai.initialize();
        await vi.waitFor(() => expect(ai.getState().status).toBe('needs-consent'));
        ai.declineDownload();
        await expect(loading).rejects.toBeInstanceOf(DownloadDeclinedError);
        expect(engines).toHaveLength(0);
    });

    it('setDownloadPolicy overrides the option until reset', async () => {
        const onDownloadRequest = vi.fn(() => false);
        const { ai } = harness({ onDownloadRequest });
        expect(ai.getDownloadPolicy()).toBe('auto');
        ai.setDownloadPolicy('ask');
        expect(ai.getDownloadPolicy()).toBe('ask');
        await expect(ai.initialize()).rejects.toBeInstanceOf(DownloadDeclinedError);
        ai.setDownloadPolicy(undefined);
        await ai.initialize();
        expect(onDownloadRequest).toHaveBeenCalledTimes(1);
    });

    it("'ask' waits briefly for a UI that subscribes just after the load starts", async () => {
        const { ai } = harness({ downloadPolicy: 'ask' });
        const loading = ai.initialize();
        setTimeout(() => ai.subscribe(state => {
            if (state.status === 'needs-consent') void ai.approveDownload();
        }), 60);
        await loading;
        expect(ai.getState().status).toBe('ready');
    });

    it("'ask' with nobody to answer explains what is missing", async () => {
        const { ai } = harness({ downloadPolicy: 'ask' });
        await expect(ai.initialize()).rejects.toThrow(/needs onDownloadRequest, or a UI subscribed/);
    });

    it('never asks for a model already on the device or a local file', async () => {
        const onDownloadRequest = vi.fn(() => false);
        const cached = harness({ downloadPolicy: 'ask', onDownloadRequest, isModelCached: async () => true });
        await cached.ai.initialize();
        const local = harness({ downloadPolicy: 'never', model: '/models/mine.gguf', isModelCached: async () => { throw new Error('unused'); } });
        await local.ai.initialize();
        expect(onDownloadRequest).not.toHaveBeenCalled();
    });

    it("'never' fails for a model that is not on the device; a failing cache probe counts as not cached", async () => {
        const { ai } = harness({ downloadPolicy: 'never', isModelCached: async () => { throw new Error('io'); } });
        await expect(ai.initialize()).rejects.toBeInstanceOf(DownloadNotAllowedError);
        expect(ai.getState().status).toBe('error');
    });

    it('switching source while a download waits declines it', async () => {
        const { ai } = harness({ downloadPolicy: 'ask' });
        ai.subscribe(() => undefined);
        const loading = ai.initialize().catch(error => error);
        await vi.waitFor(() => expect(ai.getState().status).toBe('needs-consent'));
        await ai.use({ kind: 'key', provider: 'openai', apiKey: 'k' });
        expect(await loading).toBeInstanceOf(DownloadDeclinedError);
        expect(ai.getState().status).toBe('ready');
    });

    it('asks before a task model downloads and tracks task state', async () => {
        const onDownloadRequest = vi.fn(async () => true);
        const { ai } = harness({ downloadPolicy: 'ask', onDownloadRequest, capabilitiesDetector: detector() as never });
        await ai.transcribe(new Float32Array(16000));
        expect(onDownloadRequest).toHaveBeenCalledWith(expect.objectContaining({ task: 'speech-to-text', repo: expect.stringMatching(/\//) }));
        expect(ai.getState().tasks['speech-to-text']).toEqual({ status: 'ready' });

        const declining = harness({ downloadPolicy: 'ask', onDownloadRequest: async () => false, capabilitiesDetector: detector() as never });
        await expect(declining.ai.caption('cat.png')).rejects.toBeInstanceOf(DownloadDeclinedError);
        expect(declining.ai.getState().tasks['image-to-text']).toMatchObject({ status: 'idle' });
    });

    it('task consent through the UI, and task errors in the state', async () => {
        const { ai } = harness({ downloadPolicy: 'ask', capabilitiesDetector: detector() as never });
        ai.subscribe(() => undefined);
        const running = ai.caption('cat.png');
        await vi.waitFor(() => expect(ai.getState().tasks['image-to-text']?.status).toBe('needs-consent'));
        expect(ai.getState().download?.task).toBe('image-to-text');
        await ai.approveDownload();
        expect(await running).toBe('a cat on a sofa');
        expect(ai.getState().download).toBeUndefined();

        const auto = harness({ capabilitiesDetector: detector() as never });
        auto.fake.module.pipeline = vi.fn(async () => { throw new Error('onnx'); }) as never;
        await expect(auto.ai.embed(['x'])).rejects.toThrow('onnx');
        expect(auto.ai.getState().tasks.embeddings).toMatchObject({ status: 'error' });
    });
});

describe('accounts through the main engine', () => {
    it('signs in, adds a second account, switches, and removes the one in use', async () => {
        testProvider([{ email: 'a@x' }, { email: 'b@x' }]);
        const { ai } = harness();
        const states = record(ai);
        const state = await ai.use({ kind: 'account', provider: 'acme' });
        expect(state.status).toBe('needs-sign-in');
        await ai.signIn();
        expect(ai.getState()).toMatchObject({ status: 'ready', account: { email: 'a@x' }, accountId: 'account-1' });
        await ai.addAccount();
        expect((await ai.generate('hi')).content).toBe('account-b@x:hi');
        expect((await ai.listAccounts()).map(a => a.id)).toEqual(['account-2', 'account-1']);
        expect((await ai.listAccounts('acme')).length).toBe(2);

        await ai.switchAccount('account-1');
        expect(ai.getState().accountId).toBe('account-1');
        expect((await ai.generate('hi')).content).toBe('account-a@x:hi');

        await ai.removeAccount('account-2');
        expect((await ai.listAccounts()).map(a => a.id)).toEqual(['account-1']);
        await ai.removeAccount('account-1');
        expect(ai.getState()).toMatchObject({ status: 'needs-sign-in', account: undefined });
        expect(states.some(s => s.status === 'needs-sign-in')).toBe(true);
    });

    it('switches to a saved account from another source, and manages accounts without using them', async () => {
        testProvider([{ email: 'a@x' }, { email: 'b@x' }]);
        const { ai } = harness();
        await ai.use({ kind: 'account', provider: 'acme' });
        await ai.signIn();
        await ai.addAccount();
        await ai.use({ kind: 'device' });
        expect((await ai.listAccounts()).map(a => a.account?.email)).toEqual(['b@x', 'a@x']);
        await ai.switchAccount('account-1', 'acme');
        expect(ai.getSource()).toEqual({ kind: 'account', provider: 'acme', accountId: 'account-1' });
        expect((await ai.generate('x')).content).toBe('account-a@x:x');

        await ai.use({ kind: 'device' });
        await ai.removeAccount('account-2', 'acme');
        expect((await ai.accountManager().list('acme')).map(a => a.id)).toEqual(['account-1']);
        await expect(ai.switchAccount('x', undefined)).rejects.toThrow('needs the provider');
        await expect(ai.removeAccount('x', undefined)).rejects.toThrow('needs the provider');
        await expect(ai.addAccount()).rejects.toThrow('addAccount() needs account');
    });

    it('signing out reports needs-sign-in', async () => {
        testProvider([{ email: 'a@x' }]);
        const { ai } = harness({ forceEngine: 'account', account: { provider: 'acme' } });
        await ai.signIn();
        await ai.signOut();
        expect(ai.getState()).toMatchObject({ status: 'needs-sign-in', config: null });
    });
});

describe('detectSources()', () => {
    it('plans the device model, lists accounts and providers, without loading anything (Node)', async () => {
        testProvider([{ email: 'a@x' }]);
        const { ai, engineFactory } = harness();
        await ai.use({ kind: 'account', provider: 'acme' }, { load: false });
        await ai.signIn();
        const before = ai.getResolvedConfig();
        engineFactory.mockClear();
        const found = await ai.detectSources();
        expect(found.device).toMatchObject({ available: true, engine: 'node-native', download: expect.objectContaining({ task: 'text-generation', cached: false }) });
        expect(found.browser).toEqual({ available: false, reason: 'Only in browsers.' });
        expect(found.agent.paired).toBeDefined();
        expect(found.accounts.map(a => a.provider)).toEqual(['acme']);
        expect(found.accountProviders.map(p => p.name)).toContain('openrouter');
        expect(found.accountProviders.map(p => p.name)).not.toContain('puter');
        expect(found.keyProviders).toContain('anthropic');
        expect(engineFactory).not.toHaveBeenCalled();
        expect(ai.getResolvedConfig()?.engine).toBe('account');
        expect(ai.getResolvedConfig()).toEqual(before);
    });

    it('overlapping checks (two components, React StrictMode) both see the device, and leave no plan behind', async () => {
        const { ai } = harness();
        const [a, b] = await Promise.all([ai.detectSources(), ai.detectSources()]);
        expect(a.device).toMatchObject({ available: true });
        expect(b.device).toMatchObject({ available: true });
        expect(ai.getResolvedConfig()).toBeNull();
    });

    it('finds the bridge and the built-in AI in browsers', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).endsWith('/health')
            ? new Response('ok')
            : new Response(JSON.stringify({ agents: [{ name: 'codex', displayName: 'Codex' }] })))));
        vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
        const { ai } = harness({ platform: 'browser', agent: { pairingCode: '1234' } });
        const found = await ai.detectSources();
        expect(found.agent).toEqual({ available: true, paired: true, agents: [{ name: 'codex', displayName: 'Codex' }] });
        expect(found.browser).toEqual({ available: true });
        expect(found.accountProviders.map(p => p.name)).toContain('puter');

        vi.stubGlobal('LanguageModel', { availability: async () => 'unavailable' });
        expect((await ai.detectSources()).browser.available).toBe(false);
        vi.stubGlobal('LanguageModel', { availability: async () => { throw new Error('x'); } });
        expect((await ai.detectSources()).browser.available).toBe(true);
        vi.stubGlobal('LanguageModel', undefined);
        expect((await ai.detectSources()).browser).toMatchObject({ available: false });
    });

    it('reports a device that cannot plan a model', async () => {
        const { ai } = harness({ family: 'no-such-family' });
        const found = await ai.detectSources();
        expect(found.device.available).toBe(false);
        expect(found.device.reason).toMatch(/no-such-family/);
    });
});

describe('isCachedInBrowser', () => {
    it('matches stored models by catalog id, repository or file URL', async () => {
        const url = 'https://huggingface.co/owner/repo/resolve/main/model.gguf';
        const cache = { keys: async () => [new Request(url)], match: async () => new Response('1234') };
        const scope = { caches: { keys: async () => ['ultimate-ai-connector/tasks'], open: async () => cache } };
        expect(await isCachedInBrowser({ modelId: 'x', repo: 'owner/repo' }, { scope })).toBe(true);
        expect(await isCachedInBrowser({ modelId: 'x', url: `${url}?download=true` }, { scope })).toBe(true);
        expect(await isCachedInBrowser({ modelId: 'x', repo: 'other/repo' }, { scope })).toBe(false);
        expect(await isCachedInBrowser({ modelId: 'x' }, { scope: { caches: { keys: async () => { throw new Error('denied'); } } } })).toBe(false);
    });
});
