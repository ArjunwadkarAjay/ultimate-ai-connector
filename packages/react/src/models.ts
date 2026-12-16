import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AcpConfigOption, AISource, ApiModel, FinishInfo, UsageTotals } from '@ultimate-ai-connector/core';
import { useAI } from './context.js';
import { useAIState } from './hooks.js';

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

const sourceKey = (source: AISource) => JSON.stringify({ ...source, apiKey: undefined });

/** The models of the current source, for a model picker, and a way to switch between them. */
export function useModels(): Models {
    const engine = useAI();
    const state = useAIState();
    const [models, setModels] = useState<ApiModel[]>([]);
    const [agentModel, setAgentModel] = useState<{ id: string; current?: string } | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);
    const source = state.source;
    const key = sourceKey(source);
    // An agent lists its models once connected; the other sources can list before loading.
    const ready = source.kind !== 'agent' || state.status === 'ready';

    const refresh = useCallback(async () => {
        if (!ready || source.kind === 'browser') {
            setModels([]);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            if (source.kind === 'agent') {
                const option = (await engine.getAgentConfigOptions()).find(item => item.category === 'model' || item.id === 'model');
                setAgentModel(option ? { id: option.id, current: typeof option.currentValue === 'string' ? option.currentValue : undefined } : null);
                setModels(option?.options?.map(choice => ({ id: choice.value, name: choice.name })) ?? []);
            } else {
                setModels(await engine.listModels());
            }
        } catch (caught) {
            setModels([]);
            setError(caught instanceof Error ? caught : new Error(String(caught)));
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [engine, key, ready]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const select = useCallback(async (model: string) => {
        if (source.kind === 'agent') {
            if (!agentModel) throw new Error('This agent offers no model choice.');
            await engine.setAgentConfigOption(agentModel.id, model);
            setAgentModel({ ...agentModel, current: model });
            return;
        }
        if (source.kind === 'browser') return;
        // An empty choice on the device is "Auto": the router picks the model that fits.
        await engine.use({ ...source, model: model || undefined } as AISource, { load: false });
    }, [engine, source, agentModel]);

    const current = source.kind === 'agent' ? agentModel?.current : 'model' in source ? source.model : undefined;
    const loadedName = state.config?.model.name;
    return { models, current, loadedName, loading, error, refresh, select };
}

export interface AgentSettings {
    /** The connected agent's own settings (mode, model, reasoning level…), ACP `configOptions`. */
    options: AcpConfigOption[];
    error: Error | null;
    set(id: string, value: string | boolean): Promise<void>;
    refresh(): Promise<void>;
}

/** The settings a connected agent offers, and a way to change them. Empty for other sources. */
export function useAgentSettings(): AgentSettings {
    const engine = useAI();
    const state = useAIState();
    const [options, setOptions] = useState<AcpConfigOption[]>([]);
    const [error, setError] = useState<Error | null>(null);
    const active = state.source.kind === 'agent' && state.status === 'ready';

    const refresh = useCallback(async () => {
        if (!active) {
            setOptions([]);
            return;
        }
        try {
            setOptions(await engine.getAgentConfigOptions());
            setError(null);
        } catch (caught) {
            setError(caught instanceof Error ? caught : new Error(String(caught)));
        }
    }, [engine, active]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const set = useCallback(async (id: string, value: string | boolean) => {
        try {
            setOptions(await engine.setAgentConfigOption(id, value));
            setError(null);
        } catch (caught) {
            setError(caught instanceof Error ? caught : new Error(String(caught)));
        }
    }, [engine]);

    return { options, error, set, refresh };
}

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
export function useUsage(): Usage {
    const engine = useAI();
    const state = useAIState();
    return useMemo(() => {
        const lastTurn = state.lastTurn;
        const usedTokens = lastTurn?.context?.usedTokens;
        const contextWindow = lastTurn?.context?.contextWindow ?? engine.getContextWindow();
        return {
            totals: state.usage,
            lastTurn,
            usedTokens,
            contextWindow,
            fraction: usedTokens !== undefined && contextWindow ? Math.min(1, usedTokens / contextWindow) : undefined,
        };
    }, [engine, state.usage, state.lastTurn, state.config]);
}
