export interface DownloadConsentProps {
    className?: string;
    /** Render inline instead of as a modal dialog. */
    inline?: boolean;
}
/**
 * Asks the user before a model is downloaded (downloadPolicy 'ask'). Renders nothing until a
 * download is waiting. `<AIProvider>` shows one by default.
 */
export declare function DownloadConsent({ className, inline }: DownloadConsentProps): import("react").JSX.Element | null;
