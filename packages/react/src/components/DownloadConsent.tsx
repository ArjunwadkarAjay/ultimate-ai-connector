import { useState } from 'react';
import { useAI, useLabels } from '../context.js';
import { useAIState } from '../hooks.js';
import { format, formatSize } from '../labels.js';

export interface DownloadConsentProps {
    className?: string;
    /** Render inline instead of as a modal dialog. */
    inline?: boolean;
}

/**
 * Asks the user before a model is downloaded (downloadPolicy 'ask'). Renders nothing until a
 * download is waiting. `<AIProvider>` shows one by default.
 */
export function DownloadConsent({ className, inline = false }: DownloadConsentProps) {
    const engine = useAI();
    const labels = useLabels();
    const { download } = useAIState();
    const [remember, setRemember] = useState(false);
    if (!download || !engine.getPendingDownload()) return null;

    const body = (
        <div className={`uac-consent ${className ?? ''}`.trim()} role="dialog" aria-modal={!inline} aria-labelledby="uac-consent-title">
            <h2 id="uac-consent-title" className="uac-consent__title">{labels.consentTitle}</h2>
            <p>{format(labels.consentBody, { model: download.modelName, size: formatSize(download.downloadMB) })}</p>
            {download.license ? <p className="uac-muted">{format(labels.consentLicense, { license: download.license })}</p> : null}
            <label className="uac-check">
                <input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} />
                {labels.consentRemember}
            </label>
            <div className="uac-actions">
                <button type="button" className="uac-button" onClick={() => engine.declineDownload()}>{labels.consentDecline}</button>
                <button type="button" className="uac-button uac-button--primary" autoFocus onClick={() => void engine.approveDownload({ remember })}>{labels.consentAllow}</button>
            </div>
        </div>
    );
    return inline ? body : <div className="uac-overlay">{body}</div>;
}
