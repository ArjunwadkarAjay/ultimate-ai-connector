import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { BRIDGE_COMMAND, pairingCodeFromLocation } from '@ultimate-ai-connector/core';
import { useAI, useLabels } from '../context.js';
import { useLocalBridge } from '../hooks.js';
/**
 * Use the AI agent on the user's computer (OpenCode, Claude Code, Codex…): shows the command that
 * starts the bridge, takes the pairing code it prints, and lists the agents it offers.
 */
export function AgentConnect({ className, bridgeUrl, origin, command: customCommand, onConnected }) {
    const engine = useAI();
    const labels = useLabels();
    const [code, setCode] = useState(() => pairingCodeFromLocation() ?? '');
    const [submitted, setSubmitted] = useState(code);
    const [copied, setCopied] = useState(false);
    const [error, setError] = useState('');
    const { status, refresh } = useLocalBridge({ bridgeUrl, pairingCode: submitted });
    const site = origin ?? globalThis.location?.origin ?? 'https://your.site';
    const command = customCommand ?? `${BRIDGE_COMMAND} --allow-origin ${site}`;
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(command);
            setCopied(true);
        }
        catch {
            setCopied(false);
        }
    };
    const connect = async (name) => {
        setError('');
        try {
            await engine.use({ kind: 'agent', name, pairingCode: submitted, ...(bridgeUrl ? { bridgeUrl } : {}) });
            onConnected?.(name);
        }
        catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
        }
    };
    return (_jsxs("div", { className: `uac-agent ${className ?? ''}`.trim(), children: [_jsx("p", { children: labels.bridgeStart }), _jsxs("div", { className: "uac-command", children: [_jsx("code", { children: command }), _jsx("button", { type: "button", className: "uac-button uac-button--quiet", onClick: () => void copy(), children: copied ? labels.copied : labels.copy })] }), _jsxs("form", { className: "uac-actions", onSubmit: event => {
                    event.preventDefault();
                    setSubmitted(code.trim());
                }, children: [_jsx("input", { "aria-label": labels.pairingCode, placeholder: labels.pairingCode, value: code, onChange: event => setCode(event.target.value) }), _jsx("button", { type: "submit", className: "uac-button", children: labels.pair }), _jsx("button", { type: "button", className: "uac-button uac-button--quiet", onClick: () => void refresh(), children: labels.refresh })] }), status === null ? _jsx("p", { className: "uac-muted", children: labels.checking }) : status.paired ? (status.agents.length === 0 ? _jsx("p", { className: "uac-muted", children: labels.noAgents }) : (_jsx("ul", { className: "uac-list", children: status.agents.map(agent => (_jsxs("li", { className: "uac-list__item", children: [_jsx("span", { children: agent.displayName }), _jsx("button", { type: "button", className: "uac-button", onClick: () => void connect(agent.name), children: labels.useThis })] }, agent.name))) }))) : _jsx("p", { className: "uac-muted", children: status.reason }), error ? _jsx("p", { className: "uac-error", role: "alert", children: error }) : null] }));
}
//# sourceMappingURL=AgentConnect.js.map