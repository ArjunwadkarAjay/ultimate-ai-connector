import { type PrivacyChoice } from '../privacy.js';
export interface PrivacyNoticeProps {
    className?: string;
    /** Offer the saved-history category (default true). Turn off when the app saves no history. */
    history?: boolean;
    /** Link to your privacy policy. */
    policyUrl?: string;
    /** Show it even after a choice (e.g. from a "Privacy settings" button). */
    open?: boolean;
    onClose?: () => void;
    onChange?: (choice: PrivacyChoice) => void;
    /** Language of the texts when used outside <AIProvider> (en, es, fr, de, hi, mr, ja, zh). */
    locale?: string;
}
/**
 * The notice about what this site keeps in the browser, shown until the user chooses: accept all,
 * only what is necessary, or pick per category. Works without <AIProvider> (English texts, or the
 * provider's language when inside one).
 */
export declare function PrivacyNotice({ className, history, policyUrl, open, onClose, onChange, locale }: PrivacyNoticeProps): import("react").JSX.Element | null;
