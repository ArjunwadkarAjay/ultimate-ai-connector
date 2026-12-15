import React, { useRef, useEffect, useState } from 'react';
import { extractTextFromFile } from '../utils/document-upload';
import { marked } from 'marked';
import { Paperclip, Send, Zap, Shield, Link as LinkIcon, Wallet } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AIProvider, ChatControls, type ChatSettings } from '@ultimate-ai-connector/react';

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
    /** Effort and speed, shared with the sidebar; the controls under the input change them. */
    chatSettings?: ChatSettings;
    onChatSettings?: (next: ChatSettings) => void;
}

export function ChatApp({
    engine, chatMessages, setChatMessages, generationOptions, chatSettings, onChatSettings
}: ChatAppProps) {
    const [chatInput, setChatInput] = useState('');
    const [isThinking, setIsThinking] = useState(false);
    const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
    const chatMessagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (chatMessagesEndRef.current) {
            // Use 'auto' instead of 'smooth' to prevent massive visual bouncing when rapidly streaming chunks
            chatMessagesEndRef.current.scrollIntoView({ behavior: 'auto' });
        }
    }, [chatMessages, isThinking]);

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
            setChatMessages(prev => [...prev, { role: 'system', content: '📄 Extracting document content...' }]);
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
                        content: '📄 Document extraction complete.',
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
                info: `Generating...`
            }]);

            setIsThinking(false);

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
                        info: `${new Date().toLocaleTimeString()} (Generated in ${(timeTaken / 1000).toFixed(2)}s)`
                    };
                }
                return newMsgs;
            });

        } catch (err: any) {
            setIsThinking(false);
            setChatMessages(prev => [...prev, { role: 'system', content: `Error: ${err.message}` }]);
        }
    };

    const renderMessageContent = (content: string) => {
        return { __html: marked.parse(content) as string };
    };

    return (
        <div className="flex flex-col h-full bg-card rounded-2xl shadow-lg border border-border overflow-hidden">

            <ScrollArea className="flex-1 p-6 relative">
                <div className="flex flex-col gap-6" id="chatMessages">

                    {/* Welcome Screen Empty State */}
                    {chatMessages.length === 0 && (
                        <div className="flex flex-col items-center justify-center text-center mt-12 mb-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
                            <div className="w-16 h-16 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-primary/20">
                                <span className="font-bold text-4xl" style={{ fontFamily: 'Georgia, serif' }}>µ</span>
                            </div>
                            <h2 className="text-2xl font-bold tracking-tight mb-2">Welcome to ultimate-ai-connector</h2>
                            <p className="text-muted-foreground max-w-md mx-auto mb-8 text-sm leading-relaxed">
                                A zero-config, universal bridge that allows any web application to run Small Language Models (SLMs) locally in the browser with one line of code.
                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl w-full text-left">
                                <div className="bg-muted/50 border border-border/50 p-4 rounded-xl">
                                    <div className="text-primary mb-2"><Zap size={20} /></div>
                                    <h3 className="font-semibold text-sm mb-1">Zero-Latency</h3>
                                    <p className="text-xs text-muted-foreground">No API calls required. Experience instant responses directly on your device.</p>
                                </div>
                                <div className="bg-muted/50 border border-border/50 p-4 rounded-xl">
                                    <div className="text-primary mb-2"><Shield size={20} /></div>
                                    <h3 className="font-semibold text-sm mb-1">Privacy-First</h3>
                                    <p className="text-xs text-muted-foreground">User data never leaves the device, ensuring complete privacy and security.</p>
                                </div>
                                <div className="bg-muted/50 border border-border/50 p-4 rounded-xl">
                                    <div className="text-primary mb-2"><LinkIcon size={20} /></div>
                                    <h3 className="font-semibold text-sm mb-1">Universal Bridge</h3>
                                    <p className="text-xs text-muted-foreground">Switch between WebLLM, ONNX, or Transformers.js without changing frontend code.</p>
                                </div>
                                <div className="bg-muted/50 border border-border/50 p-4 rounded-xl">
                                    <div className="text-primary mb-2"><Wallet size={20} /></div>
                                    <h3 className="font-semibold text-sm mb-1">Cost-Effective</h3>
                                    <p className="text-xs text-muted-foreground">Stop paying for cloud inference tokens. Utilize the user's local hardware instead.</p>
                                </div>
                            </div>
                        </div>
                    )}

                    <AnimatePresence initial={false}>
                        {chatMessages.map((msg, i) => (
                            <motion.div
                                initial={{ opacity: 0, y: 15, scale: 0.95 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                transition={{ duration: 0.3, type: "spring", stiffness: 250, damping: 20 }}
                                key={i}
                                className={`flex w-full ${msg.role === 'user' ? 'justify-end' : msg.role === 'system' ? 'justify-center' : 'justify-start'}`}
                            >
                                <div
                                    className={`max-w-[85%] text-sm leading-relaxed shadow-sm transition-all duration-300
                    ${msg.role === 'user'
                                            ? 'bg-primary text-primary-foreground rounded-2xl rounded-tr-sm p-4'
                                            : msg.role === 'system'
                                                ? msg.parsedContent
                                                    ? 'bg-card/80 backdrop-blur-sm text-card-foreground border border-border/50 rounded-2xl p-4 w-full max-w-2xl shadow-md'
                                                    : 'bg-muted text-muted-foreground text-xs font-medium px-4 py-2 rounded-full border border-border/50'
                                                : 'bg-card text-card-foreground border border-border/40 rounded-2xl rounded-tl-sm p-4'
                                        }
                  `}
                                >
                                    {msg.role === 'ai' ? (
                                        <div
                                            className="prose prose-sm dark:prose-invert prose-p:my-1 prose-pre:my-2 prose-pre:bg-muted prose-pre:border prose-pre:border-border max-w-none break-words"
                                            dangerouslySetInnerHTML={renderMessageContent(msg.content)}
                                        />
                                    ) : (
                                        <div className={msg.role === 'system' && msg.parsedContent ? 'flex items-center gap-2 mb-3 text-sm font-semibold text-foreground' : ''}>
                                            {msg.content}
                                        </div>
                                    )}
                                    {msg.parsedContent && (
                                        <details className="mt-2 group border border-border/50 rounded-xl overflow-hidden bg-muted/20 transition-all open:bg-background open:shadow-sm">
                                            <summary className="cursor-pointer bg-muted/40 px-4 py-2.5 text-xs font-medium hover:bg-muted/60 transition-colors flex items-center gap-2 select-none group-open:border-b group-open:border-border/50 text-foreground/80">
                                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-200 group-open:rotate-90 opacity-70"><polyline points="9 18 15 12 9 6"></polyline></svg>
                                                View Extracted Document Text
                                            </summary>
                                            <div className="p-4 text-xs overflow-y-auto max-h-72 font-mono text-muted-foreground whitespace-pre-wrap leading-relaxed">
                                                {msg.parsedContent}
                                            </div>
                                        </details>
                                    )}
                                    {msg.info && (
                                        <div className="text-[0.7rem] opacity-50 mt-2 flex items-center gap-1 font-medium" style={{ justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
                                            {msg.info}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>

                    {isThinking && (
                        <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="flex w-full justify-start mt-2"
                        >
                            <div className="bg-muted px-4 py-3 rounded-2xl rounded-tl-sm border border-border/40 flex items-center gap-1.5">
                                <motion.div className="w-1.5 h-1.5 bg-muted-foreground/50 rounded-full" animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 1, delay: 0 }} />
                                <motion.div className="w-1.5 h-1.5 bg-muted-foreground/50 rounded-full" animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 1, delay: 0.2 }} />
                                <motion.div className="w-1.5 h-1.5 bg-muted-foreground/50 rounded-full" animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 1, delay: 0.4 }} />
                            </div>
                        </motion.div>
                    )}
                    <div ref={chatMessagesEndRef} />
                </div>
            </ScrollArea>

            <div className="p-4 bg-background/50 backdrop-blur-xl border-t border-border flex flex-col px-6 pb-6">
                <AnimatePresence>
                    {uploadedFiles.length > 0 && (
                        <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="flex flex-wrap gap-2 mb-3"
                        >
                            {uploadedFiles.map((file, i) => (
                                <div key={i} className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 text-primary text-xs font-semibold rounded-full border border-primary/20">
                                    <span className="max-w-[150px] truncate" title={file.name}>{file.name}</span>
                                    <button className="text-primary hover:text-red-500 transition-colors" onClick={() => removeFile(file.name)}>×</button>
                                </div>
                            ))}
                        </motion.div>
                    )}
                </AnimatePresence>

                <div className="flex w-full gap-3 items-end">
                    <div className="flex-1 relative bg-card border border-input focus-within:ring-1 focus-within:ring-ring focus-within:border-ring rounded-2xl shadow-sm transition-all overflow-hidden flex items-center p-1.5">
                        <input
                            type="file"
                            ref={fileInputRef}
                            accept=".txt,.pdf,.md,.xlsx,.xls,.csv"
                            multiple
                            className="hidden"
                            onChange={handleFileUpload}
                        />
                        <Button
                            variant="ghost"
                            size="icon"
                            className="rounded-full h-10 w-10 text-muted-foreground hover:text-foreground shrink-0"
                            onClick={() => fileInputRef.current?.click()}
                            title="Upload document"
                            disabled={!engine || isThinking}
                        >
                            <Paperclip size={18} />
                        </Button>
                        <Input
                            type="text"
                            placeholder="Ask anything..."
                            value={chatInput}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setChatInput(e.target.value)}
                            onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && handleChatSend()}
                            disabled={!engine || isThinking}
                            className="flex-1 border-0 shadow-none focus-visible:ring-0 text-[15px] h-11 px-2 pb-0.5"
                        />
                    </div>

                    <Button
                        onClick={handleChatSend}
                        disabled={!engine || isThinking || (!chatInput.trim() && uploadedFiles.length === 0)}
                        size="icon"
                        className="rounded-full h-[52px] w-[52px] shrink-0 shadow-md transition-all active:scale-95"
                    >
                        <Send size={20} className="ml-1" />
                    </Button>
                </div>
                {/* Model, effort, speed and context, as chat apps show them (from @ultimate-ai-connector/react). */}
                {engine && onChatSettings ? (
                    <AIProvider engine={engine} consent={false}>
                        <ChatControls className="px-2 pt-2" value={chatSettings ?? {}} onChange={onChatSettings} />
                    </AIProvider>
                ) : null}
            </div>

        </div>
    );
}
