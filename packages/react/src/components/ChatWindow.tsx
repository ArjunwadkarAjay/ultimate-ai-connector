import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLabels } from '../context.js';
import { useChat, type ChatOptions } from '../hooks.js';
import { ModelStatus } from './ModelStatus.js';
import { ChatControls, type ChatControlsProps, type ChatSettings } from './ChatControls.js';
import { useAISettings } from '../settings.js';

export interface ChatWindowProps extends ChatOptions {
    className?: string;
    placeholder?: string;
    /** Show the status line above the messages (default true). */
    status?: boolean;
    /** Render a message's text, e.g. with a Markdown renderer. Default: plain text. */
    renderContent?: (content: string, role: 'user' | 'assistant') => ReactNode;
    /** Extra controls in the header (e.g. a button that opens a SourcePicker). */
    header?: ReactNode;
    /**
     * The model picker, effort, speed and context meter under the input (default true); pass an
     * object to set ChatControls' props, or false to hide them.
     */
    controls?: boolean | Partial<Omit<ChatControlsProps, 'value' | 'onChange'>>;
    /** Starting effort and speed, used when the engine has no settings yet (shared with useAISettings and <AISettingsPanel>). */
    defaultSettings?: ChatSettings;
}

/**
 * A complete chat: messages, streaming replies, stop and clear. It always asks before downloading
 * a model (downloadPolicy 'ask') unless you pass another `downloadPolicy`.
 */
export function ChatWindow({ className, placeholder, status = true, renderContent, header, controls = true, defaultSettings, ...options }: ChatWindowProps) {
    const labels = useLabels();
    // Effort and speed live in the engine's shared settings, so the controls and <AISettingsPanel> stay in step.
    const shared = useAISettings(defaultSettings ? { effort: defaultSettings.effort ?? null, speed: defaultSettings.speed ?? 'standard' } : undefined);
    const settings: ChatSettings = { effort: shared.settings.effort ?? undefined, speed: shared.settings.speed === 'fast' ? 'fast' : undefined };
    const setSettings = (next: ChatSettings) => shared.set({ effort: next.effort ?? null, speed: next.speed ?? 'standard' });
    const chat = useChat(options);
    const [input, setInput] = useState('');
    const end = useRef<HTMLDivElement>(null);

    useEffect(() => {
        end.current?.scrollIntoView?.({ block: 'end' });
    }, [chat.messages]);

    const submit = () => {
        const text = input;
        setInput('');
        void chat.send(text);
    };

    return (
        <section className={`uac-chat ${className ?? ''}`.trim()}>
            {status || header ? (
                <header className="uac-chat__header">
                    {status ? <ModelStatus /> : null}
                    {header}
                </header>
            ) : null}
            <div className="uac-chat__messages" aria-live="polite">
                {chat.messages.filter(m => m.role !== 'system').map((message, index) => (
                    <div key={index} className={`uac-message uac-message--${message.role}`}>
                        <span className="uac-message__who">{message.role === 'user' ? labels.you : labels.assistant}</span>
                        <div className="uac-message__text">{renderContent ? renderContent(message.content, message.role as 'user' | 'assistant') : message.content}</div>
                    </div>
                ))}
                {chat.error ? <p className="uac-error" role="alert">{chat.error.message}</p> : null}
                <div ref={end} />
            </div>
            <form className="uac-chat__input" onSubmit={event => {
                event.preventDefault();
                submit();
            }}>
                <textarea
                    aria-label={placeholder ?? labels.chatPlaceholder}
                    placeholder={placeholder ?? labels.chatPlaceholder}
                    value={input}
                    rows={2}
                    onChange={event => setInput(event.target.value)}
                    onKeyDown={event => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault();
                            submit();
                        }
                    }}
                />
                {chat.streaming
                    ? <button type="button" className="uac-button" onClick={chat.stop}>{labels.stop}</button>
                    : <button type="submit" className="uac-button uac-button--primary" disabled={!input.trim()}>{labels.send}</button>}
                {chat.messages.length > 0 && !chat.streaming ? <button type="button" className="uac-button uac-button--quiet" onClick={chat.clear}>{labels.clear}</button> : null}
            </form>
            {controls ? <ChatControls {...(typeof controls === 'object' ? controls : {})} value={settings} onChange={setSettings} /> : null}
        </section>
    );
}
