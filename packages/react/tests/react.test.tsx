import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { KNOWN_ACCOUNTS, MemoryAccountStore, registerAccountProvider } from '@ultimate-ai-connector/core';
import {
    AccountSwitcher,
    AgentConnect,
    AIProvider,
    ApiKeyForm,
    ChatWindow,
    DownloadConsent,
    ModelStatus,
    SignInPanel,
    describeLoadError,
    AIChat,
    AISettingsPanel,
    Loader,
    PrivacyNotice,
    allowsStorage,
    getPrivacyChoice,
    useAISettings,
    SourcePicker,
    labelsFor,
    formatSize,
    useAccounts,
    useAI,
    useAIState,
    useChat,
    useSources,
    useTask,
    useUsage,
    useModels,
    useAgentSettings,
    ChatControls,
} from '../src/index.js';
import { accountStore, bridgeFetch, FakeEngine, makeEngine, testAccountProvider, wrapper } from './helpers.js';
import { Markdown } from '../src/markdown.js';

beforeEach(() => {
    FakeEngine.fail = {};
    FakeEngine.replies = [];
    accountStore.current = new MemoryAccountStore();
    localStorage.clear();
    vi.stubGlobal('fetch', bridgeFetch());
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    const index = KNOWN_ACCOUNTS.findIndex(p => p.name === 'acme');
    if (index >= 0) KNOWN_ACCOUNTS.splice(index, 1);
});

describe('AIProvider and useAIState', () => {
    it('needs a provider', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        expect(() => renderHook(() => useAI())).toThrow(/<AIProvider engine/);
        error.mockRestore();
    });

    it('re-renders with every state change', async () => {
        const { engine } = makeEngine();
        const { result } = renderHook(() => useAIState(), { wrapper: wrapper(engine) });
        expect(result.current.status).toBe('idle');
        await act(() => engine.initialize());
        expect(result.current.status).toBe('ready');
        expect(result.current.config?.engine).toBe('wasm');
    });

    it('applies custom labels', async () => {
        const { engine } = makeEngine();
        render(<AIProvider engine={engine} labels={{ idle: 'Pas chargé' }}><ModelStatus /></AIProvider>);
        expect(screen.getByRole('status').textContent).toContain('Pas chargé');
    });
});

describe('ModelStatus', () => {
    it('shows progress while loading, the model once ready, and errors', async () => {
        const { engine } = makeEngine();
        const states: string[] = [];
        render(<AIProvider engine={engine}><ModelStatus /></AIProvider>);
        engine.subscribe(state => states.push(state.status));
        let release!: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        const factory = (engine as any).options.engineFactory;
        (engine as any).options.engineFactory = (type: string) => {
            const inner = factory(type);
            const original = inner.initialize;
            inner.initialize = vi.fn(async (options: any) => {
                options?.onProgress?.({ progress: 0.4, text: 'fetching' });
                await gate;
                return original(options);
            });
            return inner;
        };
        const loading = engine.initialize();
        await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40'));
        release();
        await act(() => loading);
        expect(screen.getByRole('status').textContent).toMatch(/Ready.*Tier/);

        FakeEngine.fail['http-api'] = 'bad key';
        await act(() => engine.use({ kind: 'key', provider: 'openai', apiKey: 'x' }).catch(() => undefined));
        expect(screen.getByRole('status').textContent).toContain('bad key');
    });
});

describe('DownloadConsent', () => {
    it('asks before downloading, and remembers "don\'t ask again"', async () => {
        const consentStore = new MemoryAccountStore();
        const { engine } = makeEngine({ downloadPolicy: 'ask', consentStore });
        render(<AIProvider engine={engine}><ModelStatus /></AIProvider>);
        let loading!: Promise<void>;
        act(() => {
            loading = engine.initialize();
        });
        const dialog = await screen.findByRole('dialog');
        expect(dialog.textContent).toMatch(/Download an AI model\?/);
        expect(dialog.textContent).toMatch(/GB|MB/);
        expect(dialog.textContent).toMatch(/Licence:/);
        fireEvent.click(screen.getByLabelText("Don't ask again on this site"));
        fireEvent.click(screen.getByRole('button', { name: 'Download' }));
        await act(() => loading);
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(engine.getState().status).toBe('ready');
        expect(await consentStore.get('download-consent')).toBe('always');
    });

    it('declining stops the load, and an inline consent renders in place', async () => {
        const { engine } = makeEngine({ downloadPolicy: 'ask' });
        render(<AIProvider engine={engine} consent={false}><DownloadConsent inline /></AIProvider>);
        let loading!: Promise<unknown>;
        act(() => {
            loading = engine.initialize().catch(error => error);
        });
        fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
        expect((await act(() => loading) as Error).name).toBe('DownloadDeclinedError');
        expect(document.querySelector('.uac-overlay')).toBeNull();
        expect(engine.getState().status).toBe('idle');
    });
});

describe('useChat and ChatWindow', () => {
    it('streams a reply, sends the history, and asks before downloading while mounted', async () => {
        const { engine } = makeEngine({ isModelCached: async () => true });
        const onReply = vi.fn();
        const view = render(<AIProvider engine={engine}><ChatWindow systemPrompt="Be brief." onReply={onReply} /></AIProvider>);
        expect(engine.getDownloadPolicy()).toBe('ask');
        const box = screen.getByLabelText('Message…');
        fireEvent.change(box, { target: { value: 'hi there' } });
        fireEvent.keyDown(box, { key: 'Enter' });
        await screen.findByText('Hello hi there');
        expect(onReply).toHaveBeenCalledWith({ role: 'assistant', content: 'Hello hi there' });

        const stream = vi.spyOn(engine, 'generateStream');
        fireEvent.change(box, { target: { value: 'again' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByText('Hello again');
        expect(stream.mock.calls[0][1]).toMatchObject({ systemPrompt: 'Be brief.', messages: [{ role: 'user', content: 'hi there' }, { role: 'assistant', content: 'Hello hi there' }] });

        fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
        expect(screen.queryByText('Hello again')).toBeNull();
        view.unmount();
        expect(engine.getDownloadPolicy()).toBe('auto');
    });

    it('stops a streaming reply and shows errors', async () => {
        const { engine } = makeEngine({ downloadPolicy: 'auto' });
        FakeEngine.replies = ['partial', 'WAIT', 'never'];
        render(<AIProvider engine={engine}><ChatWindow downloadPolicy="auto" status={false} renderContent={text => <em>{text}</em>} /></AIProvider>);
        expect(engine.getDownloadPolicy()).toBe('auto');
        fireEvent.change(screen.getByLabelText('Message…'), { target: { value: 'go' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByText('partial');
        fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy());
        expect(screen.queryByText(/never/)).toBeNull();

        FakeEngine.replies = ['THROW'];
        fireEvent.change(screen.getByLabelText('Message…'), { target: { value: 'again' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        expect((await screen.findByRole('alert')).textContent).toBe('stream broke');
    });

    it('ignores empty messages and can replace the conversation', async () => {
        const { engine } = makeEngine();
        const { result } = renderHook(() => useChat({ initialMessages: [{ role: 'user', content: 'a' }] }), { wrapper: wrapper(engine) });
        await act(() => result.current.send('   '));
        expect(result.current.messages).toHaveLength(1);
        act(() => result.current.setMessages([]));
        expect(result.current.messages).toEqual([]);
    });
});

describe('ApiKeyForm', () => {
    it('switches to the key, tests it, and remembers it only when allowed', async () => {
        const { engine } = makeEngine();
        const onConnected = vi.fn();
        render(<AIProvider engine={engine}><ApiKeyForm allowRemember onConnected={onConnected} /></AIProvider>);
        fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'anthropic' } });
        fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'sk-ant' } });
        fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'claude-x' } });
        fireEvent.click(screen.getByLabelText('Remember this key on this device'));
        fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
        await screen.findByText('Connected');
        expect(engine.getSource()).toEqual({ kind: 'key', provider: 'anthropic', apiKey: 'sk-ant', model: 'claude-x', baseUrl: undefined });
        expect(onConnected).toHaveBeenCalled();
        expect(localStorage.getItem('uac:key:anthropic')).toBe('sk-ant');
    });

    it('asks for a server URL for compatible servers and shows a failing key', async () => {
        const { engine } = makeEngine();
        FakeEngine.fail['http-api:generate'] = '401 invalid key';
        render(<AIProvider engine={engine}><ApiKeyForm providers={['openai-compatible', 'openai']} /></AIProvider>);
        expect(screen.queryByLabelText('Remember this key on this device')).toBeNull();
        fireEvent.change(screen.getByLabelText('Server URL'), { target: { value: 'http://localhost:11434/v1' } });
        fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
        expect((await screen.findByRole('alert')).textContent).toBe('401 invalid key');
        expect(localStorage.length).toBe(0);
    });
});

describe('accounts', () => {
    it('signs in, adds a second account, switches and removes from the switcher', async () => {
        registerAccountProvider(testAccountProvider(['ada@x', 'bob@x']));
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><AccountSwitcher providers={['acme']} /></AIProvider>);
        expect(screen.getByText('No accounts yet.')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
        await screen.findByText('ada@x');
        expect(engine.getState()).toMatchObject({ status: 'ready', accountId: 'account-1' });

        fireEvent.click(screen.getByRole('button', { name: 'Add another account' }));
        await screen.findByText('bob@x');
        expect((await engine.generate('q')).content).toBe('acct-bob@x:q');

        fireEvent.click(screen.getByRole('button', { name: 'Use this' }));
        await waitFor(() => expect(engine.getState().accountId).toBe('account-1'));
        fireEvent.click(screen.getByRole('button', { name: 'Remove bob@x' }));
        await waitFor(() => expect(screen.queryByText('bob@x')).toBeNull());
    });

    it('useAccounts needs a provider for sign-in, reports errors, and signs out', async () => {
        registerAccountProvider(testAccountProvider(['ada@x']));
        const { engine } = makeEngine();
        const { result } = renderHook(() => useAccounts(), { wrapper: wrapper(engine) });
        await act(() => result.current.signIn());
        expect(result.current.error?.message).toMatch(/Pass the account provider/);
        await act(() => result.current.signIn('acme'));
        expect(result.current.accounts).toHaveLength(1);
        await act(() => result.current.signOut());
        expect(result.current.accounts[0].signedIn).toBe(false);
        expect(engine.getState().status).toBe('needs-sign-in');
    });

    it('offers sign-in again for a signed-out account', async () => {
        registerAccountProvider(testAccountProvider(['ada@x', 'ada@x']));
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><AccountSwitcher provider="acme" /></AIProvider>);
        fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
        await screen.findByText('ada@x');
        await act(() => engine.signOut());
        await screen.findByText(/signed out/);
        const buttons = screen.getAllByRole('button', { name: 'Sign in' });
        fireEvent.click(buttons[0]);
        await waitFor(() => expect(engine.getState().status).toBe('ready'));
    });
});

describe('AgentConnect', () => {
    it('shows the bridge command, pairs with the code and uses an agent', async () => {
        const { engine } = makeEngine();
        const onConnected = vi.fn();
        const writeText = vi.fn(async () => undefined);
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
        render(<AIProvider engine={engine}><AgentConnect origin="https://app.example" onConnected={onConnected} /></AIProvider>);
        expect(screen.getByText('npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://app.example')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
        await screen.findByText('Copied');
        expect(await screen.findByText('Enter the pairing code shown by the bridge.')).toBeTruthy();
        fireEvent.change(screen.getByLabelText('Pairing code'), { target: { value: 'good' } });
        fireEvent.click(screen.getByRole('button', { name: 'Pair' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Use this' }));
        await waitFor(() => expect(onConnected).toHaveBeenCalledWith('codex'));
        expect(engine.getSource()).toEqual({ kind: 'agent', name: 'codex', pairingCode: 'good' });
    });

    it('reports an agent that fails to start and an empty agent list', async () => {
        const { engine } = makeEngine();
        FakeEngine.fail.acp = 'agent crashed';
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: async () => { throw new Error('denied'); } } });
        render(<AIProvider engine={engine}><AgentConnect bridgeUrl="ws://127.0.0.1:9999" command="npx @ultimate-ai-connector/bridge@beta" /></AIProvider>);
        expect(screen.getByText('npx @ultimate-ai-connector/bridge@beta')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
        fireEvent.change(screen.getByLabelText('Pairing code'), { target: { value: 'good' } });
        fireEvent.click(screen.getByRole('button', { name: 'Pair' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Use this' }));
        expect((await screen.findByRole('alert')).textContent).toBe('agent crashed');

        cleanup();
        vi.stubGlobal('fetch', bridgeFetch([]));
        render(<AIProvider engine={engine}><AgentConnect /></AIProvider>);
        fireEvent.change(screen.getByLabelText('Pairing code'), { target: { value: 'good' } });
        fireEvent.click(screen.getByRole('button', { name: 'Pair' }));
        await screen.findByText('No agents found.');
        fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    });
});

describe('SourcePicker', () => {
    it('shows the device model and its download, and switches between sources', async () => {
        const { engine } = makeEngine({ forceEngine: 'http-api', apiConfig: { provider: 'openai', apiKey: 'k' } });
        const onChange = vi.fn();
        render(<AIProvider engine={engine}><SourcePicker onChange={onChange} /></AIProvider>);
        expect(screen.getByRole('tab', { name: /API key/ }).getAttribute('aria-selected')).toBe('true');
        fireEvent.click(screen.getByRole('tab', { name: /This device/ }));
        await screen.findByText(/GB download|MB download/);
        fireEvent.click(screen.getByRole('button', { name: 'Use this' }));
        await screen.findByRole('button', { name: 'In use' });
        expect(onChange).toHaveBeenCalledWith('device');
        expect(engine.getResolvedConfig()?.engine).toBe('wasm');

        fireEvent.click(screen.getByRole('tab', { name: /Browser AI/ }));
        expect((await screen.findByText(/Not available/)).textContent).toMatch(/no built-in AI/);

        fireEvent.click(screen.getByRole('tab', { name: /Account/ }));
        expect(screen.getByLabelText('Provider')).toBeTruthy();
        fireEvent.click(screen.getByRole('tab', { name: /Local agent/ }));
        expect(screen.getByText(/Start the bridge/)).toBeTruthy();
        fireEvent.click(screen.getByRole('tab', { name: /API key/ }));
        fireEvent.change(screen.getByLabelText('API key', { selector: 'input' }), { target: { value: 'k2' } });
        fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
        await waitFor(() => expect(onChange).toHaveBeenCalledWith('key'));
    });

    it('uses the browser AI when it is there, and reports a device that cannot run a model', async () => {
        vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
        const { engine } = makeEngine({ family: 'no-such-family' });
        render(<AIProvider engine={engine}><SourcePicker kinds={['browser', 'device']} /></AIProvider>);
        expect(screen.getByRole('tab', { name: /This device/ }).getAttribute('aria-selected')).toBe('true');
        fireEvent.click(screen.getByRole('tab', { name: /Browser AI/ }));
        const use = await screen.findByRole('button', { name: 'Use this' });
        await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(use);
        await screen.findByRole('button', { name: 'In use' });
        expect(engine.getResolvedConfig()?.engine).toBe('native');
        fireEvent.click(screen.getByRole('tab', { name: /This device/ }));
        expect((await screen.findByText(/Not available/)).textContent).toMatch(/no-such-family/);
    });

    it('shows an error when switching fails', async () => {
        vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
        FakeEngine.fail.native = 'no session';
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><SourcePicker kinds={['browser']} /></AIProvider>);
        const use = await screen.findByRole('button', { name: 'Use this' });
        await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(use);
        expect((await screen.findByRole('alert')).textContent).toBe('no session');
    });
});

describe('SignInPanel', () => {
    it('continues with an account provider, then offers the saved account first', async () => {
        registerAccountProvider(testAccountProvider(['ada@x', 'bob@x']));
        const { engine } = makeEngine();
        const onConnected = vi.fn();
        const { unmount } = render(<AIProvider engine={engine}><SignInPanel accountProviders={['acme']} onConnected={onConnected} /></AIProvider>);
        expect(screen.getByRole('heading', { name: 'Choose how to use AI' })).toBeTruthy();
        fireEvent.click(await screen.findByRole('button', { name: /Continue with/ }));
        await waitFor(() => expect(onConnected).toHaveBeenCalledWith('account'));
        expect(engine.getState()).toMatchObject({ status: 'ready', accountId: 'account-1' });
        unmount();

        // Next visit: the saved account is listed, and the provider button adds another one.
        render(<AIProvider engine={engine}><SignInPanel accountProviders={['acme']} onConnected={onConnected} /></AIProvider>);
        expect(await screen.findByRole('button', { name: /Continue as ada@x/ })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Add another .* account/ }));
        await waitFor(() => expect(engine.getState().accountId).toBe('account-2'));
        fireEvent.click(await screen.findByRole('button', { name: /Continue as ada@x/ }));
        await waitFor(() => expect(engine.getState().accountId).toBe('account-1'));
    });

    it('uses this device, opens the key form and goes back, and offers only the kinds asked for', async () => {
        const { engine } = makeEngine();
        const onConnected = vi.fn();
        render(<AIProvider engine={engine}><SignInPanel kinds={['device', 'key']} onConnected={onConnected} footer={null} /></AIProvider>);
        expect(screen.queryByText(/Continue with/)).toBeNull();
        expect(screen.queryByRole('separator')).toBeNull();
        expect(await screen.findByText(/MB download|GB download/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Use an API key/ }));
        expect(screen.getByLabelText('API key', { selector: 'input' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        fireEvent.click(screen.getByRole('button', { name: /Use this device/ }));
        await waitFor(() => expect(onConnected).toHaveBeenCalledWith('device'));
        expect(engine.getResolvedConfig()?.engine).toBe('wasm');
    });

    it('shows why a way failed', async () => {
        vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
        FakeEngine.fail.native = 'no session';
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><SignInPanel kinds={['browser']} /></AIProvider>);
        const use = await screen.findByRole('button', { name: /Use this browser/ });
        await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(use);
        expect((await screen.findByRole('alert')).textContent).toBe('Couldn\'t start the AI: no session');
    });

    it('speaks the language passed to AIProvider', async () => {
        const { engine } = makeEngine();
        render(<AIProvider engine={engine} locale="fr"><SignInPanel kinds={['device']} /></AIProvider>);
        expect(screen.getByRole('heading', { name: 'Choisissez comment utiliser l’IA' })).toBeTruthy();
        expect(labelsFor('de-AT').useKey).toBe('API-Schlüssel nutzen');
        expect(labelsFor('xx').useKey).toBe('Use an API key');
    });
});

describe('settings', () => {
    it('useAISettings is shared by every user of the engine and feeds useChat', async () => {
        const { engine } = makeEngine({ forceEngine: 'http-api', apiConfig: { provider: 'openai', apiKey: 'k' } });
        const spy = vi.spyOn(engine, 'generateStream');
        const { result } = renderHook(() => ({ a: useAISettings(), b: useAISettings(), chat: useChat() }), { wrapper: wrapper(engine) });
        act(() => result.current.a.set({ temperature: 1.3, maxTokens: 0, stop: ['END'], systemPrompt: 'Be brief.' }));
        expect(result.current.b.settings.temperature).toBe(1.3);
        expect(result.current.a.generateOptions).toMatchObject({ temperature: 1.3, maxTokens: undefined, stop: ['END'] });
        await act(() => result.current.chat.send('hi'));
        expect(spy.mock.calls[0][1]).toMatchObject({ temperature: 1.3, stop: ['END'], systemPrompt: 'Be brief.' });
        act(() => result.current.a.reset());
        expect(result.current.b.settings.temperature).toBe(0.7);
    });

    it('saves settings only when the user allowed preferences', () => {
        const { engine } = makeEngine();
        const { result } = renderHook(() => useAISettings(), { wrapper: wrapper(engine) });
        act(() => result.current.set({ temperature: 0.2 }));
        expect(localStorage.getItem('uac:ai-settings')).toBeNull();
        localStorage.setItem('uac:privacy', JSON.stringify({ preferences: true, history: false }));
        act(() => result.current.set({ temperature: 0.3 }));
        expect(JSON.parse(localStorage.getItem('uac:ai-settings')!).temperature).toBe(0.3);
    });

    it('AISettingsPanel changes settings and sets the download policy', () => {
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><AISettingsPanel /></AIProvider>);
        fireEvent.change(screen.getByDisplayValue('Ask first'), { target: { value: 'never' } });
        expect(engine.getDownloadPolicy()).toBe('never');
        fireEvent.change(screen.getByPlaceholderText('Answer briefly and kindly.'), { target: { value: 'Short.' } });
        expect((screen.getByPlaceholderText('Answer briefly and kindly.') as HTMLTextAreaElement).value).toBe('Short.');
        fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
        expect((screen.getByPlaceholderText('Answer briefly and kindly.') as HTMLTextAreaElement).value).toBe('');
    });
});

describe('AIChat', () => {
    it('shows the sign-in page, then the chat, settings, and a way back to change the source', async () => {
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><AIChat signIn={{ kinds: ['device'] }} /></AIProvider>);
        fireEvent.click(await screen.findByRole('button', { name: /Use this device/ }));
        const input = await screen.findByPlaceholderText('Message…');
        fireEvent.change(input, { target: { value: 'hello' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByText('Hello hello');
        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        expect(screen.getByTestId('uac-settings')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Change' }));
        expect(screen.getByTestId('uac-signin')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Back/ }));
        expect(screen.getByPlaceholderText('Message…')).toBeTruthy();
    });

    it('keeps the chat when another model is picked, and loads it on the next message', async () => {
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><AIChat signIn={{ kinds: ['device'] }} /></AIProvider>);
        fireEvent.click(await screen.findByRole('button', { name: /Use this device/ }));
        const input = await screen.findByPlaceholderText('Message…');
        fireEvent.change(input, { target: { value: 'one' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByText('Hello one');
        await act(() => engine.use({ kind: 'device', model: 'smollm2-360m-instruct' }, { load: false }));
        expect(engine.getState().status).toBe('idle');
        expect(screen.queryByTestId('uac-signin')).toBeNull();
        expect(screen.getByText('Hello one')).toBeTruthy();
        fireEvent.change(screen.getByPlaceholderText('Message…'), { target: { value: 'two' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        // The chat asks before downloading the new model; the question shows over the chat.
        fireEvent.click(await screen.findByRole('button', { name: 'Download' }));
        await screen.findByText('Hello two');
        expect(engine.getState().status).toBe('ready');
    });

    it('says why the on-device model failed to load, after the loader is gone', async () => {
        FakeEngine.fail.wasm = 'Failed to fetch';
        const { engine } = makeEngine();
        render(<AIProvider engine={engine}><AIChat signIn={{ kinds: ['device'] }} /></AIProvider>);
        const use = await screen.findByRole('button', { name: /Use this device/ });
        await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(use);
        expect((await screen.findByRole('alert')).textContent).toBe('Couldn\'t download the model. Check your connection and try again.');
        expect(describeLoadError(new Error('out of memory'), labelsFor('en'))).toBe('Couldn\'t start the AI: out of memory');
        expect(describeLoadError(new Error("Failed to execute 'write' on 'FileSystemSyncAccessHandle': No space available for this operation"), labelsFor('en'))).toMatch(/^Not enough storage/);
        expect(describeLoadError(new DOMException('x', 'QuotaExceededError'), labelsFor('de'))).toMatch(/^Nicht genug Speicher/);
    });
});

describe('Loader and PrivacyNotice', () => {
    it('Loader shows a label and a progress bar', () => {
        render(<Loader label="Downloading" progress={0.42} />);
        expect(screen.getByRole('status').textContent).toContain('Downloading');
        expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('42');
    });

    it('PrivacyNotice saves nothing optional before a choice, and remembers the choice', () => {
        const onChange = vi.fn();
        const { unmount } = render(<PrivacyNotice onChange={onChange} />);
        expect(allowsStorage('preferences')).toBe(false);
        expect(allowsStorage('necessary')).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
        fireEvent.click(screen.getByRole('switch', { name: 'Saved chats' }));
        fireEvent.click(screen.getByRole('button', { name: 'Save choices' }));
        expect(getPrivacyChoice()).toMatchObject({ preferences: true, history: false });
        expect(onChange).toHaveBeenCalled();
        expect(screen.queryByTestId('privacy-notice')).toBeNull();
        unmount();
        render(<PrivacyNotice />);
        expect(screen.queryByTestId('privacy-notice')).toBeNull(); // already chosen
    });

    it('"Only necessary" turns every optional kind off', () => {
        render(<PrivacyNotice history={false} />);
        fireEvent.click(screen.getByRole('button', { name: 'Only necessary' }));
        expect(getPrivacyChoice()).toMatchObject({ preferences: false, history: false });
    });
});

describe('useTask and useSources', () => {
    it('runs text generation through the task hook and reports its state', async () => {
        const { engine } = makeEngine();
        const { result } = renderHook(() => useTask('text-generation'), { wrapper: wrapper(engine) });
        await act(() => result.current.prepare());
        expect(result.current.state?.status).toBe('ready');
        expect((await result.current.run('hi')).content).toBe('wasm:hi');
    });

    it('prepares a task model and reads its state', async () => {
        const { engine } = makeEngine();
        const prepare = vi.spyOn(engine, 'prepare').mockResolvedValue({} as never);
        const { result } = renderHook(() => useTask('speech-to-text'), { wrapper: wrapper(engine) });
        expect(result.current.state).toBeUndefined();
        await act(() => result.current.prepare());
        expect(prepare).toHaveBeenCalledWith('speech-to-text');
    });

    it('detects sources on mount and on refresh', async () => {
        const { engine } = makeEngine();
        const { result } = renderHook(() => useSources(), { wrapper: wrapper(engine) });
        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.sources?.device.available).toBe(true);
        expect(result.current.sources?.agent.available).toBe(true);
        await act(() => result.current.refresh());
    });
});

describe('formatSize', () => {
    it('formats MB and GB', () => {
        expect([formatSize(0), formatSize(850), formatSize(1638)]).toEqual(['?', '850 MB', '1.6 GB']);
    });
});

describe('ChatControls', () => {
    it('shows the key\'s models, effort and speed, passes them on, and switches model', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).endsWith('/models')
            ? new Response(JSON.stringify({ data: [{ id: 'gpt-b' }, { id: 'gpt-a' }] }))
            : new Response('no', { status: 404 })));
        const { engine } = makeEngine({ forceEngine: 'http-api', apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'gpt-a' } });
        const seen: any[] = [];
        const original = engine.generateStream.bind(engine);
        engine.generateStream = ((text: string, options: any) => { seen.push(options); return original(text, options); }) as typeof engine.generateStream;
        render(<AIProvider engine={engine}><ChatWindow status={false} defaultSettings={{ effort: 'high' }} /></AIProvider>);

        const model = await screen.findByRole('combobox', { name: 'Model' }) as HTMLSelectElement;
        await waitFor(() => expect([...model.options].map(o => o.value)).toEqual(['gpt-a', 'gpt-b']));
        expect(model.value).toBe('gpt-a');
        expect((screen.getByRole('combobox', { name: 'Effort' }) as HTMLSelectElement).value).toBe('high');
        fireEvent.click(screen.getByRole('checkbox', { name: 'Fast' }));

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'hi' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByText('Hello hi');
        expect(seen[0]).toMatchObject({ effort: 'high', speed: 'fast' });
        // The context meter appears after the first reply (estimated: the fake engine reports no counts).
        expect(await screen.findByText(/Context: .* tokens \(estimated\)/)).toBeTruthy();

        await act(async () => { fireEvent.change(model, { target: { value: 'gpt-b' } }); });
        await waitFor(() => expect(engine.getSource()).toMatchObject({ kind: 'key', provider: 'openai', model: 'gpt-b' }));
    });

    it('hides effort and speed on the device, and every control with controls={false}', async () => {
        const { engine } = makeEngine();
        const view = render(<AIProvider engine={engine} consent={false}><ChatWindow status={false} /></AIProvider>);
        await screen.findByRole('combobox', { name: 'Model' }); // the device catalog
        expect(screen.queryByRole('combobox', { name: 'Effort' })).toBeNull();
        view.unmount();
        render(<AIProvider engine={engine} consent={false}><ChatWindow status={false} controls={false} /></AIProvider>);
        expect(screen.queryByRole('combobox', { name: 'Model' })).toBeNull();
    });

    it('effort and speed are shared with useAISettings and <AISettingsPanel>, and follow the provider language', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ id: 'm1' }] }))));
        const { engine } = makeEngine({ forceEngine: 'http-api', apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'm1' } });
        const seen: any[] = [];
        const original = engine.generateStream.bind(engine);
        engine.generateStream = ((text: string, options: any) => { seen.push(options); return original(text, options); }) as typeof engine.generateStream;
        render(<AIProvider engine={engine} locale="fr"><ChatWindow status={false} /><AISettingsPanel sections={['reply']} /></AIProvider>);

        // The panel sets effort; the chat's control shows it (in French) and the request carries it.
        fireEvent.change(screen.getByDisplayValue('Par défaut'), { target: { value: 'low' } });
        const chatEffort = await screen.findByRole('combobox', { name: 'Effort' }) as HTMLSelectElement;
        expect(chatEffort.value).toBe('low');
        expect(chatEffort.selectedOptions[0].textContent).toBe('Effort: Faible');
        // The chat's "Fast" switch shows in the panel.
        fireEvent.click(screen.getByRole('checkbox', { name: 'Rapide' }));
        expect((screen.getByDisplayValue('Rapide') as HTMLSelectElement).value).toBe('fast');

        fireEvent.change(screen.getByPlaceholderText('Message…'), { target: { value: 'hi' } });
        fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
        await waitFor(() => expect(seen).toHaveLength(1));
        expect(seen[0]).toMatchObject({ effort: 'low', speed: 'fast' });
    });

    it('useUsage adds up every request', async () => {
        const { engine } = makeEngine({ forceEngine: 'wasm' });
        const { result } = renderHook(() => useUsage(), { wrapper: wrapper(engine) });
        await act(async () => { await engine.generate('hello'); });
        expect(result.current.totals?.requests).toBe(1);
        expect(result.current.lastTurn?.estimated).toBe(true);
        expect(result.current.usedTokens).toBeGreaterThan(0);
    });
});

describe('ChatControls with a local agent, and the context ring', () => {
    const agentOptions = () => [
        { id: 'model', name: 'Model', category: 'model', type: 'select' as const, currentValue: 'sonnet', options: [{ value: 'sonnet', name: 'Sonnet' }, { value: 'opus', name: 'Opus' }] },
        { id: 'mode', name: 'Mode', category: 'mode', type: 'select' as const, currentValue: 'ask', options: [{ value: 'ask', name: 'Ask' }, { value: 'code', name: 'Code' }] },
    ];

    it('shows the agent\'s models and its own settings, and changes them', async () => {
        const { engine } = makeEngine({ forceEngine: 'acp', agent: { name: 'codex' } });
        await act(async () => { await engine.initialize(); });
        let options = agentOptions();
        engine.getAgentConfigOptions = vi.fn(async () => options);
        engine.setAgentConfigOption = vi.fn(async (id: string, value: string | boolean) => {
            options = options.map(o => (o.id === id ? { ...o, currentValue: String(value) } : o));
            return options;
        });
        render(<AIProvider engine={engine} consent={false}><ChatWindow status={false} /></AIProvider>);
        const model = await screen.findByRole('combobox', { name: 'Model' }) as HTMLSelectElement;
        await waitFor(() => expect(model.value).toBe('sonnet'));
        expect(screen.queryByRole('combobox', { name: 'Effort' })).toBeNull(); // the agent's own settings instead
        const mode = await screen.findByRole('combobox', { name: 'Mode' }) as HTMLSelectElement;
        await act(async () => { fireEvent.change(mode, { target: { value: 'code' } }); });
        await act(async () => { fireEvent.change(model, { target: { value: 'opus' } }); });
        expect(engine.setAgentConfigOption).toHaveBeenCalledWith('mode', 'code');
        expect(engine.setAgentConfigOption).toHaveBeenCalledWith('model', 'opus');
        await waitFor(() => expect((screen.getByRole('combobox', { name: 'Mode' }) as HTMLSelectElement).value).toBe('code'));
    });

    it('useModels reports a list that fails, an agent without a model choice, and useAgentSettings reports errors', async () => {
        const { engine } = makeEngine({ forceEngine: 'acp', agent: { name: 'codex' } });
        await act(async () => { await engine.initialize(); });
        engine.getAgentConfigOptions = vi.fn(async () => { throw new Error('agent gone'); });
        engine.setAgentConfigOption = vi.fn(async () => { throw new Error('refused'); });
        const { result } = renderHook(() => ({ models: useModels(), agent: useAgentSettings() }), { wrapper: wrapper(engine, false) });
        await waitFor(() => expect(result.current.models.error?.message).toBe('agent gone'));
        expect(result.current.models.models).toEqual([]);
        await waitFor(() => expect(result.current.agent.error?.message).toBe('agent gone'));
        await act(async () => { await result.current.agent.set('mode', 'x'); });
        expect(result.current.agent.error?.message).toBe('refused');
        await expect(result.current.models.select('x')).rejects.toThrow('no model choice');

        engine.getAgentConfigOptions = vi.fn(async () => [agentOptions()[1]]);
        await act(async () => { await result.current.models.refresh(); await result.current.agent.refresh(); });
        expect(result.current.models.models).toEqual([]);
        expect(result.current.agent.options.map(o => o.id)).toEqual(['mode']);
    });

    it('fills the ring as the context fills, and shows big numbers short', async () => {
        const { engine } = makeEngine({ forceEngine: 'wasm', apiConfig: undefined });
        const view = render(<AIProvider engine={engine} consent={false}><ChatControls value={{}} onChange={() => undefined} model={false} /></AIProvider>);
        const finish = async (usedTokens: number, contextWindow: number) => {
            await act(async () => {
                await engine.generate('x', { onFinish: () => undefined });
                (engine as any).setState({ lastTurn: { usage: { inputTokens: usedTokens }, context: { usedTokens, contextWindow } } });
            });
        };
        await finish(950_000, 1_000_000);
        expect(view.container.querySelector('.uac-context--high')).toBeTruthy();
        expect(screen.getByText('950k / 1M')).toBeTruthy();
        await finish(7_500, 10_000);
        expect(view.container.querySelector('.uac-context--mid')).toBeTruthy();
        expect(screen.getByText('7.5k / 10k')).toBeTruthy();
        await finish(12, 10_000);
        expect(view.container.querySelector('.uac-context--low')).toBeTruthy();
    });
});

describe('Markdown in replies', () => {
    it('renders headings, lists, code, links and keeps unsafe links as text', () => {
        const text = [
            '# Title', '', 'Some **bold**, *italic*, `code` and [a link](https://example.com) and [bad](javascript:alert(1)).', 'Second line',
            '', '- one', '- two', '  continued', '', '3. three', '4. four', '', '> quoted', '', '---', '',
            '```ts', 'const x = 1;', '```', '', 'Visit https://example.org/page.', '', '```', 'unclosed while streaming',
        ].join('\n');
        const { container } = render(<Markdown text={text} codeLabel={() => <span>copy</span>} />);
        expect(container.querySelector('h3')?.textContent).toBe('Title');
        expect(container.querySelector('strong')?.textContent).toBe('bold');
        expect(container.querySelector('em')?.textContent).toBe('italic');
        expect(container.querySelector('p code')?.textContent).toBe('code');
        const links = [...container.querySelectorAll('a')].map(a => a.getAttribute('href'));
        expect(links).toEqual(['https://example.com', 'https://example.org/page']);
        expect(container.textContent).toContain('bad');
        expect(container.querySelector('a[href^=javascript]')).toBeNull();
        expect(container.querySelectorAll('ul li')).toHaveLength(2);
        expect(container.querySelector('ul li:nth-child(2)')?.textContent).toBe('twocontinued');
        expect(container.querySelector('ol')?.getAttribute('start')).toBe('3');
        expect(container.querySelector('blockquote')?.textContent).toBe('quoted');
        expect(container.querySelector('hr')).toBeTruthy();
        const blocks = container.querySelectorAll('pre code');
        expect(blocks[0].textContent).toBe('const x = 1;');
        expect(blocks[1].textContent).toBe('unclosed while streaming');
        expect(container.querySelector('.uac-md__code-bar')?.textContent).toContain('ts');
        expect(container.querySelectorAll('br')).toHaveLength(2); // the paragraph's second line and the list item's continued line
    });

    it('ChatWindow renders replies as Markdown unless told not to, and copies a reply', async () => {
        FakeEngine.replies = ['**Paris**'];
        const writeText = vi.fn(async () => undefined);
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        const { engine } = makeEngine();
        const view = render(<AIProvider engine={engine} consent={false}><ChatWindow status={false} downloadPolicy="auto" empty={{ suggestions: ['Say hi'] }} /></AIProvider>);
        expect(screen.getByText('How can I help?')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Say hi' }));
        expect((await screen.findByText('Paris')).tagName).toBe('STRONG');
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })); });
        expect(writeText).toHaveBeenCalledWith('**Paris**');
        expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
        view.unmount();

        render(<AIProvider engine={engine} consent={false}><ChatWindow status={false} downloadPolicy="auto" markdown={false} /></AIProvider>);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'again' } });
        fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
        expect(await screen.findByText('**Paris**')).toBeTruthy();
    });

    it('ChatWindow keeps the newest message in view, unless the user scrolled up to read', async () => {
        let resized: (() => void) | undefined;
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback: () => void) { resized = callback; }
            observe() { /* the test calls resized() itself */ }
            disconnect() { resized = undefined; }
        });
        const { engine } = makeEngine();
        const { container } = render(<AIProvider engine={engine} consent={false}><ChatWindow status={false} downloadPolicy="auto" /></AIProvider>);
        const list = container.querySelector('.uac-chat__messages') as HTMLDivElement;
        Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 900 });
        Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 300 });
        const ask = async (text: string) => {
            fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
            fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
            await screen.findByText(`Hello ${text}`);
        };
        await ask('one');
        expect(list.scrollTop).toBe(900);
        list.scrollTop = 100; // the user scrolls up to read
        fireEvent.scroll(list);
        await act(() => engine.use({ kind: 'device' }, { load: false }).then(() => undefined));
        expect(list.scrollTop).toBe(100);
        await ask('two'); // sending brings the list back to the end
        expect(list.scrollTop).toBe(900);
        // The list gets shorter (the controls wrap): the end stays in view.
        Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 960 });
        resized?.();
        expect(list.scrollTop).toBe(960);
        // Our own scroll's event arrives after the reply grew by its Copy row: still following.
        Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 1325 });
        fireEvent.scroll(list);
        resized?.();
        expect(list.scrollTop).toBe(1325);
    });
});

describe('on-device chat options', () => {
    it('offers Auto and the catalog, and the Options panel sets creativity, reply length, context size and KV cache', async () => {
        const { engine } = makeEngine();
        await act(async () => { await engine.initialize(); });
        const use = vi.spyOn(engine, 'use');
        render(<AIProvider engine={engine} consent={false}><ChatWindow status={false} /></AIProvider>);
        const model = await screen.findByRole('combobox', { name: 'Model' }) as HTMLSelectElement;
        await waitFor(() => expect(model.options[0].textContent).toBe('Best for this device'));
        expect(model.value).toBe('');
        expect(screen.getByText(/^Auto · /)).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Options' }));
        const dialog = screen.getByRole('dialog', { name: 'Options' });
        fireEvent.change(screen.getByLabelText('Creativity'), { target: { value: '1.3' } });
        fireEvent.click(screen.getByRole('radio', { name: 'Long' }));
        expect(screen.getByRole('radio', { name: 'Long' }).getAttribute('aria-checked')).toBe('true');
        expect(dialog.textContent).toContain('1.3');

        // Sizes go up to what the loaded model takes.
        const sizes = [...(screen.getByRole('combobox', { name: 'Context size' }) as HTMLSelectElement).options].map(o => Number(o.value)).filter(Boolean);
        expect(Math.max(...sizes)).toBeLessThanOrEqual(engine.getResolvedConfig()!.model.nativeContextWindow);
        const size = sizes.at(-1)!;
        await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Context size' }), { target: { value: String(size) } }); });
        expect(use).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'device', contextWindow: size, webllmKvCache: { contextWindow: size } }), { load: false });
        await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'KV cache' }), { target: { value: 'q4_0' } }); });
        expect(use).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'device', kvCacheDtype: 'q4_0' }), { load: false });

        // Settings reach the next request.
        const stream = vi.spyOn(engine, 'generateStream');
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'hi' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await waitFor(() => expect(stream).toHaveBeenCalled());
        expect(stream.mock.calls[0][1]).toMatchObject({ temperature: 1.3, maxTokens: 4096 });

        // Picking a model, then Auto again.
        await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: model.options[1].value } }); });
        expect(engine.getSource()).toMatchObject({ kind: 'device', model: model.options[1].value });
        await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Model' }), { target: { value: '' } }); });
        expect((engine.getSource() as { model?: string }).model).toBeUndefined();
    });

    it('closes the Options panel on an outside click, and shows no device section for keys', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [] }))));
        const { engine } = makeEngine({ forceEngine: 'http-api', apiConfig: { provider: 'openai', apiKey: 'k', modelName: 'm' } });
        render(<AIProvider engine={engine} consent={false}><div><span>outside</span><ChatControls value={{}} onChange={() => undefined} /></div></AIProvider>);
        fireEvent.click(screen.getByRole('button', { name: 'Options' }));
        expect(screen.queryByRole('combobox', { name: 'Context size' })).toBeNull();
        fireEvent.pointerDown(screen.getByText('outside'));
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});
