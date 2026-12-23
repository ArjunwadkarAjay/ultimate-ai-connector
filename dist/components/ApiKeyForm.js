import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useId, useState } from 'react';
import { KEY_PROVIDERS, listApiModels } from '@ultimate-ai-connector/core';
import { useAI, useLabels } from '../context.js';
const NAMES = {
    openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google Gemini', grok: 'xAI Grok',
    'openai-compatible': 'OpenAI-compatible server', 'anthropic-compatible': 'Anthropic-compatible server', 'openai-responses': 'OpenAI Responses API', custom: 'Custom server',
};
const keyStorageKey = (provider) => `uac:key:${provider}`;
function savedKey(provider) {
    try {
        return globalThis.localStorage?.getItem(keyStorageKey(provider)) ?? '';
    }
    catch {
        return '';
    }
}
/** "Bring your own key": provider, key, optional model and server URL; switches the engine to it. */
export function ApiKeyForm({ className, providers = KEY_PROVIDERS, defaultProvider, test = true, allowRemember = false, onConnected, suggestModels = true }) {
    const engine = useAI();
    const labels = useLabels();
    const current = engine.getSource();
    const [provider, setProvider] = useState(defaultProvider ?? (current.kind === 'key' ? current.provider : providers[0]));
    const [apiKey, setApiKey] = useState(() => (allowRemember ? savedKey(provider) : ''));
    const [model, setModel] = useState(current.kind === 'key' ? current.model ?? '' : '');
    const [baseUrl, setBaseUrl] = useState(current.kind === 'key' ? current.baseUrl ?? '' : '');
    const [remember, setRemember] = useState(() => allowRemember && Boolean(savedKey(provider)));
    const [status, setStatus] = useState('idle');
    const [error, setError] = useState('');
    const needsUrl = /compatible|custom/.test(provider);
    const listId = useId();
    const [suggestions, setSuggestions] = useState([]);
    // The provider's own model list, once there is a key (or a server URL) to ask with.
    useEffect(() => {
        setSuggestions([]);
        if (!suggestModels || (!apiKey && !(needsUrl && baseUrl)))
            return;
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
    const submit = async (event) => {
        event.preventDefault();
        setStatus('busy');
        setError('');
        try {
            await engine.use({ kind: 'key', provider, apiKey: apiKey || undefined, model: model || undefined, baseUrl: baseUrl || undefined });
            if (test)
                await engine.generate('Reply with OK.', { maxTokens: 1 });
            try {
                if (allowRemember && remember)
                    globalThis.localStorage?.setItem(keyStorageKey(provider), apiKey);
                else
                    globalThis.localStorage?.removeItem(keyStorageKey(provider));
            }
            catch {
                // localStorage blocked: the key is used for this page only.
            }
            setStatus('ok');
            onConnected?.();
        }
        catch (caught) {
            setStatus('error');
            setError(caught instanceof Error ? caught.message : String(caught));
        }
    };
    return (_jsxs("form", { className: `uac-form ${className ?? ''}`.trim(), onSubmit: submit, children: [_jsxs("label", { className: "uac-field", children: [_jsx("span", { children: labels.provider }), _jsx("select", { value: provider, onChange: event => {
                            const next = event.target.value;
                            setProvider(next);
                            if (allowRemember)
                                setApiKey(savedKey(next));
                        }, children: providers.map(p => _jsx("option", { value: p, children: NAMES[p] ?? p }, p)) })] }), _jsxs("label", { className: "uac-field", children: [_jsx("span", { children: labels.apiKey }), _jsx("input", { type: "password", autoComplete: "off", value: apiKey, onChange: event => setApiKey(event.target.value), required: !needsUrl })] }), needsUrl ? (_jsxs("label", { className: "uac-field", children: [_jsx("span", { children: labels.baseUrl }), _jsx("input", { type: "url", value: baseUrl, placeholder: "http://localhost:11434/v1", onChange: event => setBaseUrl(event.target.value), required: true })] })) : null, _jsxs("label", { className: "uac-field", children: [_jsx("span", { children: labels.model }), _jsx("input", { value: model, placeholder: labels.modelPlaceholder, list: suggestions.length ? listId : undefined, onChange: event => setModel(event.target.value) }), suggestions.length ? (_jsx("datalist", { id: listId, children: suggestions.map(m => _jsx("option", { value: m.id, children: m.name !== m.id ? m.name : null }, m.id)) })) : null] }), allowRemember ? (_jsxs("label", { className: "uac-check", children: [_jsx("input", { type: "checkbox", checked: remember, onChange: event => setRemember(event.target.checked) }), labels.rememberKey] })) : null, _jsx("p", { className: "uac-muted", children: labels.keyHint }), _jsxs("div", { className: "uac-actions", children: [_jsx("button", { type: "submit", className: "uac-button uac-button--primary", disabled: status === 'busy', children: status === 'busy' ? labels.connecting : labels.connect }), status === 'ok' ? _jsx("span", { className: "uac-ok", children: labels.connected }) : null] }), status === 'error' ? _jsx("p", { className: "uac-error", role: "alert", children: error }) : null] }));
}
//# sourceMappingURL=ApiKeyForm.js.map