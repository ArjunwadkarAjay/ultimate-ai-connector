export const PRIVACY_KEY = 'uac:privacy';
const EVENT = 'uac-privacy-change';
/** The saved choice, or null while the user has not chosen. */
export function getPrivacyChoice() {
    try {
        const raw = globalThis.localStorage?.getItem(PRIVACY_KEY);
        if (!raw)
            return null;
        const value = JSON.parse(raw);
        return { necessary: true, preferences: value.preferences === true, history: value.history === true, decidedAt: Number(value.decidedAt) || 0 };
    }
    catch {
        return null;
    }
}
/** Save a choice and tell every listener on the page. */
export function setPrivacyChoice(choice) {
    const value = { necessary: true, preferences: choice.preferences, history: choice.history, decidedAt: Date.now() };
    try {
        globalThis.localStorage?.setItem(PRIVACY_KEY, JSON.stringify(value));
    }
    catch {
        // Storage blocked: the choice lasts for this page.
    }
    globalThis.dispatchEvent?.(new CustomEvent(EVENT, { detail: value }));
    return value;
}
/** Whether the app may keep data of this category. "necessary" is always allowed. */
export function allowsStorage(category) {
    if (category === 'necessary')
        return true;
    return getPrivacyChoice()?.[category] === true;
}
/** Run `listener` when the choice changes (this page or another tab). Returns an unsubscribe function. */
export function onPrivacyChange(listener) {
    const local = () => listener(getPrivacyChoice());
    const other = (event) => { if (event.key === PRIVACY_KEY)
        listener(getPrivacyChoice()); };
    globalThis.addEventListener?.(EVENT, local);
    globalThis.addEventListener?.('storage', other);
    return () => {
        globalThis.removeEventListener?.(EVENT, local);
        globalThis.removeEventListener?.('storage', other);
    };
}
//# sourceMappingURL=privacy.js.map