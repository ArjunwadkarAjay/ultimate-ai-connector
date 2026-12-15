import { useCallback, useSyncExternalStore } from 'react';
import type { DownloadPolicy, GenerateOptions, ReasoningEffort } from '@ultimate-ai-connector/core';
import { useAI, type AIEngine } from './context.js';
import { allowsStorage } from './privacy.js';

/** Every option a UI can change at runtime, in one object. */
export interface AISettings {
    /** Model for "this device": a catalog id, a Hugging Face repo, a .gguf URL or a WebLLM id. Empty = picked for the device. */
    model: string;
    /** Model family for "this device" (llama, qwen, phi, smollm…). Empty = any. */
    family: string;
    /** Ask before a model download ('ask'), download without asking ('auto') or never download ('never'). */
    downloadPolicy: DownloadPolicy;
    /** System prompt for every chat turn. */
    systemPrompt: string;
    temperature: number;
    topP: number;
    topK: number;
    minP: number;
    /** Longest reply in tokens; 0 = no limit. */
    maxTokens: number;
    presencePenalty: number;
    frequencyPenalty: number;
    repeatPenalty: number;
    /** Same seed + same settings = same reply (where the backend supports it). Empty = random. */
    seed: number | null;
    /** Text that ends a reply. */
    stop: string[];
    /** How long the model thinks before answering (API keys and accounts). null = the provider's default. */
    effort: ReasoningEffort | null;
    /** 'fast' asks the provider for its faster (often pricier) mode, where it has one. */
    speed: 'standard' | 'fast';
}

export const defaultSettings: AISettings = {
    model: '', family: '', downloadPolicy: 'ask', systemPrompt: '',
    temperature: 0.7, topP: 0.9, topK: 40, minP: 0, maxTokens: 1024,
    presencePenalty: 0, frequencyPenalty: 0, repeatPenalty: 1.1, seed: null, stop: [],
    effort: null, speed: 'standard',
};

const KEY = 'uac:ai-settings';

interface Store {
    get(): AISettings;
    set(patch: Partial<AISettings>): void;
    subscribe(listener: () => void): () => void;
}

const stores = new WeakMap<AIEngine, Store>();

function load(): Partial<AISettings> {
    if (!allowsStorage('preferences')) return {};
    try {
        return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Partial<AISettings>;
    } catch {
        return {};
    }
}

/** One settings store per engine, shared by every hook and component using that engine. */
export function settingsStore(engine: AIEngine, initial: Partial<AISettings> = {}): Store {
    let store = stores.get(engine);
    if (store) return store;
    let value: AISettings = { ...defaultSettings, ...initial, ...load() };
    const listeners = new Set<() => void>();
    store = {
        get: () => value,
        set: patch => {
            value = { ...value, ...patch };
            if (patch.downloadPolicy) engine.setDownloadPolicy(patch.downloadPolicy);
            if (allowsStorage('preferences')) {
                try { globalThis.localStorage?.setItem(KEY, JSON.stringify(value)); } catch { /* storage blocked */ }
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
export function toGenerateOptions(s: AISettings): Omit<GenerateOptions, 'messages' | 'signal'> {
    return {
        temperature: s.temperature, topP: s.topP, topK: s.topK, minP: s.minP || undefined,
        maxTokens: s.maxTokens > 0 ? s.maxTokens : undefined,
        presencePenalty: s.presencePenalty, frequencyPenalty: s.frequencyPenalty, repeatPenalty: s.repeatPenalty,
        seed: s.seed ?? undefined, stop: s.stop.length ? s.stop : undefined,
        systemPrompt: s.systemPrompt || undefined,
        effort: s.effort ?? undefined, speed: s.speed === 'fast' ? 'fast' : undefined,
    };
}

export interface AISettingsHandle {
    settings: AISettings;
    /** Change any settings. Generation settings apply to the next request; model / family apply on `applyModel()`. */
    set(patch: Partial<AISettings>): void;
    /** Back to the defaults. */
    reset(): void;
    /** Ready-made options for `generate()` / `generateStream()` / `useChat({ generateOptions })`. */
    generateOptions: Omit<GenerateOptions, 'messages' | 'signal'>;
    /** Load "this device" with the chosen model / family (asks before a download, per `downloadPolicy`). */
    applyModel(): Promise<void>;
}

/**
 * Every engine option in one place, shared by all components on the same engine: `useChat` and
 * `<ChatWindow>` use these generation settings unless given their own. Saved in the browser only if the
 * user allowed "preferences" (see `<PrivacyNotice>`).
 *
 *   const { settings, set } = useAISettings();
 *   <input type="range" value={settings.temperature} onChange={e => set({ temperature: +e.target.value })} />
 */
export function useAISettings(initial?: Partial<AISettings>): AISettingsHandle {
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
