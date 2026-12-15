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
export const THEMES = ['teal', 'blue', 'green', 'amber', 'rose', 'slate'] as const;
export const MODES = ['system', 'light', 'dark'] as const;
type Mode = (typeof MODES)[number];

/**
 * What the user allowed this site to keep (same key and format as `<PrivacyNotice>` in @ultimate-ai-connector/react,
 * so one answer covers every app on the site). "Necessary" (models, the download answer) is always on;
 * preferences are saved only after the user allows them.
 */
const PRIVACY_KEY = 'uac:privacy';
export function privacyChoice(): { preferences: boolean } | null {
    try {
        const raw = localStorage.getItem(PRIVACY_KEY);
        return raw ? { preferences: JSON.parse(raw).preferences === true } : null;
    } catch { return null; }
}
function savePrivacy(preferences: boolean) {
    try { localStorage.setItem(PRIVACY_KEY, JSON.stringify({ preferences, history: false, decidedAt: Date.now() })); } catch { /* private mode */ }
}

const store = {
    get: (key: string) => { try { return localStorage.getItem(`uac:${key}`); } catch { return null; } },
    set: (key: string, value: string) => {
        if (!privacyChoice()?.preferences) return; // only after consent; until then the choice lasts for this visit
        try { localStorage.setItem(`uac:${key}`, value); } catch { /* private mode */ }
    },
};

const COMMON: Dictionaries = {
    en: { privacyTitle: 'Your data stays on this device', privacyBody: 'This site keeps a few things in your browser so it works. There are no tracking or ad cookies, and nothing is sent to us.', privacyNecessary: 'Necessary', privacyAlwaysOn: 'Always on', privacyPreferences: 'Preferences', privacyPreferencesHint: 'Language, colour theme and light or dark mode.', privacyCustomize: 'Choose', privacySave: 'Save choices', privacyNecessaryOnly: 'Only necessary', privacyAcceptAll: 'Accept all', privacyNecessaryHint: 'Downloaded models and your download answer. Needed for the app to work.', privacy: 'Privacy settings', askDownloadsTip: 'Off: models download when needed. On: you are asked first, with the size.', modelTip: 'Auto picks the best model this device can run. Bigger models are slower but more accurate.', working: 'Working…', askDownloads: 'Ask before downloading models', consentTitle: 'Download an AI model?', consentBody: '{model} ({size}) will be downloaded once and kept on this device so it runs privately.', consentLicense: 'Licence: {license}', consentAllow: 'Download', consentDecline: 'Not now', declined: 'Download cancelled. Nothing was downloaded.', badge: 'Runs on your device · nothing is uploaded', language: 'Language', theme: 'Colour theme', mode: 'Appearance', system: 'System', light: 'Light', dark: 'Dark', blue: 'Blue', teal: 'Teal', green: 'Green', amber: 'Amber', rose: 'Rose', slate: 'Slate' },
    es: { privacyTitle: 'Tus datos se quedan en este dispositivo', privacyBody: 'Este sitio guarda algunas cosas en tu navegador para funcionar. No hay cookies de seguimiento ni publicidad, y no nos llega nada.', privacyNecessary: 'Necesario', privacyAlwaysOn: 'Siempre activo', privacyPreferences: 'Preferencias', privacyPreferencesHint: 'Idioma, tema de color y modo claro u oscuro.', privacyCustomize: 'Elegir', privacySave: 'Guardar', privacyNecessaryOnly: 'Solo lo necesario', privacyAcceptAll: 'Aceptar todo', privacyNecessaryHint: 'Modelos descargados y tu respuesta sobre descargas. Imprescindible.', privacy: 'Privacidad', askDownloadsTip: 'Desactivado: se descargan cuando hace falta. Activado: se pregunta antes, con el tamaño.', modelTip: 'Auto elige el mejor modelo para este dispositivo. Los grandes son más lentos pero más precisos.', working: 'Procesando…', askDownloads: 'Preguntar antes de descargar modelos', consentTitle: '¿Descargar un modelo de IA?', consentBody: '{model} ({size}) se descargará una vez y se guardará en este dispositivo para funcionar en privado.', consentLicense: 'Licencia: {license}', consentAllow: 'Descargar', consentDecline: 'Ahora no', declined: 'Descarga cancelada. No se descargó nada.', badge: 'Se ejecuta en tu dispositivo · no se sube nada', language: 'Idioma', theme: 'Tema de color', mode: 'Apariencia', system: 'Sistema', light: 'Claro', dark: 'Oscuro', blue: 'Azul', teal: 'Turquesa', green: 'Verde', amber: 'Ámbar', rose: 'Rosa', slate: 'Pizarra' },
    fr: { privacyTitle: 'Vos données restent sur cet appareil', privacyBody: 'Ce site garde quelques éléments dans votre navigateur pour fonctionner. Aucun cookie de suivi ni publicitaire, et rien ne nous est envoyé.', privacyNecessary: 'Nécessaire', privacyAlwaysOn: 'Toujours actif', privacyPreferences: 'Préférences', privacyPreferencesHint: 'Langue, thème de couleur et mode clair ou sombre.', privacyCustomize: 'Choisir', privacySave: 'Enregistrer', privacyNecessaryOnly: 'Le nécessaire seulement', privacyAcceptAll: 'Tout accepter', privacyNecessaryHint: 'Modèles téléchargés et votre réponse aux téléchargements. Indispensable.', privacy: 'Confidentialité', askDownloadsTip: 'Désactivé : téléchargés au besoin. Activé : on vous demande avant, avec la taille.', modelTip: 'Auto choisit le meilleur modèle pour cet appareil. Les plus gros sont plus lents mais plus précis.', working: 'En cours…', askDownloads: 'Demander avant de télécharger des modèles', consentTitle: 'Télécharger un modèle d’IA ?', consentBody: '{model} ({size}) sera téléchargé une fois et conservé sur cet appareil pour fonctionner en privé.', consentLicense: 'Licence : {license}', consentAllow: 'Télécharger', consentDecline: 'Pas maintenant', declined: 'Téléchargement annulé. Rien n’a été téléchargé.', badge: 'Fonctionne sur votre appareil · rien n’est envoyé', language: 'Langue', theme: 'Thème de couleur', mode: 'Apparence', system: 'Système', light: 'Clair', dark: 'Sombre', blue: 'Bleu', teal: 'Sarcelle', green: 'Vert', amber: 'Ambre', rose: 'Rose', slate: 'Ardoise' },
    de: { privacyTitle: 'Deine Daten bleiben auf diesem Gerät', privacyBody: 'Diese Seite speichert ein paar Dinge in deinem Browser, damit sie funktioniert. Keine Tracking- oder Werbe-Cookies, und nichts wird an uns gesendet.', privacyNecessary: 'Notwendig', privacyAlwaysOn: 'Immer an', privacyPreferences: 'Einstellungen', privacyPreferencesHint: 'Sprache, Farbthema und hell/dunkel.', privacyCustomize: 'Auswählen', privacySave: 'Speichern', privacyNecessaryOnly: 'Nur notwendige', privacyAcceptAll: 'Alle akzeptieren', privacyNecessaryHint: 'Geladene Modelle und deine Download-Antwort. Für die Funktion nötig.', privacy: 'Datenschutz', askDownloadsTip: 'Aus: Modelle werden bei Bedarf geladen. An: du wirst vorher mit Größe gefragt.', modelTip: 'Auto wählt das beste Modell für dieses Gerät. Größere sind langsamer, aber genauer.', working: 'Läuft…', askDownloads: 'Vor dem Herunterladen von Modellen fragen', consentTitle: 'KI-Modell herunterladen?', consentBody: '{model} ({size}) wird einmal heruntergeladen und auf diesem Gerät gespeichert, damit es privat läuft.', consentLicense: 'Lizenz: {license}', consentAllow: 'Herunterladen', consentDecline: 'Nicht jetzt', declined: 'Download abgebrochen. Es wurde nichts heruntergeladen.', badge: 'Läuft auf deinem Gerät · nichts wird hochgeladen', language: 'Sprache', theme: 'Farbthema', mode: 'Darstellung', system: 'System', light: 'Hell', dark: 'Dunkel', blue: 'Blau', teal: 'Petrol', green: 'Grün', amber: 'Bernstein', rose: 'Rosé', slate: 'Schiefer' },
    hi: { privacyTitle: 'आपका डेटा इसी डिवाइस पर रहता है', privacyBody: 'यह साइट काम करने के लिए आपके ब्राउज़र में कुछ चीज़ें रखती है। कोई ट्रैकिंग या विज्ञापन कुकी नहीं, और हमें कुछ नहीं भेजा जाता।', privacyNecessary: 'ज़रूरी', privacyAlwaysOn: 'हमेशा चालू', privacyPreferences: 'पसंद', privacyPreferencesHint: 'भाषा, रंग थीम और हल्का या गहरा मोड।', privacyCustomize: 'चुनें', privacySave: 'सहेजें', privacyNecessaryOnly: 'केवल ज़रूरी', privacyAcceptAll: 'सब स्वीकार करें', privacyNecessaryHint: 'डाउनलोड मॉडल और डाउनलोड का आपका जवाब। ऐप के लिए ज़रूरी।', privacy: 'गोपनीयता सेटिंग्स', askDownloadsTip: 'बंद: ज़रूरत पर डाउनलोड। चालू: आकार बताकर पहले पूछा जाता है।', modelTip: 'ऑटो इस डिवाइस के लिए सबसे अच्छा मॉडल चुनता है। बड़े मॉडल धीमे पर ज़्यादा सटीक।', working: 'काम चल रहा है…', askDownloads: 'मॉडल डाउनलोड करने से पहले पूछें', consentTitle: 'AI मॉडल डाउनलोड करें?', consentBody: '{model} ({size}) एक बार डाउनलोड होकर इस डिवाइस पर रखा जाएगा ताकि यह निजी रूप से चले।', consentLicense: 'लाइसेंस: {license}', consentAllow: 'डाउनलोड करें', consentDecline: 'अभी नहीं', declined: 'डाउनलोड रद्द किया गया। कुछ भी डाउनलोड नहीं हुआ।', badge: 'आपके डिवाइस पर चलता है · कुछ भी अपलोड नहीं होता', language: 'भाषा', theme: 'रंग थीम', mode: 'दिखावट', system: 'सिस्टम', light: 'हल्का', dark: 'गहरा', blue: 'नीला', teal: 'हरा-नीला', green: 'हरा', amber: 'अंबर', rose: 'गुलाबी', slate: 'स्लेट' },
    mr: { privacyTitle: 'तुमचा डेटा याच डिव्हाइसवर राहतो', privacyBody: 'ही साइट काम करण्यासाठी तुमच्या ब्राउझरमध्ये काही गोष्टी ठेवते. ट्रॅकिंग किंवा जाहिरात कुकी नाहीत, आणि आम्हाला काहीही पाठवले जात नाही.', privacyNecessary: 'आवश्यक', privacyAlwaysOn: 'नेहमी सुरू', privacyPreferences: 'पसंती', privacyPreferencesHint: 'भाषा, रंग थीम आणि फिकट/गडद मोड.', privacyCustomize: 'निवडा', privacySave: 'जतन करा', privacyNecessaryOnly: 'फक्त आवश्यक', privacyAcceptAll: 'सर्व स्वीकारा', privacyNecessaryHint: 'डाउनलोड केलेली मॉडेल आणि डाउनलोडचे उत्तर. ॲपसाठी आवश्यक.', privacy: 'गोपनीयता सेटिंग्ज', askDownloadsTip: 'बंद: गरजेनुसार डाउनलोड. सुरू: आकार सांगून आधी विचारले जाते.', modelTip: 'ऑटो या डिव्हाइससाठी सर्वोत्तम मॉडेल निवडते. मोठी मॉडेल हळू पण अधिक अचूक.', working: 'काम सुरू आहे…', askDownloads: 'मॉडेल डाउनलोड करण्यापूर्वी विचारा', consentTitle: 'AI मॉडेल डाउनलोड करायचे?', consentBody: '{model} ({size}) एकदाच डाउनलोड होऊन या डिव्हाइसवर ठेवले जाईल, जेणेकरून ते खाजगीरित्या चालेल.', consentLicense: 'परवाना: {license}', consentAllow: 'डाउनलोड करा', consentDecline: 'आत्ता नको', declined: 'डाउनलोड रद्द केले. काहीही डाउनलोड झाले नाही.', badge: 'तुमच्या डिव्हाइसवर चालते · काहीही अपलोड होत नाही', language: 'भाषा', theme: 'रंग थीम', mode: 'दिसणे', system: 'सिस्टम', light: 'फिकट', dark: 'गडद', blue: 'निळा', teal: 'हिरवट निळा', green: 'हिरवा', amber: 'अंबर', rose: 'गुलाबी', slate: 'स्लेट' },
    ja: { privacyTitle: 'データはこのデバイスに残ります', privacyBody: 'このサイトは動作のために一部のデータをブラウザに保存します。追跡・広告 Cookie はなく、当方には何も送信されません。', privacyNecessary: '必須', privacyAlwaysOn: '常にオン', privacyPreferences: '設定', privacyPreferencesHint: '言語、カラーテーマ、ライト／ダーク。', privacyCustomize: '選択する', privacySave: '保存', privacyNecessaryOnly: '必須のみ', privacyAcceptAll: 'すべて許可', privacyNecessaryHint: 'ダウンロード済みモデルとダウンロードの回答。動作に必要です。', privacy: 'プライバシー設定', askDownloadsTip: 'オフ: 必要時にダウンロード。オン: サイズを示して事前に確認。', modelTip: '自動はこのデバイスに最適なモデルを選びます。大きいほど遅く、正確です。', working: '処理中…', askDownloads: 'モデルをダウンロードする前に確認する', consentTitle: 'AI モデルをダウンロードしますか？', consentBody: '{model}（{size}）を一度だけダウンロードし、プライベートに動作するようこのデバイスに保存します。', consentLicense: 'ライセンス: {license}', consentAllow: 'ダウンロード', consentDecline: '今はしない', declined: 'ダウンロードをキャンセルしました。何もダウンロードされていません。', badge: 'お使いのデバイス上で動作 · 何もアップロードされません', language: '言語', theme: 'カラーテーマ', mode: '外観', system: 'システム', light: 'ライト', dark: 'ダーク', blue: 'ブルー', teal: 'ティール', green: 'グリーン', amber: 'アンバー', rose: 'ローズ', slate: 'スレート' },
    zh: { privacyTitle: '你的数据保留在此设备上', privacyBody: '本网站会在浏览器中保存少量数据以便运行。没有跟踪或广告 Cookie，也不会向我们发送任何内容。', privacyNecessary: '必要', privacyAlwaysOn: '始终开启', privacyPreferences: '偏好设置', privacyPreferencesHint: '语言、颜色主题和浅色/深色模式。', privacyCustomize: '自定义', privacySave: '保存选择', privacyNecessaryOnly: '仅必要', privacyAcceptAll: '全部接受', privacyNecessaryHint: '已下载的模型和你的下载选择。应用运行所必需。', privacy: '隐私设置', askDownloadsTip: '关闭：需要时自动下载。开启：下载前先告知大小并询问。', modelTip: '自动会选择此设备能运行的最佳模型。模型越大越慢，但越准确。', working: '处理中…', askDownloads: '下载模型前先询问', consentTitle: '下载 AI 模型？', consentBody: '{model}（{size}）只会下载一次，并保存在此设备上，以便私密运行。', consentLicense: '许可证：{license}', consentAllow: '下载', consentDecline: '暂不', declined: '已取消下载，没有下载任何内容。', badge: '在你的设备上运行 · 不会上传任何内容', language: '语言', theme: '颜色主题', mode: '外观', system: '跟随系统', light: '浅色', dark: '深色', blue: '蓝色', teal: '青色', green: '绿色', amber: '琥珀', rose: '玫红', slate: '石板灰' },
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
    let theme = store.get('theme') ?? 'teal';
    if (!supported.includes(lang)) lang = 'en';
    if (!MODES.includes(mode)) mode = 'system';
    if (!(THEMES as readonly string[]).includes(theme)) theme = 'teal';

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
        // Tooltips: <span class="tip" data-i18n-tip="key"> shows the text on hover or focus.
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-tip]'))) {
            const text = t(el.dataset.i18nTip!);
            el.dataset.tip = text;
            el.setAttribute('aria-label', text);
            el.tabIndex = 0;
            el.setAttribute('role', 'img');
        }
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
            <button type="button" class="icon-btn" id="pref-privacy" title="${esc(t('privacy'))}" aria-label="${esc(t('privacy'))}">🛡</button>
            <div class="seg" role="radiogroup" aria-label="${esc(t('mode'))}">${MODES.map(name => `<button type="button" role="radio" data-mode-pick="${name}" aria-checked="${name === mode}">${esc(t(name))}</button>`).join('')}</div>`;
        mount.querySelector<HTMLSelectElement>('#pref-lang')!.onchange = e => {
            lang = (e.target as HTMLSelectElement).value; store.set('lang', lang);
            translate(); build(); listeners.forEach(l => l());
            if (document.getElementById('privacy')) showPrivacy(!document.querySelector('#privacy .privacy-choices[hidden]'));
        };
        mount.querySelectorAll<HTMLElement>('[data-theme-pick]').forEach(b => b.onclick = () => { theme = b.dataset.themePick!; store.set('theme', theme); applyLook(); build(); });
        mount.querySelectorAll<HTMLElement>('[data-mode-pick]').forEach(b => b.onclick = () => { mode = b.dataset.modePick as Mode; store.set('mode', mode); applyLook(); build(); });
        mount.querySelector<HTMLButtonElement>('#pref-privacy')!.onclick = () => showPrivacy(true);
    };

    /** The storage notice: shown until the user chooses, and again from the shield button. */
    const showPrivacy = (customize = false) => {
        document.getElementById('privacy')?.remove();
        const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const box = document.createElement('section');
        box.id = 'privacy';
        box.className = 'privacy';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-labelledby', 'privacy-title');
        box.dataset.testid = 'privacy-notice';
        const prefsOn = privacyChoice()?.preferences ?? true;
        box.innerHTML = `
            <h2 id="privacy-title">${esc(t('privacyTitle'))}</h2>
            <p>${esc(t('privacyBody'))}</p>
            <div class="privacy-choices" ${customize ? '' : 'hidden'}>
                <div class="privacy-row"><span><strong>${esc(t('privacyNecessary'))}</strong><small>${esc(t('privacyNecessaryHint'))}</small></span><em>${esc(t('privacyAlwaysOn'))}</em></div>
                <label class="privacy-row"><span><strong>${esc(t('privacyPreferences'))}</strong><small>${esc(t('privacyPreferencesHint'))}</small></span><input type="checkbox" role="switch" class="switch" id="privacy-prefs" ${prefsOn ? 'checked' : ''} /></label>
            </div>
            <div class="row privacy-actions">
                <button type="button" id="privacy-custom">${esc(t(customize ? 'privacySave' : 'privacyCustomize'))}</button>
                <button type="button" id="privacy-necessary">${esc(t('privacyNecessaryOnly'))}</button>
                <button type="button" class="primary" id="privacy-all">${esc(t('privacyAcceptAll'))}</button>
            </div>`;
        document.body.appendChild(box);
        const decide = (preferences: boolean) => {
            savePrivacy(preferences);
            if (preferences) { store.set('lang', lang); store.set('theme', theme); store.set('mode', mode); }
            box.remove();
        };
        box.querySelector<HTMLButtonElement>('#privacy-all')!.onclick = () => decide(true);
        box.querySelector<HTMLButtonElement>('#privacy-necessary')!.onclick = () => decide(false);
        box.querySelector<HTMLButtonElement>('#privacy-custom')!.onclick = () => {
            if (!customize) return showPrivacy(true);
            decide(box.querySelector<HTMLInputElement>('#privacy-prefs')!.checked);
        };
    };

    applyLook();
    translate();
    build();
    if (!privacyChoice()) showPrivacy();
    return { t, lang: () => lang, onLanguage: listener => { listeners.push(listener); } };
}
