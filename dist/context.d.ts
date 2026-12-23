import { type ReactNode } from 'react';
import type { SmartModeEngine } from '@ultimate-ai-connector/core';
import { type Labels } from './labels.js';
/** The engine the hooks and components use: `new UltimateAIConnector()` from `@ultimate-ai-connector/sdk` (or BrowserEngine). */
export type AIEngine = SmartModeEngine;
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
export declare function AIProvider({ engine, locale, labels, consent, children }: AIProviderProps): import("react").JSX.Element;
/** The engine from the nearest `<AIProvider>`. */
export declare function useAI(): AIEngine;
/** The component texts in use. */
export declare function useLabels(): Labels;
/** The texts of the nearest <AIProvider>, or the English ones outside one (for components that need no engine). */
export declare function useOptionalLabels(): Labels;
