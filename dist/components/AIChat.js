import { jsxs as _jsxs, jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { useLabels } from '../context.js';
import { useAIState } from '../hooks.js';
import { AISettingsPanel } from './AISettingsPanel.js';
import { ChatWindow } from './ChatWindow.js';
import { Loader } from './Loader.js';
import { Icon } from './icons.js';
import { PrivacyNotice } from './PrivacyNotice.js';
import { SignInPanel } from './SignInPanel.js';
/**
 * A complete AI chat in one component: a sign-in page until a source is ready, a loader while a model
 * loads (the download question shows first), then the chat with its settings and a way to switch source.
 *
 *   <AIProvider engine={ai}><AIChat /></AIProvider>
 */
export function AIChat({ className, signIn, chat, settings = true, privacyNotice = false, header }) {
    const labels = useLabels();
    const state = useAIState();
    const [choosing, setChoosing] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    // Once the chat has been shown it stays: picking another model in the chat leaves the engine idle until
    // the next message, and a reload shows its progress in the chat's status pill. Unmounting the chat
    // there would drop the conversation and look like a sign-out.
    const [connected, setConnected] = useState(false);
    useEffect(() => {
        if (state.status === 'ready')
            setConnected(true);
        else if (state.status === 'needs-sign-in')
            setConnected(false);
    }, [state.status]);
    const ready = state.status === 'ready' || state.status === 'needs-consent' && Boolean(state.config)
        || connected && state.status !== 'needs-sign-in';
    let body;
    if (choosing) {
        body = (_jsxs("div", { className: "uac-aichat__signin", children: [_jsxs("button", { type: "button", className: "uac-signin__back uac-aichat__cancel", onClick: () => setChoosing(false), children: ["\u2190 ", labels.back] }), _jsx(SignInPanel, { ...signIn, onConnected: () => setChoosing(false) })] }));
    }
    else if (!ready && (state.status === 'loading' || state.status === 'needs-consent')) {
        body = _jsx(Loader, { block: true, size: "lg", label: state.status === 'needs-consent' ? labels['needs-consent'] : state.progress?.text ?? labels.loading, progress: state.status === 'loading' ? state.progress?.progress : undefined });
    }
    else if (!ready) {
        body = (_jsx("div", { className: "uac-aichat__signin", children: _jsx(SignInPanel, { ...signIn }) }));
    }
    else {
        body = (_jsxs("div", { className: "uac-aichat__main", children: [_jsx(ChatWindow, { ...chat, className: "uac-aichat__chat", header: (_jsxs(_Fragment, { children: [header, settings ? (_jsxs("button", { type: "button", className: `uac-iconbutton${showSettings ? ' uac-iconbutton--on' : ''}`, "aria-expanded": showSettings, onClick: () => setShowSettings(v => !v), children: [_jsx(Icon, { name: "gear", size: 16 }), _jsx("span", { children: labels.settings })] })) : null, _jsxs("button", { type: "button", className: "uac-iconbutton", onClick: () => setChoosing(true), children: [_jsx(Icon, { name: "swap", size: 16 }), _jsx("span", { children: labels.changeSource })] })] })) }), settings && showSettings ? _jsx("aside", { className: "uac-aichat__settings", "aria-label": labels.settings, children: _jsx(AISettingsPanel, {}) }) : null] }));
    }
    return (_jsxs("div", { className: `uac-aichat ${className ?? ''}`.trim(), "data-testid": "uac-aichat", children: [body, privacyNotice ? _jsx(PrivacyNotice, { ...(typeof privacyNotice === 'object' ? privacyNotice : {}) }) : null] }));
}
//# sourceMappingURL=AIChat.js.map