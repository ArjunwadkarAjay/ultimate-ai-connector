import { useEffect, useId, useState, type FormEvent } from 'react';
import { KEY_PROVIDERS, listApiModels, type ApiModel, type ApiProvider } from '@ultimate-ai-connector/core';
import { useAI, useLabels } from '../context.js';

export interface ApiKeyFormProps {
    className?: string;
    /** Providers to offer. Default: every supported provider. */
    providers?: ApiProvider[];
    defaultProvider?: ApiProvider;
    /** Send a one-token request after connecting, so a wrong key shows up now (default true). */
    test?: boolean;
    /**
     * Offer to keep the key in this site's localStorage (default false). Only enable this when your
     * site has no third-party scripts that could read it.
     */
    allowRemember?: boolean;
    onConnected?: () => void;
    /** Suggest the provider's models in the model field once a key is entered (default true). */
    suggestModels?: boolean;
}

const NAMES: Record<string, string> = {
    openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google Gemini', grok: 'xAI Grok',
    'openai-compatible': 'OpenAI-compatible server', 'anthropic-compatible': 'Anthropic-compatible server', 'openai-responses': 'OpenAI Responses API', custom: 'Custom server',
};

const keyStorageKey = (provider: string) => `uac:key:${provider}`;

function savedKey(provider: string): string {
    try {
        return globalThis.localStorage?.getItem(keyStorageKey(provider)) ?? '';
    } catch {
        return '';
    }
}

/** "Bring your own key": provider, key, optional model and server URL; switches the engine to it. */
export function ApiKeyForm({ className, providers = KEY_PROVIDERS, defaultProvider, test = true, allowRemember = false, onConnected, suggestModels = true }: ApiKeyFormProps) {
    const engine = useAI();
    const labels = useLabels();
    const current = engine.getSource();
    const [provider, setProvider] = useState<ApiProvider>(defaultProvider ?? (current.kind === 'key' ? current.provider : providers[0]));
    const [apiKey, setApiKey] = useState(() => (allowRemember ? savedKey(provider) : ''));
    const [model, setModel] = useState(current.kind === 'key' ? current.model ?? '' : '');
    const [baseUrl, setBaseUrl] = useState(current.kind === 'key' ? current.baseUrl ?? '' : '');
    const [remember, setRemember] = useState(() => allowRemember && Boolean(savedKey(provider)));
    const [status, setStatus] = useState<'idle' | 'busy' | 'ok' | 'error'>('idle');
    const [error, setError] = useState('');
    const needsUrl = /compatible|custom/.test(provider);
    const listId = useId();
    const [suggestions, setSuggestions] = useState<ApiModel[]>([]);

    // The provider's own model list, once there is a key (or a server URL) to ask with.
    useEffect(() => {
        setSuggestions([]);
        if (!suggestModels || (!apiKey && !(needsUrl && baseUrl))) return;
        const controller = new AbortController();
        const timer = setTimeout(() => {
            listApiModels({ provider, apiKey: apiKey || undefined, baseUrl: baseUrl || undefined }, { signal: controller.signal })
                .then(setSuggestions)
                .catch(() => undefined); // no list (or a wrong key): the field stays free text
        }, 500);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [suggestModels, provider, apiKey, baseUrl, needsUrl]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setStatus('busy');
        setError('');
        try {
            await engine.use({ kind: 'key', provider, apiKey: apiKey || undefined, model: model || undefined, baseUrl: baseUrl || undefined });
            if (test) await engine.generate('Reply with OK.', { maxTokens: 1 });
            try {
                if (allowRemember && remember) globalThis.localStorage?.setItem(keyStorageKey(provider), apiKey);
                else globalThis.localStorage?.removeItem(keyStorageKey(provider));
            } catch {
                // localStorage blocked: the key is used for this page only.
            }
            setStatus('ok');
            onConnected?.();
        } catch (caught) {
            setStatus('error');
            setError(caught instanceof Error ? caught.message : String(caught));
        }
    };

    return (
        <form className={`uac-form ${className ?? ''}`.trim()} onSubmit={submit}>
            <label className="uac-field">
                <span>{labels.provider}</span>
                <select value={provider} onChange={event => {
                    const next = event.target.value as ApiProvider;
                    setProvider(next);
                    if (allowRemember) setApiKey(savedKey(next));
                }}>
                    {providers.map(p => <option key={p} value={p}>{NAMES[p] ?? p}</option>)}
                </select>
            </label>
            <label className="uac-field">
                <span>{labels.apiKey}</span>
                <input type="password" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} required={!needsUrl} />
            </label>
            {needsUrl ? (
                <label className="uac-field">
                    <span>{labels.baseUrl}</span>
                    <input type="url" value={baseUrl} placeholder="http://localhost:11434/v1" onChange={event => setBaseUrl(event.target.value)} required />
                </label>
            ) : null}
            <label className="uac-field">
                <span>{labels.model}</span>
                <input value={model} placeholder={labels.modelPlaceholder} list={suggestions.length ? listId : undefined} onChange={event => setModel(event.target.value)} />
                {suggestions.length ? (
                    <datalist id={listId}>
                        {suggestions.map(m => <option key={m.id} value={m.id}>{m.name !== m.id ? m.name : null}</option>)}
                    </datalist>
                ) : null}
            </label>
            {allowRemember ? (
                <label className="uac-check">
                    <input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} />
                    {labels.rememberKey}
                </label>
            ) : null}
            <p className="uac-muted">{labels.keyHint}</p>
            <div className="uac-actions">
                <button type="submit" className="uac-button uac-button--primary" disabled={status === 'busy'}>
                    {status === 'busy' ? labels.connecting : labels.connect}
                </button>
                {status === 'ok' ? <span className="uac-ok">{labels.connected}</span> : null}
            </div>
            {status === 'error' ? <p className="uac-error" role="alert">{error}</p> : null}
        </form>
    );
}
