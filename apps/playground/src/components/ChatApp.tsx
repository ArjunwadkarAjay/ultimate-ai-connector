import React, { useRef, useEffect, useState } from 'react';
import { extractTextFromFile } from '../utils/document-upload';
import { marked } from 'marked';
import { Paperclip, ArrowUp, History, SquarePen, Trash2, X, Cpu, KeyRound, UserRound, Laptop, Check, Copy, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Hint } from '@/prefs';
import { useT } from '@/prefsContext';
import { AIProvider, allowsStorage, ChatControls, Loader, type ChatSettings } from '@ultimate-ai-connector/react';
import { clearChats, deleteChat, getChat, listChats, newChatId, saveChat, titleOf, type SavedChat, type StoredMessage } from '@/lib/chatStore';

interface ChatAppProps {
    engine: any;
    selectedEngine: string;
    setSelectedEngine: (e: string) => void;
    selectedModel: string;
    setSelectedModel: (m: string) => void;
    isInitializing: boolean;
    handleInitBridge: () => void;
    handleDisposeBridge: () => void;
    chatMessages: { role: 'user' | 'ai' | 'system', content: string, info?: string, parsedContent?: string }[];
    setChatMessages: React.Dispatch<React.SetStateAction<{ role: 'user' | 'ai' | 'system', content: string, info?: string, parsedContent?: string }[]>>;
    generationOptions?: any;
    /** Which kind of connection is selected: device, http-api, account or acp. Shapes the empty screen. */
    connectionType: string;
    /** Name of the model once connected. */
    modelName?: string;
    /** Called after each reply so the sidebar can show its speed. */
    onGenerated?: () => void;
    /** Shown on the empty screen while nothing is connected (a sign-in panel). */
    signIn?: React.ReactNode;
    /** Effort and speed, shared with the sidebar; the controls under the input change them. */
    chatSettings?: ChatSettings;
    onChatSettings?: (next: ChatSettings) => void;
}

const EMPTY_KEY: Record<string, string> = { device: 'device', 'http-api': 'http', account: 'account', acp: 'acp' };
const EMPTY_ICON: Record<string, typeof Cpu> = { device: Cpu, 'http-api': KeyRound, account: UserRound, acp: Laptop };

export function ChatApp({
    engine, chatMessages, setChatMessages, generationOptions, connectionType, modelName, onGenerated, signIn, chatSettings, onChatSettings
}: ChatAppProps) {
    const t = useT();
    const [chatId, setChatId] = useState<string>(() => newChatId());
    const [createdAt, setCreatedAt] = useState(() => Date.now());
    const [streaming, setStreaming] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [saved, setSaved] = useState<SavedChat[]>([]);
    const [confirmClear, setConfirmClear] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [chatInput, setChatInput] = useState('');
    const [isThinking, setIsThinking] = useState(false);
    const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
    const chatMessagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const [copied, setCopied] = useState<number | null>(null);

    // The input grows with what is typed (up to a limit) and goes back to one line after sending.
    useEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    }, [chatInput]);

    const copyMessage = async (index: number, text: string) => {
        try { await navigator.clipboard.writeText(text); setCopied(index); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ }
    };

    useEffect(() => {
        // Follow the conversation only once there is one: the empty screen (with the sign-in card) starts at the top.
        // Scroll the message list itself; scrollIntoView would also scroll the page, which cannot be scrolled back on phones.
        if (chatMessages.length === 0 && !isThinking) return;
        const viewport = chatMessagesEndRef.current?.closest('[data-radix-scroll-area-viewport]') as HTMLElement | null;
        if (viewport) viewport.scrollTop = viewport.scrollHeight;
    }, [chatMessages, isThinking]);

    const refreshHistory = async () => { try { setSaved(await listChats()); } catch { setSaved([]); } };
    useEffect(() => { if (historyOpen) void refreshHistory(); }, [historyOpen]);

    // Save the conversation in this browser's IndexedDB once a reply has finished (not on every streamed word).
    useEffect(() => {
        const messages: StoredMessage[] = chatMessages.filter(m => m.content.trim() || m.parsedContent);
        if (!messages.some(m => m.role === 'user') || streaming || isThinking) return;
        const timer = setTimeout(() => {
            saveChat({ id: chatId, title: titleOf(messages), connection: connectionType, model: modelName, createdAt, updatedAt: Date.now(), messages }, () => allowsStorage('history'))
                .then(ok => { setSaveError(ok ? '' : t('notSaved')); if (historyOpen) void refreshHistory(); })
                .catch(err => setSaveError(err?.message ?? String(err)));
        }, 0);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chatMessages, streaming, isThinking]);

    const startNewChat = () => {
        if (streaming) return;
        setChatMessages([]);
        setChatId(newChatId());
        setCreatedAt(Date.now());
        setHistoryOpen(false);
    };
    const openSaved = async (id: string) => {
        if (streaming) return;
        const chat = await getChat(id);
        if (!chat) return;
        setChatMessages(chat.messages);
        setChatId(chat.id);
        setCreatedAt(chat.createdAt);
        setHistoryOpen(false);
    };
    const removeSaved = async (id: string) => {
        await deleteChat(id);
        if (id === chatId) startNewChat();
        await refreshHistory();
    };
    const removeAll = async () => {
        await clearChats();
        setConfirmClear(false);
        setChatMessages([]);
        setChatId(newChatId());
        setCreatedAt(Date.now());
        await refreshHistory();
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newFiles = Array.from(e.target.files);
            setUploadedFiles(prev => [...prev, ...newFiles]);
        }
    };

    const removeFile = (name: string) => {
        setUploadedFiles(prev => prev.filter(f => f.name !== name));
    };

    const handleChatSend = async () => {
        if ((!chatInput.trim() && uploadedFiles.length === 0) || !engine) return;

        const userMsg = chatInput.trim();
        setChatInput('');
        setIsThinking(true);

        if (userMsg) {
            setChatMessages(prev => [...prev, {
                role: 'user',
                content: userMsg,
                info: new Date().toLocaleTimeString()
            }]);
        }

        let fileContext = '';
        if (uploadedFiles.length > 0) {
            setChatMessages(prev => [...prev, { role: 'system', content: t('extracting') }]);
            try {
                const fileContents = await Promise.all(uploadedFiles.map(async file => {
                    const text = await extractTextFromFile(file);
                    return `--- Content from ${file.name} ---\n${text}`;
                }));
                fileContext = fileContents.join('\n\n');
                setChatMessages(prev => {
                    const next = [...prev];
                    // Replace the "Extracting..." message with the final result
                    next[next.length - 1] = {
                        role: 'system',
                        content: t('extracted'),
                        parsedContent: fileContext
                    };
                    return next;
                });
                setUploadedFiles([]);
            } catch (err: any) {
                setChatMessages(prev => {
                    const next = [...prev];
                    next[next.length - 1] = { role: 'system', content: `📄 Document extraction failed: ${err.message}` };
                    return next;
                });
            }
        }

        const startTime = performance.now();

        try {
            const question = userMsg || (fileContext ? 'Please summarize the document and provide key takeaways.' : '');
            const systemPrompt = fileContext
                ? `Review the following document and answer the user's question.\n\n<document>\n${fileContext}\n</document>`
                : undefined;
            const messages = chatMessages
                .filter(message => message.role === 'user' || message.role === 'ai')
                .filter(message => message.content.trim())
                .map(message => ({
                    role: message.role === 'ai' ? 'assistant' as const : 'user' as const,
                    content: message.content,
                }));

            // Add an empty AI message to stream into
            setChatMessages(prev => [...prev, {
                role: 'ai',
                content: '',
                info: '…'
            }]);

            setIsThinking(false);

            setStreaming(true);
            let streamedContent = '';
            for await (const chunk of engine.generateStream(question, {
                ...generationOptions,
                messages,
                systemPrompt,
                maxTokens: generationOptions?.maxTokens || 1024,
            })) {
                streamedContent += chunk;

                // Update the last message (the AI response) with new chunks
                setChatMessages(prev => {
                    const newMsgs = [...prev];
                    const lastIdx = newMsgs.length - 1;
                    if (newMsgs[lastIdx].role === 'ai') {
                        newMsgs[lastIdx] = {
                            ...newMsgs[lastIdx],
                            content: streamedContent
                        };
                    }
                    return newMsgs;
                });
            }

            const timeTaken = performance.now() - startTime;

            // Finalize the generation time info
            setChatMessages(prev => {
                const newMsgs = [...prev];
                const lastIdx = newMsgs.length - 1;
                if (newMsgs[lastIdx].role === 'ai') {
                    newMsgs[lastIdx] = {
                        ...newMsgs[lastIdx],
                        info: `${new Date().toLocaleTimeString()} · ${t('generatedIn', { s: (timeTaken / 1000).toFixed(2) })}`
                    };
                }
                return newMsgs;
            });

            setStreaming(false);
            onGenerated?.();
        } catch (err: any) {
            setStreaming(false);
            setIsThinking(false);
            setChatMessages(prev => [...prev, { role: 'system', content: `Error: ${err.message}` }]);
        }
    };

    const renderMessageContent = (content: string) => ({ __html: marked.parse(content) as string });
    const canSend = Boolean(engine) && !isThinking && !streaming && (chatInput.trim() !== '' || uploadedFiles.length > 0);
    const hasUserMessage = chatMessages.some(m => m.role === 'user');
    const key = EMPTY_KEY[connectionType] ?? 'device';
    const ConnIcon = EMPTY_ICON[connectionType] ?? Cpu;

    return (
        <div className="relative flex h-full flex-col overflow-hidden">

            {/* Top bar: what this chat is, and where it runs */}
            <div className="flex items-center justify-between gap-3 px-1 pb-3">
                <div className="flex min-w-0 items-center gap-2">
                    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${engine ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-muted/50 text-muted-foreground'}`}>
                        <ConnIcon size={12} aria-hidden />
                        {engine ? (modelName ?? t('connected')) : t('notConnectedShort')}
                    </span>
                    <p className="min-w-0 truncate text-xs text-muted-foreground" aria-live="polite">
                        {hasUserMessage ? titleOf(chatMessages) : ''}
                        {saveError ? <span className="ml-2 text-destructive">{saveError}</span> : null}
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={startNewChat} disabled={streaming} data-testid="new-chat"><SquarePen size={14} /> <span className="hidden sm:inline">{t('newChat')}</span></Button>
                    <Button variant={historyOpen ? 'secondary' : 'ghost'} size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setHistoryOpen(open => !open)} aria-expanded={historyOpen} data-testid="history-toggle"><History size={14} /> <span className="hidden sm:inline">{t('history')}</span></Button>
                </div>
            </div>

            {historyOpen && (
                <aside className="absolute right-0 top-11 bottom-0 z-20 flex w-full max-w-xs flex-col rounded-xl border border-border bg-popover shadow-xl" aria-label={t('history')} data-testid="history-panel">
                    <div className="flex items-center justify-between border-b border-border px-3 py-2">
                        <h3 className="flex items-center gap-1 text-sm font-semibold">{t('history')} <Hint>{t('historyNote')}</Hint></h3>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setHistoryOpen(false)} aria-label={t('cancel')}><X size={14} /></Button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-2">
                        {saved.length === 0 ? <p className="p-3 text-xs text-muted-foreground">{allowsStorage('history') ? t('historyEmpty') : t('historyOff')}</p> : (
                            <ul className="space-y-1.5">
                                {saved.map(chat => (
                                    <li key={chat.id} className={`rounded-lg border p-2 ${chat.id === chatId ? 'border-primary bg-primary/10' : 'border-border/60'}`}>
                                        <button type="button" onClick={() => void openSaved(chat.id)} className="block w-full text-left" data-testid="history-open">
                                            <span className="block truncate text-xs font-medium">{chat.title}</span>
                                            <span className="block text-[10px] text-muted-foreground">{new Date(chat.updatedAt).toLocaleString()} · {t('messagesN', { n: chat.messages.length })}{chat.model ? ` · ${chat.model}` : ''}</span>
                                        </button>
                                        <button type="button" onClick={() => void removeSaved(chat.id)} className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground hover:text-destructive" aria-label={`${t('deleteChat')}: ${chat.title}`}><Trash2 size={11} /> {t('deleteChat')}</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    {saved.length > 0 && (
                        <div className="border-t border-border p-2">
                            {confirmClear ? (
                                <div className="space-y-2">
                                    <p className="text-xs">{t('confirmClear', { n: saved.length })}</p>
                                    <div className="flex gap-2">
                                        <Button size="sm" variant="destructive" className="flex-1" onClick={() => void removeAll()} data-testid="history-clear-confirm">{t('yes')}</Button>
                                        <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirmClear(false)}>{t('cancel')}</Button>
                                    </div>
                                </div>
                            ) : (
                                <Button size="sm" variant="outline" className="w-full" onClick={() => setConfirmClear(true)} data-testid="history-clear"><Trash2 size={12} /> {t('clearAll')}</Button>
                            )}
                        </div>
                    )}
                </aside>
            )}

            {/* Conversation */}
            <ScrollArea className="flex-1">
                <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-1 pb-6" id="chatMessages">

                    {chatMessages.length === 0 && (
                        <div data-testid={`empty-${key}`} className="mt-8 flex flex-col items-center text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
                            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary"><ConnIcon size={26} aria-hidden /></div>
                            <h2 className="mb-2 text-2xl font-bold tracking-tight">{t(`emptyTitle_${key}`)}</h2>
                            <p className="mx-auto mb-4 max-w-md text-sm leading-relaxed text-muted-foreground">{t(`emptyBody_${key}`)}</p>
                            <ul className="mb-6 flex flex-wrap justify-center gap-2">
                                {t(`emptyPoints_${key}`).split('|').map(point => (
                                    <li key={point} className="flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs text-muted-foreground"><Check size={12} className="text-primary" aria-hidden />{point}</li>
                                ))}
                            </ul>
                            {engine ? (
                                <div className="w-full max-w-xl">
                                    <p className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">{t('tryAsking')}</p>
                                    <div className="grid gap-2 sm:grid-cols-3">
                                        {['sugg1', 'sugg2', 'sugg3'].map(k => (
                                            <button key={k} type="button" onClick={() => { setChatInput(t(k)); inputRef.current?.focus(); }}
                                                className="rounded-xl border border-border bg-card px-3 py-2.5 text-left text-xs transition-colors hover:border-primary hover:bg-accent">{t(k)}</button>
                                        ))}
                                    </div>
                                </div>
                            ) : signIn ? (
                                <div className="w-full" data-testid="chat-sign-in">{signIn}</div>
                            ) : (
                                <p className="rounded-lg border border-dashed border-border px-4 py-2 text-xs text-muted-foreground" role="status">{t('needConnect')}</p>
                            )}
                        </div>
                    )}

                    <AnimatePresence initial={false}>
                        {chatMessages.map((msg, i) => (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.2 }}
                                key={i}
                                className={`group/msg flex w-full gap-3 ${msg.role === 'user' ? 'justify-end' : msg.role === 'system' ? 'justify-center' : 'justify-start'}`}
                            >
                                {msg.role === 'ai' && (
                                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden><Sparkles size={14} /></div>
                                )}
                                <div className={
                                    msg.role === 'user'
                                        ? 'max-w-[85%] rounded-2xl rounded-tr-md bg-primary px-4 py-2.5 text-sm leading-relaxed text-primary-foreground'
                                        : msg.role === 'system'
                                            ? msg.parsedContent
                                                ? 'w-full max-w-2xl rounded-xl border border-border bg-card p-4 text-sm'
                                                : 'rounded-full border border-border/60 bg-muted px-3 py-1 text-xs text-muted-foreground'
                                            : 'min-w-0 max-w-[92%] text-sm leading-relaxed'
                                }>
                                    {msg.role === 'ai' ? (
                                        <div
                                            className="prose prose-sm max-w-none break-words dark:prose-invert prose-p:my-1.5 prose-pre:my-2 prose-pre:border prose-pre:border-border prose-pre:bg-muted prose-pre:text-foreground"
                                            dangerouslySetInnerHTML={renderMessageContent(msg.content)}
                                        />
                                    ) : (
                                        <div className={msg.role === 'system' && msg.parsedContent ? 'mb-2 font-semibold' : 'whitespace-pre-wrap break-words'}>{msg.content}</div>
                                    )}
                                    {msg.parsedContent && (
                                        <details className="group mt-2 overflow-hidden rounded-lg border border-border/60 bg-muted/20">
                                            <summary className="flex cursor-pointer select-none items-center gap-2 bg-muted/40 px-3 py-2 text-xs font-medium hover:bg-muted/60">{t('viewExtracted')}</summary>
                                            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap p-3 font-mono text-xs leading-relaxed text-muted-foreground">{msg.parsedContent}</div>
                                        </details>
                                    )}
                                    {(msg.info || msg.role === 'ai') && msg.role !== 'system' && (
                                        <div className={`mt-1 flex items-center gap-2 text-[11px] text-muted-foreground ${msg.role === 'user' ? 'justify-end' : ''}`}>
                                            {msg.info}
                                            {msg.role === 'ai' && msg.content && (
                                                <button type="button" onClick={() => void copyMessage(i, msg.content)} className="inline-flex items-center gap-1 rounded px-1 opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/msg:opacity-100" aria-label={t('copy')}>
                                                    {copied === i ? <Check size={12} /> : <Copy size={12} />} {copied === i ? t('copied') : t('copy')}
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>

                    {isThinking && (
                        <div className="flex gap-3">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden><Sparkles size={14} /></div>
                            <Loader size="sm" label={t('thinking')} />
                        </div>
                    )}
                    <div ref={chatMessagesEndRef} />
                </div>
            </ScrollArea>

            {/* Composer */}
            <div className="mx-auto w-full max-w-3xl px-1 pb-3 pt-2">
                <AnimatePresence>
                    {uploadedFiles.length > 0 && (
                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-2 flex flex-wrap gap-2">
                            {uploadedFiles.map((file, i) => (
                                <div key={i} className="flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                                    <span className="max-w-[150px] truncate" title={file.name}>{file.name}</span>
                                    <button className="transition-colors hover:text-destructive" aria-label={t('cancel')} onClick={() => removeFile(file.name)}>×</button>
                                </div>
                            ))}
                        </motion.div>
                    )}
                </AnimatePresence>
                <div className="flex items-end gap-1 rounded-2xl border border-input bg-card p-1.5 shadow-sm transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
                    <input type="file" ref={fileInputRef} accept=".txt,.pdf,.md,.xlsx,.xls,.csv" multiple className="hidden" onChange={handleFileUpload} />
                    <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-xl text-muted-foreground hover:text-foreground" onClick={() => fileInputRef.current?.click()} title={t('upload')} aria-label={t('upload')} disabled={!engine || isThinking}>
                        <Paperclip size={18} />
                    </Button>
                    <textarea
                        ref={inputRef}
                        rows={1}
                        placeholder={t('chatPlaceholder')}
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (canSend) void handleChatSend(); } }}
                        disabled={!engine || isThinking}
                        className="max-h-44 min-h-10 flex-1 resize-none self-center bg-transparent px-2 py-2 text-[15px] leading-6 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
                    />
                    <Button onClick={() => void handleChatSend()} disabled={!canSend} size="icon" aria-label={t('send')} className="h-10 w-10 shrink-0 rounded-xl transition-transform active:scale-95">
                        <ArrowUp size={18} />
                    </Button>
                </div>
                {/* Model, effort, speed and context, as chat apps show them (from @ultimate-ai-connector/react). */}
                {engine && onChatSettings ? (
                    <AIProvider engine={engine} consent={false}>
                        <ChatControls className="px-2 pt-2" value={chatSettings ?? {}} onChange={onChatSettings} />
                    </AIProvider>
                ) : null}
                <p className="mt-1.5 text-center text-[11px] text-muted-foreground">{t('composerHint')}</p>
            </div>
        </div>
    );
}
