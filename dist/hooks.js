import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { findLocalBridge, } from '@ultimate-ai-connector/core';
import { settingsStore, toGenerateOptions } from './settings.js';
import { useAI } from './context.js';
/** The engine's state (status, source, progress, pending download, account…), re-rendering on every change. */
export function useAIState() {
    const engine = useAI();
    return useSyncExternalStore(useCallback(listener => engine.subscribe(listener), [engine]), () => engine.getState(), () => engine.getState());
}
/**
 * A conversation with the engine's current source: keeps the turns, streams the reply, stops on
 * request. While mounted, model downloads need the user's consent (`downloadPolicy`, default 'ask').
 */
export function useChat(options = {}) {
    const engine = useAI();
    const [messages, setMessages] = useState(options.initialMessages ?? []);
    const [streaming, setStreaming] = useState(false);
    const [error, setError] = useState(null);
    const controller = useRef(null);
    const latest = useRef(options);
    latest.current = options;
    const history = useRef(messages);
    history.current = messages;
    const policy = options.downloadPolicy ?? settingsStore(engine).get().downloadPolicy;
    useEffect(() => {
        const previous = engine.getDownloadPolicy();
        engine.setDownloadPolicy(policy);
        return () => engine.setDownloadPolicy(previous === policy ? undefined : previous);
    }, [engine, policy]);
    useEffect(() => () => controller.current?.abort(), []);
    const send = useCallback(async (text) => {
        const prompt = text.trim();
        if (!prompt)
            return;
        controller.current?.abort();
        const abort = new AbortController();
        controller.current = abort;
        const before = history.current;
        const user = { role: 'user', content: prompt };
        let reply = '';
        const show = (content) => setMessages([...before, user, { role: 'assistant', content }]);
        setMessages([...before, user]);
        setError(null);
        setStreaming(true);
        try {
            const { systemPrompt, generateOptions } = latest.current;
            // Settings from useAISettings / <AISettingsPanel>, unless this chat passes its own.
            const shared = toGenerateOptions(settingsStore(engine).get());
            // Only the options this chat sets override the shared ones (an unset `effort` keeps the shared effort).
            const own = Object.fromEntries(Object.entries(generateOptions ?? {}).filter(([, v]) => v !== undefined));
            for await (const chunk of engine.generateStream(prompt, { ...shared, ...own, systemPrompt: systemPrompt ?? shared.systemPrompt, messages: before, signal: abort.signal })) {
                if (abort.signal.aborted)
                    break;
                reply += chunk;
                show(reply);
            }
            if (reply)
                latest.current.onReply?.({ role: 'assistant', content: reply });
        }
        catch (caught) {
            if (!abort.signal.aborted)
                setError(caught instanceof Error ? caught : new Error(String(caught)));
        }
        finally {
            if (controller.current === abort) {
                controller.current = null;
                setStreaming(false);
            }
        }
    }, [engine]);
    const stop = useCallback(() => {
        controller.current?.abort();
        controller.current = null;
        setStreaming(false);
    }, []);
    const clear = useCallback(() => {
        stop();
        setMessages([]);
        setError(null);
    }, [stop]);
    return { messages, streaming, error, send, stop, clear, setMessages };
}
/** One task (speech-to-text, image-upscale, …): its loading state and a function that runs it. */
export function useTask(task) {
    const engine = useAI();
    const state = useAIState();
    const run = useCallback((...args) => engine.run(task, ...args), [engine, task]);
    const prepare = useCallback(async () => {
        if (task !== 'text-generation')
            await engine.prepare(task);
        else
            await engine.initialize();
    }, [engine, task]);
    const taskState = task === 'text-generation'
        ? { status: state.status, progress: state.progress, error: state.error }
        : state.tasks[task];
    return { state: taskState, run, prepare };
}
/** The accounts the user signed in with on this device, and the actions on them. */
export function useAccounts(provider) {
    const engine = useAI();
    const state = useAIState();
    const [accounts, setAccounts] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const refresh = useCallback(async () => {
        setAccounts(await engine.listAccounts(provider).catch(() => []));
    }, [engine, provider]);
    useEffect(() => {
        void refresh();
    }, [refresh, state.accountId, state.status]);
    const act = useCallback(async (work) => {
        setBusy(true);
        setError(null);
        try {
            await work();
        }
        catch (caught) {
            setError(caught instanceof Error ? caught : new Error(String(caught)));
        }
        finally {
            setBusy(false);
            await refresh();
        }
    }, [refresh]);
    const target = (name) => {
        const chosen = name ?? provider;
        if (!chosen)
            throw new Error('Pass the account provider, e.g. useAccounts(\'openrouter\').');
        return chosen;
    };
    return {
        accounts,
        busy,
        error,
        refresh,
        // prepareSignIn opens the sign-in window inside the click, before the first await (Safari blocks it later).
        signIn: name => withWindow(engine, name ?? provider, () => act(async () => {
            await selectAccountSource(engine, target(name));
            await engine.signIn();
        })),
        addAccount: name => withWindow(engine, name ?? provider, () => act(async () => {
            await selectAccountSource(engine, target(name));
            await engine.addAccount();
        })),
        switchAccount: (id, name) => act(() => engine.switchAccount(id, target(name))),
        removeAccount: (id, name) => act(() => engine.removeAccount(id, target(name))),
        signOut: () => act(() => engine.signOut()),
    };
}
/** Reserve the sign-in window now (synchronously), run `work`, then close the window if it went unused. */
function withWindow(engine, provider, work) {
    const release = engine.prepareSignIn(provider);
    return work().finally(release);
}
/** Make `provider`'s account the text source (without loading) unless it already is. */
async function selectAccountSource(engine, provider) {
    const source = engine.getSource();
    if (source.kind === 'account' && source.provider === provider)
        return;
    await engine.use({ kind: 'account', provider }, { load: false });
}
/** What the user can use (device model, browser AI, local agent, saved accounts), detected once on mount. */
export function useSources() {
    const engine = useAI();
    const [sources, setSources] = useState(null);
    const [loading, setLoading] = useState(true);
    const refresh = useCallback(async () => {
        setLoading(true);
        try {
            setSources(await engine.detectSources());
        }
        finally {
            setLoading(false);
        }
    }, [engine]);
    useEffect(() => {
        void refresh();
    }, [refresh]);
    return { sources, loading, refresh };
}
/** Whether the local bridge is running and which agents it offers, for a pairing code. */
export function useLocalBridge(options = {}) {
    const [status, setStatus] = useState(null);
    const { bridgeUrl, pairingCode } = options;
    const refresh = useCallback(async () => {
        setStatus(await findLocalBridge({ bridgeUrl, pairingCode: pairingCode || undefined }));
    }, [bridgeUrl, pairingCode]);
    useEffect(() => {
        void refresh();
    }, [refresh]);
    return { status, refresh };
}
//# sourceMappingURL=hooks.js.map