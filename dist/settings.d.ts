import type { DownloadPolicy, GenerateOptions, ReasoningEffort } from '@ultimate-ai-connector/core';
import { type AIEngine } from './context.js';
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
export declare const defaultSettings: AISettings;
interface Store {
    get(): AISettings;
    set(patch: Partial<AISettings>): void;
    subscribe(listener: () => void): () => void;
}
/** One settings store per engine, shared by every hook and component using that engine. */
export declare function settingsStore(engine: AIEngine, initial?: Partial<AISettings>): Store;
/** The settings as options for `generate()` / `generateStream()`. */
export declare function toGenerateOptions(s: AISettings): Omit<GenerateOptions, 'messages' | 'signal'>;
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
export declare function useAISettings(initial?: Partial<AISettings>): AISettingsHandle;
export {};
