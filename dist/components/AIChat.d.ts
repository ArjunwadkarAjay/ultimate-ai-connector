import { type ReactNode } from 'react';
import { type ChatWindowProps } from './ChatWindow.js';
import { type PrivacyNoticeProps } from './PrivacyNotice.js';
import { type SignInPanelProps } from './SignInPanel.js';
export interface AIChatProps {
    className?: string;
    /** Props for the sign-in panel shown until a source is ready (logo, title, which ways to offer…). */
    signIn?: Omit<SignInPanelProps, 'onConnected'>;
    /** Props for the chat (systemPrompt, renderContent…). */
    chat?: Omit<ChatWindowProps, 'header' | 'className'>;
    /** Offer the settings panel from the chat header (default true). */
    settings?: boolean;
    /** Show the storage notice until the user chooses (default false: show <PrivacyNotice> once per app instead). */
    privacyNotice?: boolean | PrivacyNoticeProps;
    /** Extra controls in the chat header. */
    header?: ReactNode;
}
/**
 * A complete AI chat in one component: a sign-in page until a source is ready, a loader while a model
 * loads (the download question shows first), then the chat with its settings and a way to switch source.
 *
 *   <AIProvider engine={ai}><AIChat /></AIProvider>
 */
export declare function AIChat({ className, signIn, chat, settings, privacyNotice, header }: AIChatProps): import("react").JSX.Element;
