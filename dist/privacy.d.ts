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
export declare const PRIVACY_KEY = "uac:privacy";
/** The saved choice, or null while the user has not chosen. */
export declare function getPrivacyChoice(): PrivacyChoice | null;
/** Save a choice and tell every listener on the page. */
export declare function setPrivacyChoice(choice: {
    preferences: boolean;
    history: boolean;
}): PrivacyChoice;
/** Whether the app may keep data of this category. "necessary" is always allowed. */
export declare function allowsStorage(category: PrivacyCategory): boolean;
/** Run `listener` when the choice changes (this page or another tab). Returns an unsubscribe function. */
export declare function onPrivacyChange(listener: (choice: PrivacyChoice | null) => void): () => void;
