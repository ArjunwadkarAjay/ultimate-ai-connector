import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Play } from 'lucide-react';

interface TestBoardProps {
    engine: any;
    engineType: string;
    latency: string;
    bridgeStatus: string;
    prompt: string;
    setPrompt: (p: string) => void;
    maxTokens: number | string;
    setMaxTokens: (m: number | string) => void;
    temperature: number;
    setTemperature: (t: number) => void;
    selectedEngine: string;
    setSelectedEngine: (e: string) => void;
    selectedModel: string;
    setSelectedModel: (m: string) => void;
    isStreaming: boolean;
    setIsStreaming: (s: boolean) => void;
    allowFullGeneration: boolean;
    setAllowFullGeneration: (a: boolean) => void;
    isInitializing: boolean;
    isGenerating: boolean;
    handleInitBridge: () => void;
    handleGenerate: () => void;
    handleDisposeBridge: () => void;
    output: string;
    logs: { type: string, message: string, time: string }[];
    generationOptions?: any;
}

export function TestBoard(props: TestBoardProps) {
    const {
        engine,
        prompt, setPrompt,
        isGenerating, handleGenerate,
        output
    } = props;

    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 h-full gap-6">

            {/* Left Side: Prompt Area */}
            <div className="bg-card border border-border rounded-2xl shadow-sm p-6 flex flex-col gap-4 h-full min-h-[300px]">
                <label htmlFor="prompt" className="text-sm font-semibold text-card-foreground">Test Prompt</label>
                <Textarea
                    id="prompt"
                    value={prompt}
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setPrompt(e.target.value)}
                    placeholder="Enter your prompt to assess raw generation capability..."
                    className="flex-1 text-base resize-none font-mono bg-background focus-visible:ring-primary/20"
                />

                <div className="flex justify-end pt-4 border-t border-border mt-auto">
                    <Button
                        onClick={handleGenerate}
                        disabled={!engine || isGenerating}
                        className="px-6 h-11 transition-all"
                    >
                        {isGenerating ? (
                            <span className="flex items-center gap-2">
                                <div className="h-4 w-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                Generating...
                            </span>
                        ) : (
                            <span className="flex items-center gap-2"><Play size={16} /> Run Inference</span>
                        )}
                    </Button>
                </div>
            </div>

            {/* Right Side: Output Stream */}
            <div className="flex flex-col h-full bg-card border border-border rounded-2xl shadow-sm overflow-hidden min-h-[300px]">
                <div className="bg-muted px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider border-b border-border flex items-center">
                    Output Stream
                </div>
                <ScrollArea className="flex-1 p-4">
                    <div className="whitespace-pre-wrap font-mono text-sm leading-relaxed text-card-foreground">
                        {output || (
                            <span className="text-muted-foreground opacity-50 italic">Raw generated output will stream here...</span>
                        )}
                    </div>
                </ScrollArea>
            </div>

        </div>
    );
}
