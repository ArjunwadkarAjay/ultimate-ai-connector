/**
 * What the user allowed this site to keep in their browser. Nothing here is a tracking cookie: the
 * categories are local storage the app itself uses. "necessary" (downloaded models, sign-ins the user
 * started, the download question) is always on because the app cannot work without it; the others
 * are opt-in, and nothing optional is saved before the user chooses.
 *
 * Stored in localStorage under `uac:privacy`, shared with the example apps on the same site.
 */
export type PrivacyCategory = 'necessary' | 'preferences' | 'history';
export interface PrivacyChoice {
    necessary: true;
    preferences: boolean;
    history: boolean;
    /** Unix milliseconds of the choice. */
    decidedAt: number;
}

export const PRIVACY_KEY = 'uac:privacy';
const EVENT = 'uac-privacy-change';

/** The saved choice, or null while the user has not chosen. */
export function getPrivacyChoice(): PrivacyChoice | null {
    try {
        const raw = globalThis.localStorage?.getItem(PRIVACY_KEY);
        if (!raw) return null;
        const value = JSON.parse(raw) as Partial<PrivacyChoice>;
        return { necessary: true, preferences: value.preferences === true, history: value.history === true, decidedAt: Number(value.decidedAt) || 0 };
    } catch {
        return null;
    }
}

/** Save a choice and tell every listener on the page. */
export function setPrivacyChoice(choice: { preferences: boolean; history: boolean }): PrivacyChoice {
    const value: PrivacyChoice = { necessary: true, preferences: choice.preferences, history: choice.history, decidedAt: Date.now() };
    try {
        globalThis.localStorage?.setItem(PRIVACY_KEY, JSON.stringify(value));
    } catch {
        // Storage blocked: the choice lasts for this page.
    }
    globalThis.dispatchEvent?.(new CustomEvent(EVENT, { detail: value }));
    return value;
}

/** Whether the app may keep data of this category. "necessary" is always allowed. */
export function allowsStorage(category: PrivacyCategory): boolean {
    if (category === 'necessary') return true;
    return getPrivacyChoice()?.[category] === true;
}

/** Run `listener` when the choice changes (this page or another tab). Returns an unsubscribe function. */
export function onPrivacyChange(listener: (choice: PrivacyChoice | null) => void): () => void {
    const local = () => listener(getPrivacyChoice());
    const other = (event: StorageEvent) => { if (event.key === PRIVACY_KEY) listener(getPrivacyChoice()); };
    globalThis.addEventListener?.(EVENT, local);
    globalThis.addEventListener?.('storage', other);
    return () => {
        globalThis.removeEventListener?.(EVENT, local);
        globalThis.removeEventListener?.('storage', other);
    };
}
