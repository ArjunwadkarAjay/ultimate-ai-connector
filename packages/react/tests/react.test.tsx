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
    SourcePicker,
    formatSize,
    useAccounts,
    useAI,
    useAIState,
    useChat,
    useSources,
    useTask,
    useUsage,
} from '../src/index.js';
import { accountStore, bridgeFetch, FakeEngine, makeEngine, testAccountProvider, wrapper } from './helpers.js';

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

        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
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
        expect(screen.getByText('npx @ultimate-ai-connector/bridge --allow-origin https://app.example')).toBeTruthy();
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

    it('useUsage adds up every request', async () => {
        const { engine } = makeEngine({ forceEngine: 'wasm' });
        const { result } = renderHook(() => useUsage(), { wrapper: wrapper(engine) });
        await act(async () => { await engine.generate('hello'); });
        expect(result.current.totals?.requests).toBe(1);
        expect(result.current.lastTurn?.estimated).toBe(true);
        expect(result.current.usedTokens).toBeGreaterThan(0);
    });
});
