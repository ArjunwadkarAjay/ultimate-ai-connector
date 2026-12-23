import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { useOptionalLabels } from '../context.js';
import { labelsFor } from '../translations.js';
import { getPrivacyChoice, onPrivacyChange, setPrivacyChoice } from '../privacy.js';
/**
 * The notice about what this site keeps in the browser, shown until the user chooses: accept all,
 * only what is necessary, or pick per category. Works without <AIProvider> (English texts, or the
 * provider's language when inside one).
 */
export function PrivacyNotice({ className, history = true, policyUrl, open, onClose, onChange, locale }) {
    const provided = useOptionalLabels();
    const labels = locale ? labelsFor(locale) : provided;
    const [choice, setChoice] = useState(getPrivacyChoice);
    const [custom, setCustom] = useState(false);
    const [prefs, setPrefs] = useState(choice?.preferences ?? true);
    const [hist, setHist] = useState(choice?.history ?? history);
    useEffect(() => onPrivacyChange(setChoice), []);
    useEffect(() => { if (open)
        setCustom(true); }, [open]);
    if (choice && !open)
        return null;
    const save = (preferences, keepHistory) => {
        const value = setPrivacyChoice({ preferences, history: history && keepHistory });
        setChoice(value);
        setCustom(false);
        onChange?.(value);
        onClose?.();
    };
    const row = (title, text, control) => (_jsxs("div", { className: "uac-privacy__row", children: [_jsxs("span", { children: [_jsx("strong", { children: title }), _jsx("span", { className: "uac-muted", children: text })] }), control] }));
    const toggle = (checked, set, label) => (_jsx("input", { type: "checkbox", role: "switch", className: "uac-switch", checked: checked, "aria-label": label, onChange: e => set(e.target.checked) }));
    return (_jsxs("section", { className: `uac-privacy ${className ?? ''}`.trim(), role: "dialog", "aria-modal": "false", "aria-labelledby": "uac-privacy-title", "data-testid": "privacy-notice", children: [_jsx("h2", { id: "uac-privacy-title", className: "uac-privacy__title", children: labels.privacyTitle }), _jsxs("p", { className: "uac-privacy__body", children: [labels.privacyBody, ' ', policyUrl ? _jsx("a", { href: policyUrl, target: "_blank", rel: "noreferrer", children: labels.privacyPolicy }) : null] }), custom ? (_jsxs("div", { className: "uac-privacy__choices", children: [row(labels.privacyNecessary, labels.privacyNecessaryHint, _jsx("span", { className: "uac-privacy__always", children: labels.privacyAlwaysOn })), row(labels.privacyPreferences, labels.privacyPreferencesHint, toggle(prefs, setPrefs, labels.privacyPreferences)), history ? row(labels.privacyHistory, labels.privacyHistoryHint, toggle(hist, setHist, labels.privacyHistory)) : null] })) : null, _jsxs("div", { className: "uac-actions uac-privacy__actions", children: [custom
                        ? _jsx("button", { type: "button", className: "uac-button", onClick: () => save(prefs, hist), children: labels.privacySave })
                        : _jsx("button", { type: "button", className: "uac-button uac-button--quiet", onClick: () => setCustom(true), children: labels.privacyCustomize }), _jsx("button", { type: "button", className: "uac-button", onClick: () => save(false, false), children: labels.privacyNecessaryOnly }), _jsx("button", { type: "button", className: "uac-button uac-button--primary", onClick: () => save(true, true), children: labels.privacyAcceptAll })] })] }));
}
//# sourceMappingURL=PrivacyNotice.js.map