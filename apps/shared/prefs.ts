/**
 * Shared preferences for the example apps: UI language, light/dark/system mode and an accent colour theme.
 * Choices are remembered in localStorage and applied before first paint where possible.
 */
export type Dict = Record<string, string>;
export type Dictionaries = Record<string, Dict> & { en: Dict };

export const LANGUAGES: Array<{ code: string; label: string }> = [
    { code: 'en', label: 'English' }, { code: 'es', label: 'Español' }, { code: 'fr', label: 'Français' }, { code: 'de', label: 'Deutsch' },
    { code: 'hi', label: 'हिन्दी' }, { code: 'mr', label: 'मराठी' }, { code: 'ja', label: '日本語' }, { code: 'zh', label: '中文' },
];
export const THEMES = ['blue', 'teal', 'green', 'amber', 'rose', 'slate'] as const;
export const MODES = ['system', 'light', 'dark'] as const;
type Mode = (typeof MODES)[number];

const store = {
    get: (key: string) => { try { return localStorage.getItem(`uac:${key}`); } catch { return null; } },
    set: (key: string, value: string) => { try { localStorage.setItem(`uac:${key}`, value); } catch { /* private mode */ } },
};

const COMMON: Dictionaries = {
    en: { askDownloads: 'Ask before downloading models', consentTitle: 'Download an AI model?', consentBody: '{model} ({size}) will be downloaded once and kept on this device so it runs privately.', consentLicense: 'Licence: {license}', consentAllow: 'Download', consentDecline: 'Not now', declined: 'Download cancelled. Nothing was downloaded.', badge: 'Runs on your device · nothing is uploaded', language: 'Language', theme: 'Colour theme', mode: 'Appearance', system: 'System', light: 'Light', dark: 'Dark', blue: 'Blue', teal: 'Teal', green: 'Green', amber: 'Amber', rose: 'Rose', slate: 'Slate' },
    es: { askDownloads: 'Preguntar antes de descargar modelos', consentTitle: '¿Descargar un modelo de IA?', consentBody: '{model} ({size}) se descargará una vez y se guardará en este dispositivo para funcionar en privado.', consentLicense: 'Licencia: {license}', consentAllow: 'Descargar', consentDecline: 'Ahora no', declined: 'Descarga cancelada. No se descargó nada.', badge: 'Se ejecuta en tu dispositivo · no se sube nada', language: 'Idioma', theme: 'Tema de color', mode: 'Apariencia', system: 'Sistema', light: 'Claro', dark: 'Oscuro', blue: 'Azul', teal: 'Turquesa', green: 'Verde', amber: 'Ámbar', rose: 'Rosa', slate: 'Pizarra' },
    fr: { askDownloads: 'Demander avant de télécharger des modèles', consentTitle: 'Télécharger un modèle d’IA ?', consentBody: '{model} ({size}) sera téléchargé une fois et conservé sur cet appareil pour fonctionner en privé.', consentLicense: 'Licence : {license}', consentAllow: 'Télécharger', consentDecline: 'Pas maintenant', declined: 'Téléchargement annulé. Rien n’a été téléchargé.', badge: 'Fonctionne sur votre appareil · rien n’est envoyé', language: 'Langue', theme: 'Thème de couleur', mode: 'Apparence', system: 'Système', light: 'Clair', dark: 'Sombre', blue: 'Bleu', teal: 'Sarcelle', green: 'Vert', amber: 'Ambre', rose: 'Rose', slate: 'Ardoise' },
    de: { askDownloads: 'Vor dem Herunterladen von Modellen fragen', consentTitle: 'KI-Modell herunterladen?', consentBody: '{model} ({size}) wird einmal heruntergeladen und auf diesem Gerät gespeichert, damit es privat läuft.', consentLicense: 'Lizenz: {license}', consentAllow: 'Herunterladen', consentDecline: 'Nicht jetzt', declined: 'Download abgebrochen. Es wurde nichts heruntergeladen.', badge: 'Läuft auf deinem Gerät · nichts wird hochgeladen', language: 'Sprache', theme: 'Farbthema', mode: 'Darstellung', system: 'System', light: 'Hell', dark: 'Dunkel', blue: 'Blau', teal: 'Petrol', green: 'Grün', amber: 'Bernstein', rose: 'Rosé', slate: 'Schiefer' },
    hi: { askDownloads: 'मॉडल डाउनलोड करने से पहले पूछें', consentTitle: 'AI मॉडल डाउनलोड करें?', consentBody: '{model} ({size}) एक बार डाउनलोड होकर इस डिवाइस पर रखा जाएगा ताकि यह निजी रूप से चले।', consentLicense: 'लाइसेंस: {license}', consentAllow: 'डाउनलोड करें', consentDecline: 'अभी नहीं', declined: 'डाउनलोड रद्द किया गया। कुछ भी डाउनलोड नहीं हुआ।', badge: 'आपके डिवाइस पर चलता है · कुछ भी अपलोड नहीं होता', language: 'भाषा', theme: 'रंग थीम', mode: 'दिखावट', system: 'सिस्टम', light: 'हल्का', dark: 'गहरा', blue: 'नीला', teal: 'हरा-नीला', green: 'हरा', amber: 'अंबर', rose: 'गुलाबी', slate: 'स्लेट' },
    mr: { askDownloads: 'मॉडेल डाउनलोड करण्यापूर्वी विचारा', consentTitle: 'AI मॉडेल डाउनलोड करायचे?', consentBody: '{model} ({size}) एकदाच डाउनलोड होऊन या डिव्हाइसवर ठेवले जाईल, जेणेकरून ते खाजगीरित्या चालेल.', consentLicense: 'परवाना: {license}', consentAllow: 'डाउनलोड करा', consentDecline: 'आत्ता नको', declined: 'डाउनलोड रद्द केले. काहीही डाउनलोड झाले नाही.', badge: 'तुमच्या डिव्हाइसवर चालते · काहीही अपलोड होत नाही', language: 'भाषा', theme: 'रंग थीम', mode: 'दिसणे', system: 'सिस्टम', light: 'फिकट', dark: 'गडद', blue: 'निळा', teal: 'हिरवट निळा', green: 'हिरवा', amber: 'अंबर', rose: 'गुलाबी', slate: 'स्लेट' },
    ja: { askDownloads: 'モデルをダウンロードする前に確認する', consentTitle: 'AI モデルをダウンロードしますか？', consentBody: '{model}（{size}）を一度だけダウンロードし、プライベートに動作するようこのデバイスに保存します。', consentLicense: 'ライセンス: {license}', consentAllow: 'ダウンロード', consentDecline: '今はしない', declined: 'ダウンロードをキャンセルしました。何もダウンロードされていません。', badge: 'お使いのデバイス上で動作 · 何もアップロードされません', language: '言語', theme: 'カラーテーマ', mode: '外観', system: 'システム', light: 'ライト', dark: 'ダーク', blue: 'ブルー', teal: 'ティール', green: 'グリーン', amber: 'アンバー', rose: 'ローズ', slate: 'スレート' },
    zh: { askDownloads: '下载模型前先询问', consentTitle: '下载 AI 模型？', consentBody: '{model}（{size}）只会下载一次，并保存在此设备上，以便私密运行。', consentLicense: '许可证：{license}', consentAllow: '下载', consentDecline: '暂不', declined: '已取消下载，没有下载任何内容。', badge: '在你的设备上运行 · 不会上传任何内容', language: '语言', theme: '颜色主题', mode: '外观', system: '跟随系统', light: '浅色', dark: '深色', blue: '蓝色', teal: '青色', green: '绿色', amber: '琥珀', rose: '玫红', slate: '石板灰' },
};

export interface Prefs {
    /** Translate a key (falls back to English, then the key). `{name}` placeholders are filled from vars. */
    t(key: string, vars?: Record<string, string | number>): string;
    lang(): string;
    /** Run when the language changes (re-render any text built in code). */
    onLanguage(listener: () => void): void;
}

/** Apply saved preferences, translate the page (data-i18n / data-i18n-html / data-i18n-placeholder / data-i18n-aria) and mount the toolbar into #prefs. */
export function initPrefs(appDict: Dictionaries): Prefs {
    const root = document.documentElement;
    const listeners: Array<() => void> = [];
    const supported = LANGUAGES.map(l => l.code);
    let lang = store.get('lang') ?? navigator.languages?.map(l => l.slice(0, 2)).find(l => supported.includes(l)) ?? 'en';
    let mode = (store.get('mode') as Mode) ?? 'system';
    let theme = store.get('theme') ?? 'blue';
    if (!supported.includes(lang)) lang = 'en';
    if (!MODES.includes(mode)) mode = 'system';
    if (!(THEMES as readonly string[]).includes(theme)) theme = 'blue';

    const t = (key: string, vars: Record<string, string | number> = {}) => {
        const text = appDict[lang]?.[key] ?? COMMON[lang]?.[key] ?? appDict.en[key] ?? COMMON.en[key] ?? key;
        return text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
    };

    const translate = () => {
        root.lang = lang;
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n]'))) el.textContent = t(el.dataset.i18n!);
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-html]'))) el.innerHTML = t(el.dataset.i18nHtml!);
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-placeholder]'))) el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder!));
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-aria]'))) el.setAttribute('aria-label', t(el.dataset.i18nAria!));
        const title = document.querySelector<HTMLElement>('[data-i18n-title]');
        if (title) document.title = `${t(title.dataset.i18nTitle!)} · ultimate-ai-connector`;
    };
    const applyLook = () => {
        root.dataset.theme = theme;
        if (mode === 'system') delete root.dataset.mode; else root.dataset.mode = mode;
    };

    const mount = document.getElementById('prefs');
    const build = () => {
        if (!mount) return;
        const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        mount.className = 'toolbar';
        mount.innerHTML = `
            <label class="tool"><span class="sr">${esc(t('language'))}</span>
                <select id="pref-lang" aria-label="${esc(t('language'))}">${LANGUAGES.map(l => `<option value="${l.code}"${l.code === lang ? ' selected' : ''}>${l.label}</option>`).join('')}</select></label>
            <div class="swatches" role="radiogroup" aria-label="${esc(t('theme'))}">${THEMES.map(name => `<button type="button" role="radio" class="swatch" data-theme-pick="${name}" aria-checked="${name === theme}" aria-label="${esc(t(name))}" title="${esc(t(name))}"></button>`).join('')}</div>
            <div class="seg" role="radiogroup" aria-label="${esc(t('mode'))}">${MODES.map(name => `<button type="button" role="radio" data-mode-pick="${name}" aria-checked="${name === mode}">${esc(t(name))}</button>`).join('')}</div>`;
        mount.querySelector<HTMLSelectElement>('#pref-lang')!.onchange = e => {
            lang = (e.target as HTMLSelectElement).value; store.set('lang', lang);
            translate(); build(); listeners.forEach(l => l());
        };
        mount.querySelectorAll<HTMLElement>('[data-theme-pick]').forEach(b => b.onclick = () => { theme = b.dataset.themePick!; store.set('theme', theme); applyLook(); build(); });
        mount.querySelectorAll<HTMLElement>('[data-mode-pick]').forEach(b => b.onclick = () => { mode = b.dataset.modePick as Mode; store.set('mode', mode); applyLook(); build(); });
    };

    applyLook();
    translate();
    build();
    return { t, lang: () => lang, onLanguage: listener => { listeners.push(listener); } };
}
