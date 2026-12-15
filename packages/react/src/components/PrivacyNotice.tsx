import { useEffect, useState, type ReactNode } from 'react';
import { useOptionalLabels } from '../context.js';
import { labelsFor } from '../translations.js';
import { getPrivacyChoice, onPrivacyChange, setPrivacyChoice, type PrivacyChoice } from '../privacy.js';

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
export function PrivacyNotice({ className, history = true, policyUrl, open, onClose, onChange, locale }: PrivacyNoticeProps) {
    const provided = useOptionalLabels();
    const labels = locale ? labelsFor(locale) : provided;
    const [choice, setChoice] = useState(getPrivacyChoice);
    const [custom, setCustom] = useState(false);
    const [prefs, setPrefs] = useState(choice?.preferences ?? true);
    const [hist, setHist] = useState(choice?.history ?? history);

    useEffect(() => onPrivacyChange(setChoice), []);
    useEffect(() => { if (open) setCustom(true); }, [open]);
    if (choice && !open) return null;

    const save = (preferences: boolean, keepHistory: boolean) => {
        const value = setPrivacyChoice({ preferences, history: history && keepHistory });
        setChoice(value);
        setCustom(false);
        onChange?.(value);
        onClose?.();
    };
    const row = (title: string, text: string, control: ReactNode) => (
        <div className="uac-privacy__row">
            <span><strong>{title}</strong><span className="uac-muted">{text}</span></span>
            {control}
        </div>
    );
    const toggle = (checked: boolean, set: (v: boolean) => void, label: string) => (
        <input type="checkbox" role="switch" className="uac-switch" checked={checked} aria-label={label} onChange={e => set(e.target.checked)} />
    );

    return (
        <section className={`uac-privacy ${className ?? ''}`.trim()} role="dialog" aria-modal="false" aria-labelledby="uac-privacy-title" data-testid="privacy-notice">
            <h2 id="uac-privacy-title" className="uac-privacy__title">{labels.privacyTitle}</h2>
            <p className="uac-privacy__body">
                {labels.privacyBody}{' '}
                {policyUrl ? <a href={policyUrl} target="_blank" rel="noreferrer">{labels.privacyPolicy}</a> : null}
            </p>
            {custom ? (
                <div className="uac-privacy__choices">
                    {row(labels.privacyNecessary, labels.privacyNecessaryHint, <span className="uac-privacy__always">{labels.privacyAlwaysOn}</span>)}
                    {row(labels.privacyPreferences, labels.privacyPreferencesHint, toggle(prefs, setPrefs, labels.privacyPreferences))}
                    {history ? row(labels.privacyHistory, labels.privacyHistoryHint, toggle(hist, setHist, labels.privacyHistory)) : null}
                </div>
            ) : null}
            <div className="uac-actions uac-privacy__actions">
                {custom
                    ? <button type="button" className="uac-button" onClick={() => save(prefs, hist)}>{labels.privacySave}</button>
                    : <button type="button" className="uac-button uac-button--quiet" onClick={() => setCustom(true)}>{labels.privacyCustomize}</button>}
                <button type="button" className="uac-button" onClick={() => save(false, false)}>{labels.privacyNecessaryOnly}</button>
                <button type="button" className="uac-button uac-button--primary" onClick={() => save(true, true)}>{labels.privacyAcceptAll}</button>
            </div>
        </section>
    );
}
