import { type ReactNode } from 'react';
import type { AISourceKind } from '@ultimate-ai-connector/core';
import { type Labels } from '../labels.js';
import { type ApiKeyFormProps } from './ApiKeyForm.js';
export interface SignInPanelProps {
    className?: string;
    /** Shown above the title, e.g. your app's logo. */
    logo?: ReactNode;
    /** Replace the title / subtitle. */
    title?: ReactNode;
    subtitle?: ReactNode;
    /** Which ways to offer, in this order. Default: account, device, browser, key, agent. */
    kinds?: AISourceKind[];
    /** Account providers to offer. Default: every provider that works here. */
    accountProviders?: string[];
    /** Props for the key form. */
    keyForm?: Omit<ApiKeyFormProps, 'className' | 'onConnected'>;
    /** Called once a source is ready to use. */
    onConnected?: (kind: AISourceKind) => void;
    /** Shown under the options. Default: a privacy note. Pass null for none. */
    footer?: ReactNode;
}
/**
 * A sign-in page for AI, like the "Continue with…" pages of apps: the user's saved accounts first
 * (one click to continue, several per provider), then each account provider, and below an "or"
 * the ways that need no account: this device, the browser's AI, an API key or a local agent.
 */
export declare function SignInPanel({ className, logo, title, subtitle, kinds, accountProviders, keyForm, onConnected, footer }: SignInPanelProps): import("react").JSX.Element;
/** A failed load in words a user can act on: network and storage failures say so instead of the browser's own wording. */
export declare function describeLoadError(error: Error, labels: Labels): string;
