import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { describeSource } from '@ultimate-ai-connector/core';
import { useLabels } from '../context.js';
import { useAIState } from '../hooks.js';
/** One line: the source, its status (with a progress bar while loading) and, once ready, the model. */
export function ModelStatus({ className, details = true }) {
    const labels = useLabels();
    const state = useAIState();
    const percent = state.progress ? Math.round(state.progress.progress * 100) : undefined;
    const config = state.config;
    const who = state.account?.email ?? state.account?.name;
    return (_jsxs("div", { className: `uac-status uac-status--${state.status} ${className ?? ''}`.trim(), role: "status", "aria-live": "polite", children: [_jsx("span", { className: "uac-status__dot", "aria-hidden": "true" }), _jsxs("span", { className: "uac-status__source", children: [describeSource(state.source), who ? ` · ${who}` : ''] }), _jsx("span", { className: "uac-status__text", children: labels[state.status] }), state.status === 'loading' && percent !== undefined ? (_jsx("span", { className: "uac-progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent, title: state.progress?.text, children: _jsx("span", { className: "uac-progress__bar", style: { width: `${percent}%` } }) })) : null, details && state.status === 'ready' && config ? (_jsxs("span", { className: "uac-muted", children: [config.model.name, config.model.size !== 'remote' ? ` · ${config.tierName} · ${config.engine}` : ''] })) : null, state.error && state.status === 'error' ? _jsx("span", { className: "uac-error", children: state.error.message }) : null] }));
}
//# sourceMappingURL=ModelStatus.js.map