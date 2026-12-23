import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createContext, useContext } from 'react';
import { DownloadConsent } from './components/DownloadConsent.js';
import { defaultLabels } from './labels.js';
import { labelsFor } from './translations.js';
const AIContext = createContext(null);
/** Makes `engine` available to the hooks and components below it. */
export function AIProvider({ engine, locale = 'en', labels, consent = true, children }) {
    const value = { engine, labels: labels ? { ...labelsFor(locale), ...labels } : labelsFor(locale) };
    return (_jsxs(AIContext.Provider, { value: value, children: [children, consent ? _jsx(DownloadConsent, {}) : null] }));
}
/** The engine from the nearest `<AIProvider>`. */
export function useAI() {
    return useAIContext().engine;
}
/** The component texts in use. */
export function useLabels() {
    return useAIContext().labels;
}
/** The texts of the nearest <AIProvider>, or the English ones outside one (for components that need no engine). */
export function useOptionalLabels() {
    return useContext(AIContext)?.labels ?? defaultLabels;
}
function useAIContext() {
    const value = useContext(AIContext);
    if (!value)
        throw new Error('ultimate-ai-connector hooks need an <AIProvider engine={…}> above them.');
    return value;
}
//# sourceMappingURL=context.js.map