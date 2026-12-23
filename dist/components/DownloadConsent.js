import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { ModelStorage } from '@ultimate-ai-connector/core';
import { useAI, useLabels } from '../context.js';
import { useAIState } from '../hooks.js';
import { format, formatSize } from '../labels.js';
/**
 * Asks the user before a model is downloaded (downloadPolicy 'ask'). Renders nothing until a
 * download is waiting. `<AIProvider>` shows one by default.
 */
export function DownloadConsent({ className, inline = false }) {
    const engine = useAI();
    const labels = useLabels();
    const { download } = useAIState();
    const [remember, setRemember] = useState(false);
    const [keep, setKeep] = useState(true);
    if (!download || !engine.getPendingDownload())
        return null;
    const body = (_jsxs("div", { className: `uac-consent ${className ?? ''}`.trim(), role: "dialog", "aria-modal": !inline, "aria-labelledby": "uac-consent-title", children: [_jsx("h2", { id: "uac-consent-title", className: "uac-consent__title", children: labels.consentTitle }), _jsx("p", { children: format(labels.consentBody, { model: download.modelName, size: formatSize(download.downloadMB) }) }), download.license ? _jsx("p", { className: "uac-muted", children: format(labels.consentLicense, { license: download.license }) }) : null, _jsxs("label", { className: "uac-check", title: labels.consentKeepHint, children: [_jsx("input", { type: "checkbox", checked: keep, onChange: event => setKeep(event.target.checked) }), labels.consentKeep] }), _jsxs("label", { className: "uac-check", children: [_jsx("input", { type: "checkbox", checked: remember, onChange: event => setRemember(event.target.checked) }), labels.consentRemember] }), _jsxs("div", { className: "uac-actions", children: [_jsx("button", { type: "button", className: "uac-button", onClick: () => engine.declineDownload(), children: labels.consentDecline }), _jsx("button", { type: "button", className: "uac-button uac-button--primary", autoFocus: true, onClick: () => {
                            // Asked inside the click so browsers that prompt for it (Firefox) allow it.
                            if (keep)
                                void new ModelStorage().requestPersistence(true).catch(() => undefined);
                            void engine.approveDownload({ remember });
                        }, children: labels.consentAllow })] })] }));
    return inline ? body : _jsx("div", { className: "uac-overlay", children: body });
}
//# sourceMappingURL=DownloadConsent.js.map