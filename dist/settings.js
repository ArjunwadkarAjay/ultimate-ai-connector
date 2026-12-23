import { useCallback, useSyncExternalStore } from 'react';
import { useAI } from './context.js';
import { allowsStorage } from './privacy.js';
export const defaultSettings = {
    model: '', family: '', downloadPolicy: 'ask', systemPrompt: '',
    temperature: 0.7, topP: 0.9, topK: 40, minP: 0, maxTokens: 1024,
    presencePenalty: 0, frequencyPenalty: 0, repeatPenalty: 1.1, seed: null, stop: [],
    effort: null, speed: 'standard',
};
const KEY = 'uac:ai-settings';
const stores = new WeakMap();
function load() {
    if (!allowsStorage('preferences'))
        return {};
    try {
        return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}');
    }
    catch {
        return {};
    }
}
/** One settings store per engine, shared by every hook and component using that engine. */
export function settingsStore(engine, initial = {}) {
    let store = stores.get(engine);
    if (store)
        return store;
    let value = { ...defaultSettings, ...initial, ...load() };
    const listeners = new Set();
    store = {
        get: () => value,
        set: patch => {
            value = { ...value, ...patch };
            if (patch.downloadPolicy)
                engine.setDownloadPolicy(patch.downloadPolicy);
            if (allowsStorage('preferences')) {
                try {
                    globalThis.localStorage?.setItem(KEY, JSON.stringify(value));
                }
                catch { /* storage blocked */ }
            }
            listeners.forEach(l => l());
        },
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    stores.set(engine, store);
    return store;
}
/** The settings as options for `generate()` / `generateStream()`. */
export function toGenerateOptions(s) {
    return {
        temperature: s.temperature, topP: s.topP, topK: s.topK, minP: s.minP || undefined,
        maxTokens: s.maxTokens > 0 ? s.maxTokens : undefined,
        presencePenalty: s.presencePenalty, frequencyPenalty: s.frequencyPenalty, repeatPenalty: s.repeatPenalty,
        seed: s.seed ?? undefined, stop: s.stop.length ? s.stop : undefined,
        systemPrompt: s.systemPrompt || undefined,
        effort: s.effort ?? undefined, speed: s.speed === 'fast' ? 'fast' : undefined,
    };
}
/**
 * Every engine option in one place, shared by all components on the same engine: `useChat` and
 * `<ChatWindow>` use these generation settings unless given their own. Saved in the browser only if the
 * user allowed "preferences" (see `<PrivacyNotice>`).
 *
 *   const { settings, set } = useAISettings();
 *   <input type="range" value={settings.temperature} onChange={e => set({ temperature: +e.target.value })} />
 */
export function useAISettings(initial) {
    const engine = useAI();
    const store = settingsStore(engine, initial);
    const settings = useSyncExternalStore(useCallback(l => store.subscribe(l), [store]), store.get, store.get);
    return {
        settings,
        set: store.set,
        reset: () => store.set({ ...defaultSettings }),
        generateOptions: toGenerateOptions(settings),
        applyModel: async () => {
            await engine.use({ kind: 'device', model: settings.model || undefined, family: settings.family || undefined });
        },
    };
}
//# sourceMappingURL=settings.js.map