import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { useLabels } from '../context.js';
import { useChat } from '../hooks.js';
import { Markdown } from '../markdown.js';
import { ModelStatus } from './ModelStatus.js';
import { ChatControls } from './ChatControls.js';
import { Icon } from './icons.js';
import { useAISettings } from '../settings.js';
/**
 * A complete chat: messages (Markdown, copy), streaming replies, stop and new chat, with the model and
 * reply controls under the input. It always asks before downloading a model (downloadPolicy 'ask')
 * unless you pass another `downloadPolicy`.
 */
export function ChatWindow({ className, placeholder, status = true, renderContent, markdown = true, header, controls = true, defaultSettings, empty, ...options }) {
    const labels = useLabels();
    // Effort, speed, creativity and reply length live in the engine's shared settings, so the controls and <AISettingsPanel> stay in step.
    const shared = useAISettings(defaultSettings ? {
        effort: defaultSettings.effort ?? null, speed: defaultSettings.speed ?? 'standard',
        ...(defaultSettings.temperature !== undefined ? { temperature: defaultSettings.temperature } : {}),
        ...(defaultSettings.maxTokens !== undefined ? { maxTokens: defaultSettings.maxTokens } : {}),
    } : undefined);
    const settings = {
        effort: shared.settings.effort ?? undefined, speed: shared.settings.speed === 'fast' ? 'fast' : undefined,
        temperature: shared.settings.temperature, maxTokens: shared.settings.maxTokens,
    };
    const setSettings = (next) => shared.set({
        effort: next.effort ?? null, speed: next.speed ?? 'standard',
        ...(next.temperature !== undefined ? { temperature: next.temperature } : {}),
        ...(next.maxTokens !== undefined ? { maxTokens: next.maxTokens } : {}),
    });
    const chat = useChat(options);
    const [input, setInput] = useState('');
    const box = useRef(null);
    const shown = chat.messages.filter(m => m.role !== 'system');
    const last = shown[shown.length - 1];
    const waiting = chat.streaming && last?.role === 'user';
    // Follow the reply to the end of the list, unless the user scrolled up to read. Scroll the list itself:
    // scrollIntoView also scrolls the page, which jumps the whole screen on phones.
    const list = useRef(null);
    const follow = useRef(true);
    const lastTop = useRef(0);
    const onScroll = () => {
        const el = list.current;
        if (!el)
            return;
        // Only moving up stops following: a scroll event from our own scroll can arrive after the reply
        // grew again (its Copy row), and would otherwise read as the user leaving the end.
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 48)
            follow.current = true;
        else if (el.scrollTop < lastTop.current - 1)
            follow.current = false;
        lastTop.current = el.scrollTop;
    };
    useEffect(() => {
        const el = list.current;
        // A new message from the user always brings the list back to the end.
        if (last?.role === 'user')
            follow.current = true;
        if (!el || !follow.current)
            return;
        el.scrollTop = el.scrollHeight;
        lastTop.current = el.scrollTop;
    }, [chat.messages, chat.streaming, last]);
    // The list also gets shorter without a new message (the controls under the input wrap to a second line
    // once usage shows, the keyboard opens): keep the end in view then too.
    useEffect(() => {
        const el = list.current;
        if (!el || typeof ResizeObserver === 'undefined')
            return;
        const observer = new ResizeObserver(() => {
            if (!follow.current)
                return;
            el.scrollTop = el.scrollHeight;
            lastTop.current = el.scrollTop;
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    // The composer grows with its text, up to a few lines.
    useEffect(() => {
        const el = box.current;
        if (!el)
            return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    }, [input]);
    const send = (text) => {
        if (!text.trim() || chat.streaming)
            return;
        setInput('');
        void chat.send(text);
    };
    const content = (text, role) => {
        if (renderContent)
            return renderContent(text, role);
        if (role === 'assistant' && markdown)
            return _jsx(Markdown, { text: text, codeLabel: code => _jsx(CopyButton, { text: code, label: labels.copy, done: labels.copied }) });
        return text;
    };
    return (_jsxs("section", { className: `uac-chat ${className ?? ''}`.trim(), children: [status || header || shown.length ? (_jsxs("header", { className: "uac-chat__header", children: [status ? _jsx(ModelStatus, { className: "uac-status--pill" }) : _jsx("span", {}), _jsxs("span", { className: "uac-chat__actions", children: [header, shown.length > 0 && !chat.streaming ? (_jsxs("button", { type: "button", className: "uac-iconbutton", onClick: chat.clear, "aria-label": labels.newChat, title: labels.newChat, children: [_jsx(Icon, { name: "newChat", size: 16 }), _jsx("span", { children: labels.newChat })] })) : null] })] })) : null, _jsxs("div", { className: "uac-chat__messages", "aria-live": "polite", ref: list, onScroll: onScroll, children: [shown.length === 0 ? (_jsxs("div", { className: "uac-chat__empty", children: [_jsx("span", { className: "uac-chat__logo", "aria-hidden": "true", children: _jsx(Icon, { name: "model", size: 22 }) }), _jsx("h2", { children: empty?.title ?? labels.emptyTitle }), _jsx("p", { children: empty?.body ?? labels.emptyBody }), empty?.suggestions?.length ? (_jsx("div", { className: "uac-chat__suggestions", children: empty.suggestions.map(s => _jsx("button", { type: "button", className: "uac-suggestion", onClick: () => send(s), children: s }, s)) })) : null] })) : null, shown.map((message, index) => message.role === 'user' ? (_jsxs("div", { className: "uac-message uac-message--user", children: [_jsxs("span", { className: "uac-sr", children: [labels.you, ": "] }), _jsx("div", { className: "uac-message__text", children: content(message.content, 'user') })] }, index)) : (_jsxs("div", { className: "uac-message uac-message--assistant", children: [_jsx("span", { className: "uac-message__avatar", "aria-hidden": "true", children: _jsx(Icon, { name: "model", size: 15 }) }), _jsxs("div", { className: "uac-message__body", children: [_jsxs("span", { className: "uac-sr", children: [labels.assistant, ": "] }), _jsx("div", { className: "uac-message__text uac-md", children: content(message.content, 'assistant') }), !(chat.streaming && index === shown.length - 1) && message.content ? (_jsx("div", { className: "uac-message__actions", children: _jsx(CopyButton, { text: message.content, label: labels.copy, done: labels.copied }) })) : null] })] }, index))), waiting ? (_jsxs("div", { className: "uac-message uac-message--assistant", children: [_jsx("span", { className: "uac-message__avatar", "aria-hidden": "true", children: _jsx(Icon, { name: "model", size: 15 }) }), _jsxs("span", { className: "uac-typing", role: "status", "aria-label": labels.loading, children: [_jsx("i", {}), _jsx("i", {}), _jsx("i", {})] })] })) : null, chat.error ? _jsx("p", { className: "uac-error uac-chat__error", role: "alert", children: chat.error.message }) : null] }), _jsxs("div", { className: "uac-chat__footer", children: [_jsxs("form", { className: "uac-chat__input", onSubmit: event => {
                            event.preventDefault();
                            send(input);
                        }, children: [_jsx("textarea", { ref: box, "aria-label": placeholder ?? labels.chatPlaceholder, placeholder: placeholder ?? labels.chatPlaceholder, value: input, rows: 1, onChange: event => setInput(event.target.value), onKeyDown: event => {
                                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                        event.preventDefault();
                                        send(input);
                                    }
                                } }), chat.streaming
                                ? _jsx("button", { type: "button", className: "uac-send uac-send--stop", onClick: chat.stop, "aria-label": labels.stop, title: labels.stop, children: _jsx(Icon, { name: "stop", size: 14 }) })
                                : _jsx("button", { type: "submit", className: "uac-send", disabled: !input.trim(), "aria-label": labels.send, title: labels.send, children: _jsx(Icon, { name: "send", size: 18 }) })] }), controls ? _jsx(ChatControls, { ...(typeof controls === 'object' ? controls : {}), value: settings, onChange: setSettings }) : null, _jsx("p", { className: "uac-chat__hint", children: labels.composerHint })] })] }));
}
function CopyButton({ text, label, done }) {
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!copied)
            return;
        const timer = setTimeout(() => setCopied(false), 1500);
        return () => clearTimeout(timer);
    }, [copied]);
    return (_jsxs("button", { type: "button", className: "uac-iconbutton uac-iconbutton--small", "aria-label": copied ? done : label, title: copied ? done : label, onClick: () => {
            void globalThis.navigator?.clipboard?.writeText(text).then(() => setCopied(true), () => undefined);
        }, children: [_jsx(Icon, { name: copied ? 'check' : 'copy', size: 14 }), _jsx("span", { children: copied ? done : label })] }));
}
//# sourceMappingURL=ChatWindow.js.map