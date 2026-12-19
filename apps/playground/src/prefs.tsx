/** The playground's look and language controls (see prefsContext.ts for the state and hooks). */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Info, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { onPrivacyChange, PrivacyNotice } from '@ultimate-ai-connector/react';
import { Ctx, DICT, LANGUAGES, MODES, pick, persistPrefs, read, SWATCH, THEMES, usePrefs, useT, write, type Mode, type PrefsValue, type Theme } from './prefsContext';

export function PrefsProvider({ children }: { children: ReactNode }) {
  const codes = LANGUAGES.map(l => l.code) as readonly string[];
  const [lang, setLangState] = useState(() => {
    const saved = read('lang');
    if (saved && codes.includes(saved)) return saved;
    return navigator.languages?.map(l => l.slice(0, 2)).find(l => codes.includes(l)) ?? 'en';
  });
  const [theme, setThemeState] = useState<Theme>(() => pick(read('theme'), THEMES, 'teal'));
  const [mode, setModeState] = useState<Mode>(() => pick(read('mode'), MODES, 'system'));
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSystemDark(query.matches);
    query.addEventListener('change', on);
    return () => query.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dataset.theme = theme;
    root.classList.toggle('dark', mode === 'dark' || (mode === 'system' && systemDark));
  }, [lang, theme, mode, systemDark]);

  // When the user allows preferences, keep what they already picked on this visit.
  useEffect(() => onPrivacyChange(() => persistPrefs({ lang, theme, mode })), [lang, theme, mode]);

  const value = useMemo<PrefsValue>(() => ({
    lang, theme, mode,
    setLang: v => { setLangState(v); write('lang', v); },
    setTheme: v => { setThemeState(v); write('theme', v); },
    setMode: v => { setModeState(v); write('mode', v); },
    openPrivacy: () => setPrivacyOpen(true),
    t: (key, vars = {}) => (DICT[lang]?.[key] ?? DICT.en[key] ?? key).replace(/\{(\w+)\}/g, (_, n) => String(vars[n] ?? '')),
  }), [lang, theme, mode]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* At the page root: inside the header, its backdrop blur would pin this fixed card to the header. */}
      <PrivacyNotice locale={lang} open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </Ctx.Provider>
  );
}

/**
 * A small "i" that explains something in a tooltip on hover, keyboard focus or tap. Keeps the screen short:
 * put the one-line version in the label and the detail here.
 */
export function Hint({ children, className = '' }: { children: ReactNode; className?: string }) {
  const t = useT();
  return (
    <span className={`group/hint relative inline-flex align-middle ${className}`}>
      <button type="button" aria-label={t('moreInfo')} className="rounded-full text-muted-foreground hover:text-foreground focus-visible:text-foreground">
        <Info size={13} aria-hidden />
      </button>
      <span role="tooltip" className="pointer-events-none invisible absolute left-1/2 top-full z-[60] mt-1.5 w-56 -translate-x-1/2 rounded-md border border-border bg-popover px-2.5 py-2 text-[11px] font-normal normal-case leading-snug tracking-normal text-popover-foreground opacity-0 shadow-lg transition-opacity group-hover/hint:visible group-hover/hint:opacity-100 group-focus-within/hint:visible group-focus-within/hint:opacity-100">
        {children}
      </span>
    </span>
  );
}

/** Language, colour and light/dark controls, for the header. */
/** `idPrefix` keeps ids unique when a second bar is rendered (the phone menu). */
export function PrefsBar({ idPrefix = '', className = '' }: { idPrefix?: string; className?: string } = {}) {
  const { t, lang, setLang, theme, setTheme, mode, setMode, openPrivacy } = usePrefs();
  const ModeIcon = { system: Monitor, light: Sun, dark: Moon };
  return (
    <div className={`flex shrink-0 flex-wrap items-center gap-2 ${className}`} data-testid={idPrefix ? undefined : 'prefs-bar'}>
      <button type="button" onClick={openPrivacy} title={t('privacy')} aria-label={t('privacy')} data-testid={idPrefix ? undefined : 'privacy-open'}
        className="flex h-8 w-8 items-center justify-center rounded-md border border-input bg-card text-muted-foreground hover:text-foreground">
        <ShieldCheck size={14} aria-hidden />
      </button>
      <label className="sr-only" htmlFor={`${idPrefix}lang-select`}>{t('language')}</label>
      <select id={`${idPrefix}lang-select`} value={lang} onChange={e => setLang(e.target.value)} title={t('language')}
        className="h-8 max-w-[5.5rem] rounded-md border border-input bg-background px-1.5 text-xs text-foreground sm:max-w-none sm:px-2">
        {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
      <div role="radiogroup" aria-label={t('theme')} className={`${idPrefix ? 'flex' : 'hidden sm:flex'} items-center gap-1.5 rounded-full border border-border bg-card px-2 py-1.5`}>
        {THEMES.map(name => (
          <button key={name} type="button" role="radio" aria-checked={theme === name} aria-label={t(name)} title={t(name)} onClick={() => setTheme(name)}
            className={`h-4 w-4 rounded-full transition-transform hover:scale-110 ${theme === name ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : 'ring-1 ring-border'}`}
            style={{ background: SWATCH[name] }} />
        ))}
      </div>
      <div role="radiogroup" aria-label={t('mode')} className="flex overflow-hidden rounded-md border border-input bg-card">
        {MODES.map(m => {
          const Icon = ModeIcon[m];
          return (
            <button key={m} type="button" role="radio" aria-checked={mode === m} aria-label={t(m)} title={t(m)} onClick={() => setMode(m)}
              className={`flex h-8 w-8 items-center justify-center transition-colors ${mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}>
              <Icon size={14} aria-hidden />
            </button>
          );
        })}
      </div>
    </div>
  );
}
