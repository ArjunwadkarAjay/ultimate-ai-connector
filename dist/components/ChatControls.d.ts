import { type ReasoningEffort } from '@ultimate-ai-connector/core';
import { type Labels } from '../labels.js';
/** The per-request settings the controls change; pass them as `generateOptions`. */
export interface ChatSettings {
    effort?: ReasoningEffort;
    speed?: 'standard' | 'fast';
    /** Creativity (sampling temperature), 0–2. */
    temperature?: number;
    /** Longest reply in tokens; 0 = no limit. */
    maxTokens?: number;
}
export interface ChatControlsLabels {
    model: string;
    modelAuto: string;
    effort: string;
    effortDefault: string;
    speed: string;
    standard: string;
    fast: string;
    context: string;
    tokens: string;
    estimated: string;
    efforts: Record<ReasoningEffort, string>;
    options: string;
    temperature: string;
    maxTokens: string;
    noLimit: string;
    lengthShort: string;
    lengthMedium: string;
    lengthLong: string;
    device: string;
    contextSize: string;
    contextSizeHint: string;
    kvCache: string;
    kvCacheHint: string;
    kvCacheFixed: string;
    reloadHint: string;
    auto: string;
}
/** The controls' texts from the component labels (so `<AIProvider locale>` translates them). */
export declare function chatControlsLabels(l: Labels): ChatControlsLabels;
export declare const defaultChatControlsLabels: ChatControlsLabels;
export interface ChatControlsProps {
    value: ChatSettings;
    onChange(next: ChatSettings): void;
    className?: string;
    /** Show the model picker (default true). */
    model?: boolean;
    /** Show effort and speed for keys and accounts (default true). */
    reasoning?: boolean;
    /** Show the Options panel: creativity and reply length, and context size and KV cache on the device (default true). */
    options?: boolean;
    /** Show the connected agent's own settings (mode, reasoning level…) (default true). */
    agentSettings?: boolean;
    /** Show how full the context is (default true). */
    usage?: boolean;
    labels?: Partial<ChatControlsLabels>;
}
/**
 * The controls a chat shows next to its input, as chat apps do: the model (with "Auto" on the
 * device), reasoning effort and speed for keys and accounts, an Options panel (creativity, reply
 * length, and the on-device model's context size and KV cache), a connected agent's own settings,
 * and how full the context is. Each control appears only where the current source supports it.
 */
export declare function ChatControls({ value, onChange, className, model, reasoning, options, agentSettings, usage, labels: custom }: ChatControlsProps): import("react").JSX.Element;
