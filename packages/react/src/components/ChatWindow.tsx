import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLabels } from '../context.js';
import { useChat, type ChatOptions } from '../hooks.js';
import { Markdown } from '../markdown.js';
import { ModelStatus } from './ModelStatus.js';
import { ChatControls, type ChatControlsProps, type ChatSettings } from './ChatControls.js';
import { Icon } from './icons.js';
import { useAISettings } from '../settings.js';

export interface ChatWindowProps extends ChatOptions {
    className?: string;
    placeholder?: string;
    /** Show the status pill above the messages (default true). */
    status?: boolean;
    /** Render a message's text yourself. Default: Markdown for replies, plain text for your messages. */
    renderContent?: (content: string, role: 'user' | 'assistant') => ReactNode;
    /** Render replies as Markdown (default true; ignored when `renderContent` is given). */
    markdown?: boolean;
    /** Extra controls in the header (e.g. a button that opens a SourcePicker). */
    header?: ReactNode;
    /**
     * The model picker, effort, speed, options and context meter under the input (default true); pass
     * an object to set ChatControls' props, or false to hide them.
     */
    controls?: boolean | Partial<Omit<ChatControlsProps, 'value' | 'onChange'>>;
    /** Starting effort, speed, creativity and reply length, used when the engine has no settings yet (shared with useAISettings and <AISettingsPanel>). */
    defaultSettings?: ChatSettings;
    /** Shown on the empty chat: a title, a line under it, and prompts to start with. */
    empty?: { title?: ReactNode; body?: ReactNode; suggestions?: string[] };
}

/**
 * A complete chat: messages (Markdown, copy), streaming replies, stop and new chat, with the model and
 * reply controls under the input. It always asks before downloading a model (downloadPolicy 'ask')
 * unless you pass another `downloadPolicy`.
 */
export function ChatWindow({ className, placeholder, status = true, renderContent, markdown = true, header, controls = true, defaultSettings, empty, ...options }: ChatWindowProps) {
    const labels = useLabels();
    // Effort, speed, creativity and reply length live in the engine's shared settings, so the controls and <AISettingsPanel> stay in step.
    const shared = useAISettings(defaultSettings ? {
        effort: defaultSettings.effort ?? null, speed: defaultSettings.speed ?? 'standard',
        ...(defaultSettings.temperature !== undefined ? { temperature: defaultSettings.temperature } : {}),
        ...(defaultSettings.maxTokens !== undefined ? { maxTokens: defaultSettings.maxTokens } : {}),
    } : undefined);
    const settings: ChatSettings = {
        effort: shared.settings.effort ?? undefined, speed: shared.settings.speed === 'fast' ? 'fast' : undefined,
        temperature: shared.settings.temperature, maxTokens: shared.settings.maxTokens,
    };
    const setSettings = (next: ChatSettings) => shared.set({
        effort: next.effort ?? null, speed: next.speed ?? 'standard',
        ...(next.temperature !== undefined ? { temperature: next.temperature } : {}),
        ...(next.maxTokens !== undefined ? { maxTokens: next.maxTokens } : {}),
    });
    const chat = useChat(options);
    const [input, setInput] = useState('');
    const box = useRef<HTMLTextAreaElement>(null);
    const shown = chat.messages.filter(m => m.role !== 'system');
    const last = shown[shown.length - 1];
    const waiting = chat.streaming && last?.role === 'user';

    // Follow the reply to the end of the list, unless the user scrolled up to read. Scroll the list itself:
    // scrollIntoView also scrolls the page, which jumps the whole screen on phones.
    const list = useRef<HTMLDivElement>(null);
    const follow = useRef(true);
    const lastTop = useRef(0);
    const onScroll = () => {
        const el = list.current;
        if (!el) return;
        // Only moving up stops following: a scroll event from our own scroll can arrive after the reply
        // grew again (its Copy row), and would otherwise read as the user leaving the end.
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 48) follow.current = true;
        else if (el.scrollTop < lastTop.current - 1) follow.current = false;
        lastTop.current = el.scrollTop;
    };
    useEffect(() => {
        const el = list.current;
        // A new message from the user always brings the list back to the end.
        if (last?.role === 'user') follow.current = true;
        if (!el || !follow.current) return;
        el.scrollTop = el.scrollHeight;
        lastTop.current = el.scrollTop;
    }, [chat.messages, chat.streaming, last]);
    // The list also gets shorter without a new message (the controls under the input wrap to a second line
    // once usage shows, the keyboard opens): keep the end in view then too.
    useEffect(() => {
        const el = list.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => {
            if (!follow.current) return;
            el.scrollTop = el.scrollHeight;
            lastTop.current = el.scrollTop;
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    // The composer grows with its text, up to a few lines.
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    }, [input]);

    const send = (text: string) => {
        if (!text.trim() || chat.streaming) return;
        setInput('');
        void chat.send(text);
    };

    const content = (text: string, role: 'user' | 'assistant') => {
        if (renderContent) return renderContent(text, role);
        if (role === 'assistant' && markdown) return <Markdown text={text} codeLabel={code => <CopyButton text={code} label={labels.copy} done={labels.copied} />} />;
        return text;
    };

    return (
        <section className={`uac-chat ${className ?? ''}`.trim()}>
            {status || header || shown.length ? (
                <header className="uac-chat__header">
                    {status ? <ModelStatus className="uac-status--pill" /> : <span />}
                    <span className="uac-chat__actions">
                        {header}
                        {shown.length > 0 && !chat.streaming ? (
                            <button type="button" className="uac-iconbutton" onClick={chat.clear} aria-label={labels.newChat} title={labels.newChat}>
                                <Icon name="newChat" size={16} /><span>{labels.newChat}</span>
                            </button>
                        ) : null}
                    </span>
                </header>
            ) : null}
            <div className="uac-chat__messages" aria-live="polite" ref={list} onScroll={onScroll}>
                {shown.length === 0 ? (
                    <div className="uac-chat__empty">
                        <span className="uac-chat__logo" aria-hidden="true"><Icon name="model" size={22} /></span>
                        <h2>{empty?.title ?? labels.emptyTitle}</h2>
                        <p>{empty?.body ?? labels.emptyBody}</p>
                        {empty?.suggestions?.length ? (
                            <div className="uac-chat__suggestions">
                                {empty.suggestions.map(s => <button key={s} type="button" className="uac-suggestion" onClick={() => send(s)}>{s}</button>)}
                            </div>
                        ) : null}
                    </div>
                ) : null}
                {shown.map((message, index) => message.role === 'user' ? (
                    <div key={index} className="uac-message uac-message--user">
                        <span className="uac-sr">{labels.you}: </span>
                        <div className="uac-message__text">{content(message.content, 'user')}</div>
                    </div>
                ) : (
                    <div key={index} className="uac-message uac-message--assistant">
                        <span className="uac-message__avatar" aria-hidden="true"><Icon name="model" size={15} /></span>
                        <div className="uac-message__body">
                            <span className="uac-sr">{labels.assistant}: </span>
                            <div className="uac-message__text uac-md">{content(message.content, 'assistant')}</div>
                            {!(chat.streaming && index === shown.length - 1) && message.content ? (
                                <div className="uac-message__actions"><CopyButton text={message.content} label={labels.copy} done={labels.copied} /></div>
                            ) : null}
                        </div>
                    </div>
                ))}
                {waiting ? (
                    <div className="uac-message uac-message--assistant">
                        <span className="uac-message__avatar" aria-hidden="true"><Icon name="model" size={15} /></span>
                        <span className="uac-typing" role="status" aria-label={labels.loading}><i /><i /><i /></span>
                    </div>
                ) : null}
                {chat.error ? <p className="uac-error uac-chat__error" role="alert">{chat.error.message}</p> : null}
            </div>
            <div className="uac-chat__footer">
                <form className="uac-chat__input" onSubmit={event => {
                    event.preventDefault();
                    send(input);
                }}>
                    <textarea
                        ref={box}
                        aria-label={placeholder ?? labels.chatPlaceholder}
                        placeholder={placeholder ?? labels.chatPlaceholder}
                        value={input}
                        rows={1}
                        onChange={event => setInput(event.target.value)}
                        onKeyDown={event => {
                            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                event.preventDefault();
                                send(input);
                            }
                        }}
                    />
                    {chat.streaming
                        ? <button type="button" className="uac-send uac-send--stop" onClick={chat.stop} aria-label={labels.stop} title={labels.stop}><Icon name="stop" size={14} /></button>
                        : <button type="submit" className="uac-send" disabled={!input.trim()} aria-label={labels.send} title={labels.send}><Icon name="send" size={18} /></button>}
                </form>
                {controls ? <ChatControls {...(typeof controls === 'object' ? controls : {})} value={settings} onChange={setSettings} /> : null}
                <p className="uac-chat__hint">{labels.composerHint}</p>
            </div>
        </section>
    );
}

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 1500);
        return () => clearTimeout(timer);
    }, [copied]);
    return (
        <button
            type="button"
            className="uac-iconbutton uac-iconbutton--small"
            aria-label={copied ? done : label}
            title={copied ? done : label}
            onClick={() => {
                void globalThis.navigator?.clipboard?.writeText(text).then(() => setCopied(true), () => undefined);
            }}
        >
            <Icon name={copied ? 'check' : 'copy'} size={14} /><span>{copied ? done : label}</span>
        </button>
    );
}
