import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAI } from './context.js';
import { useAIState } from './hooks.js';
const sourceKey = (source) => JSON.stringify({ ...source, apiKey: undefined });
/** The models of the current source, for a model picker, and a way to switch between them. */
export function useModels() {
    const engine = useAI();
    const state = useAIState();
    const [models, setModels] = useState([]);
    const [agentModel, setAgentModel] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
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
            }
            else {
                setModels(await engine.listModels());
            }
        }
        catch (caught) {
            setModels([]);
            setError(caught instanceof Error ? caught : new Error(String(caught)));
        }
        finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [engine, key, ready]);
    useEffect(() => {
        void refresh();
    }, [refresh]);
    const select = useCallback(async (model) => {
        if (source.kind === 'agent') {
            if (!agentModel)
                throw new Error('This agent offers no model choice.');
            await engine.setAgentConfigOption(agentModel.id, model);
            setAgentModel({ ...agentModel, current: model });
            return;
        }
        if (source.kind === 'browser')
            return;
        // An empty choice on the device is "Auto": the router picks the model that fits.
        await engine.use({ ...source, model: model || undefined }, { load: false });
    }, [engine, source, agentModel]);
    const current = source.kind === 'agent' ? agentModel?.current : 'model' in source ? source.model : undefined;
    const loadedName = state.config?.model.name;
    return { models, current, loadedName, loading, error, refresh, select };
}
/** The settings a connected agent offers, and a way to change them. Empty for other sources. */
export function useAgentSettings() {
    const engine = useAI();
    const state = useAIState();
    const [options, setOptions] = useState([]);
    const [error, setError] = useState(null);
    const active = state.source.kind === 'agent' && state.status === 'ready';
    const refresh = useCallback(async () => {
        if (!active) {
            setOptions([]);
            return;
        }
        try {
            setOptions(await engine.getAgentConfigOptions());
            setError(null);
        }
        catch (caught) {
            setError(caught instanceof Error ? caught : new Error(String(caught)));
        }
    }, [engine, active]);
    useEffect(() => {
        void refresh();
    }, [refresh]);
    const set = useCallback(async (id, value) => {
        try {
            setOptions(await engine.setAgentConfigOption(id, value));
            setError(null);
        }
        catch (caught) {
            setError(caught instanceof Error ? caught : new Error(String(caught)));
        }
    }, [engine]);
    return { options, error, set, refresh };
}
/** Token use and how full the context is, updated after every request. */
export function useUsage() {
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
//# sourceMappingURL=models.js.map