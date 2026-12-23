import { type Labels } from './labels.js';
/** Languages with built-in texts. Any text not translated falls back to English. */
export declare const LOCALES: readonly ["en", "es", "fr", "de", "hi", "mr", "ja", "zh"];
export type Locale = (typeof LOCALES)[number];
/** All texts for a language (English for anything not translated). Unknown codes like "fr-CA" use their base language. */
export declare function labelsFor(locale: string): Labels;
