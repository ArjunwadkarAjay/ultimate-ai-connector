import type { AISourceKind } from '@ultimate-ai-connector/core';
import { type ApiKeyFormProps } from './ApiKeyForm.js';
export interface SourcePickerProps {
    className?: string;
    /** Which choices to offer, in this order. Default: device, browser, key, account, agent. */
    kinds?: AISourceKind[];
    /** Props for the key form (providers, allowRemember…). */
    keyForm?: Omit<ApiKeyFormProps, 'className'>;
    /** Account providers to offer. */
    accountProviders?: string[];
    /** Called after the user switched source. */
    onChange?: (kind: AISourceKind) => void;
}
/**
 * Lets the user choose where the AI runs: a model on this device, the browser's built-in AI, their
 * API key, their AI account (several per provider) or the agent on their computer.
 */
export declare function SourcePicker({ className, kinds, keyForm, accountProviders, onChange }: SourcePickerProps): import("react").JSX.Element;
