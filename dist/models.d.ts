import type { AcpConfigOption, ApiModel, FinishInfo, UsageTotals } from '@ultimate-ai-connector/core';
export interface Models {
    /** What the current source can use: the key's or account's models from the provider, the device catalog, or the agent's own list. */
    models: ApiModel[];
    /** The model in use, when the source names one (none on the device means "Auto"). */
    current?: string;
    /** The model the engine loaded, e.g. what "Auto" chose on the device. */
    loadedName?: string;
    loading: boolean;
    error: Error | null;
    refresh(): Promise<void>;
    /** Use another model of the same source (loaded on the next request). */
    select(model: string): Promise<void>;
}
/** The models of the current source, for a model picker, and a way to switch between them. */
export declare function useModels(): Models;
export interface AgentSettings {
    /** The connected agent's own settings (mode, model, reasoning level…), ACP `configOptions`. */
    options: AcpConfigOption[];
    error: Error | null;
    set(id: string, value: string | boolean): Promise<void>;
    refresh(): Promise<void>;
}
/** The settings a connected agent offers, and a way to change them. Empty for other sources. */
export declare function useAgentSettings(): AgentSettings;
export interface Usage {
    /** Every request so far, added up (estimates where the engine reports no counts). */
    totals: UsageTotals | undefined;
    /** How the last request finished: stop reason, tokens, context fill. */
    lastTurn: FinishInfo | undefined;
    /** Tokens in the context after the last turn. */
    usedTokens: number | undefined;
    /** The model's context window, when known. */
    contextWindow: number | undefined;
    /** usedTokens / contextWindow (0…1), when both are known. */
    fraction: number | undefined;
}
/** Token use and how full the context is, updated after every request. */
export declare function useUsage(): Usage;
