import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
import { useState } from 'react';
import { useAI, useLabels } from '../context.js';
import { useAIState, useSources } from '../hooks.js';
import { formatSize } from '../labels.js';
import { ApiKeyForm } from './ApiKeyForm.js';
import { AccountSwitcher } from './AccountSwitcher.js';
import { AgentConnect } from './AgentConnect.js';
const ALL = ['device', 'browser', 'key', 'account', 'agent'];
/**
 * Lets the user choose where the AI runs: a model on this device, the browser's built-in AI, their
 * API key, their AI account (several per provider) or the agent on their computer.
 */
export function SourcePicker({ className, kinds = ALL, keyForm, accountProviders, onChange }) {
    const engine = useAI();
    const labels = useLabels();
    const state = useAIState();
    const { sources } = useSources();
    const [tab, setTab] = useState(kinds.includes(state.source.kind) ? state.source.kind : kinds[0]);
    const [error, setError] = useState('');
    const choose = async (kind) => {
        setError('');
        try {
            await engine.use({ kind });
            onChange?.(kind);
        }
        catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
        }
    };
    const active = (kind) => state.source.kind === kind && state.status !== 'idle' && state.status !== 'error';
    const download = sources?.device.download;
    return (_jsxs("div", { className: `uac-picker ${className ?? ''}`.trim(), children: [_jsx("div", { className: "uac-tabs", role: "tablist", children: kinds.map(kind => (_jsxs("button", { type: "button", role: "tab", id: `uac-tab-${kind}`, "aria-selected": tab === kind, "aria-controls": `uac-panel-${kind}`, className: `uac-tab${tab === kind ? ' uac-tab--selected' : ''}`, onClick: () => setTab(kind), children: [labels[kind], state.source.kind === kind ? ' •' : ''] }, kind))) }), _jsxs("div", { className: "uac-panel", role: "tabpanel", id: `uac-panel-${tab}`, "aria-labelledby": `uac-tab-${tab}`, children: [tab === 'device' ? (_jsxs("div", { children: [_jsx("p", { className: "uac-muted", children: labels.deviceHint }), !sources ? _jsx("p", { className: "uac-muted", children: labels.checking }) : sources.device.available ? (_jsxs("p", { children: [_jsx("strong", { children: download?.modelName }), _jsxs("span", { className: "uac-muted", children: [" \u00B7 ", download?.cached ? labels.alreadyDownloaded : `${formatSize(download?.downloadMB ?? 0)} ${labels.download}`, " \u00B7 ", sources.device.tierName] })] })) : _jsxs("p", { className: "uac-error", children: [labels.notAvailable, ": ", sources.device.reason] }), _jsx("button", { type: "button", className: "uac-button uac-button--primary", disabled: active('device') || sources?.device.available === false, onClick: () => void choose('device'), children: active('device') ? labels.inUse : labels.useThis })] })) : null, tab === 'browser' ? (_jsxs("div", { children: [_jsx("p", { className: "uac-muted", children: labels.browserHint }), sources && !sources.browser.available ? _jsxs("p", { className: "uac-error", children: [labels.notAvailable, ": ", sources.browser.reason] }) : null, _jsx("button", { type: "button", className: "uac-button uac-button--primary", disabled: active('browser') || !sources?.browser.available, onClick: () => void choose('browser'), children: active('browser') ? labels.inUse : labels.useThis })] })) : null, tab === 'key' ? _jsx(ApiKeyForm, { ...keyForm, onConnected: () => {
                            keyForm?.onConnected?.();
                            onChange?.('key');
                        } }) : null, tab === 'account' ? _jsx(AccountSwitcher, { providers: accountProviders ?? sources?.accountProviders.map(p => p.name) }) : null, tab === 'agent' ? _jsx(AgentConnect, { onConnected: () => onChange?.('agent') }) : null, error ? _jsx("p", { className: "uac-error", role: "alert", children: error }) : null] })] }));
}
//# sourceMappingURL=SourcePicker.js.map