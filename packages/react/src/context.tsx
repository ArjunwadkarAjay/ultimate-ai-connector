import { createContext, useContext, type ReactNode } from 'react';
import type { SmartModeEngine } from '@ultimate-ai-connector/core';
import { DownloadConsent } from './components/DownloadConsent.js';
import { defaultLabels, type Labels } from './labels.js';
import { labelsFor } from './translations.js';

/** The engine the hooks and components use: `new UltimateAIConnector()` from `@ultimate-ai-connector/sdk` (or BrowserEngine). */
export type AIEngine = SmartModeEngine;

interface AIContextValue {
    engine: AIEngine;
    labels: Labels;
}

const AIContext = createContext<AIContextValue | null>(null);

export interface AIProviderProps {
    /** One engine for the app, created once (outside the component or with useState / useMemo). */
    engine: AIEngine;
    /** Language of the built-in texts: en, es, fr, de, hi, mr, ja or zh (default en). */
    locale?: string;
    /** Replace any of the components' texts (wording, other languages). Applied over `locale`. */
    labels?: Partial<Labels>;
    /**
     * Show the built-in download question when a model needs consent (default true). Pass false when
     * you render `<DownloadConsent />` yourself or answer with `onDownloadRequest`.
     */
    consent?: boolean;
    children?: ReactNode;
}

/** Makes `engine` available to the hooks and components below it. */
export function AIProvider({ engine, locale = 'en', labels, consent = true, children }: AIProviderProps) {
    const value: AIContextValue = { engine, labels: labels ? { ...labelsFor(locale), ...labels } : labelsFor(locale) };
    return (
        <AIContext.Provider value={value}>
            {children}
            {consent ? <DownloadConsent /> : null}
        </AIContext.Provider>
    );
}

/** The engine from the nearest `<AIProvider>`. */
export function useAI(): AIEngine {
    return useAIContext().engine;
}

/** The component texts in use. */
export function useLabels(): Labels {
    return useAIContext().labels;
}

/** The texts of the nearest <AIProvider>, or the English ones outside one (for components that need no engine). */
export function useOptionalLabels(): Labels {
    return useContext(AIContext)?.labels ?? defaultLabels;
}

function useAIContext(): AIContextValue {
    const value = useContext(AIContext);
    if (!value) throw new Error('ultimate-ai-connector hooks need an <AIProvider engine={…}> above them.');
    return value;
}
