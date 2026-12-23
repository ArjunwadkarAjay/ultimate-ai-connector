export interface AISettingsPanelProps {
    className?: string;
    /** Which groups to show (default all). */
    sections?: Array<'model' | 'reply' | 'advanced'>;
    /** Show the "Load model" button for this-device models (default true). */
    applyButton?: boolean;
}
/** Every engine setting as a form, with a short label and a tooltip each. Changes apply at once. */
export declare function AISettingsPanel({ className, sections, applyButton }: AISettingsPanelProps): import("react").JSX.Element;
