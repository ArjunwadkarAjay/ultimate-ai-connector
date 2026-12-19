import { useEffect, useState, type ReactNode } from 'react';
import { useLabels } from '../context.js';
import { useAIState } from '../hooks.js';
import { AISettingsPanel } from './AISettingsPanel.js';
import { ChatWindow, type ChatWindowProps } from './ChatWindow.js';
import { Loader } from './Loader.js';
import { Icon } from './icons.js';
import { PrivacyNotice, type PrivacyNoticeProps } from './PrivacyNotice.js';
import { SignInPanel, type SignInPanelProps } from './SignInPanel.js';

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
export function AIChat({ className, signIn, chat, settings = true, privacyNotice = false, header }: AIChatProps) {
    const labels = useLabels();
    const state = useAIState();
    const [choosing, setChoosing] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    // Once the chat has been shown it stays: picking another model in the chat leaves the engine idle until
    // the next message, and a reload shows its progress in the chat's status pill. Unmounting the chat
    // there would drop the conversation and look like a sign-out.
    const [connected, setConnected] = useState(false);
    useEffect(() => {
        if (state.status === 'ready') setConnected(true);
        else if (state.status === 'needs-sign-in') setConnected(false);
    }, [state.status]);
    const ready = state.status === 'ready' || state.status === 'needs-consent' && Boolean(state.config)
        || connected && state.status !== 'needs-sign-in';

    let body: ReactNode;
    if (choosing) {
        body = (
            <div className="uac-aichat__signin">
                <button type="button" className="uac-signin__back uac-aichat__cancel" onClick={() => setChoosing(false)}>← {labels.back}</button>
                <SignInPanel {...signIn} onConnected={() => setChoosing(false)} />
            </div>
        );
    } else if (!ready && (state.status === 'loading' || state.status === 'needs-consent')) {
        body = <Loader block size="lg" label={state.status === 'needs-consent' ? labels['needs-consent'] : state.progress?.text ?? labels.loading} progress={state.status === 'loading' ? state.progress?.progress : undefined} />;
    } else if (!ready) {
        body = (
            <div className="uac-aichat__signin">
                <SignInPanel {...signIn} />
            </div>
        );
    } else {
        body = (
            <div className="uac-aichat__main">
                <ChatWindow
                    {...chat}
                    className="uac-aichat__chat"
                    header={(
                        <>
                            {header}
                            {settings ? (
                                <button type="button" className={`uac-iconbutton${showSettings ? ' uac-iconbutton--on' : ''}`} aria-expanded={showSettings} onClick={() => setShowSettings(v => !v)}>
                                    <Icon name="gear" size={16} /><span>{labels.settings}</span>
                                </button>
                            ) : null}
                            <button type="button" className="uac-iconbutton" onClick={() => setChoosing(true)}>
                                <Icon name="swap" size={16} /><span>{labels.changeSource}</span>
                            </button>
                        </>
                    )}
                />
                {settings && showSettings ? <aside className="uac-aichat__settings" aria-label={labels.settings}><AISettingsPanel /></aside> : null}
            </div>
        );
    }

    return (
        <div className={`uac-aichat ${className ?? ''}`.trim()} data-testid="uac-aichat">
            {body}
            {privacyNotice ? <PrivacyNotice {...(typeof privacyNotice === 'object' ? privacyNotice : {})} /> : null}
        </div>
    );
}
