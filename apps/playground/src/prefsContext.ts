/**
 * Look and language of the playground: UI language (8), colour theme (6, teal by default) and
 * light / dark / system. Choices are saved in localStorage under the same `uac:` keys as the example apps,
 * so they carry over between apps on the same site. index.html applies them before first paint.
 */
import { createContext, useContext } from 'react';
import { allowsStorage } from '@ultimate-ai-connector/react';
export { DICT } from './dictionary';

export const LANGUAGES = [
  { code: 'en', label: 'English' }, { code: 'es', label: 'Español' }, { code: 'fr', label: 'Français' }, { code: 'de', label: 'Deutsch' },
  { code: 'hi', label: 'हिन्दी' }, { code: 'mr', label: 'मराठी' }, { code: 'ja', label: '日本語' }, { code: 'zh', label: '中文' },
] as const;
export const THEMES = ['teal', 'blue', 'green', 'amber', 'rose', 'slate'] as const;
export const MODES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export type Mode = (typeof MODES)[number];

/** Swatch colours for the theme picker (the same hues as the page accents). */
export const SWATCH: Record<Theme, string> = {
  teal: 'hsl(175 77% 30%)', blue: 'hsl(224 76% 52%)', green: 'hsl(142 70% 34%)',
  amber: 'hsl(36 92% 46%)', rose: 'hsl(336 78% 50%)', slate: 'hsl(215 19% 40%)',
};

export const read = (key: string) => { try { return localStorage.getItem(`uac:${key}`); } catch { return null; } };
/** Saved only once the user allowed "preferences" in the privacy notice (until then, they last for this visit). */
export const write = (key: string, value: string) => { if (!allowsStorage('preferences')) return; try { localStorage.setItem(`uac:${key}`, value); } catch { /* private mode */ } };
/** Save the current look after the user allows preferences. */
export function persistPrefs(values: Record<string, string>) { for (const [k, v] of Object.entries(values)) write(k, v); }
export const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T => (allowed as readonly string[]).includes(value ?? '') ? value as T : fallback;

export interface PrefsValue {
  lang: string; theme: Theme; mode: Mode;
  setLang(v: string): void; setTheme(v: Theme): void; setMode(v: Mode): void;
  /** Open the privacy notice again (from the shield button). */
  openPrivacy(): void;
  /** Translate a key (falls back to English, then the key). `{name}` is filled from vars. */
  t(key: string, vars?: Record<string, string | number>): string;
}
export const Ctx = createContext<PrefsValue | null>(null);

export function usePrefs(): PrefsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePrefs needs <PrefsProvider>');
  return v;
}
export const useT = () => usePrefs().t;

