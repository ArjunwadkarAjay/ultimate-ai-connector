import { useState, useEffect } from 'react';
import { UltimateAIConnector, InitializeProgress, SignInRequiredError } from '@ultimate-ai-connector/sdk';
import {
  TerminalSquare, MessageSquare, Cpu, Settings, Power, Menu, X, Layers, Zap, Activity, Sparkles, Gauge
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { TestBoard } from './components/TestBoard';
import { ChatApp } from './components/ChatApp';
import { SystemDetails } from './components/SystemDetails';
import { Studio } from './components/Studio';
import { Benchmark } from './components/Benchmark';
import { StoragePanel } from './components/StoragePanel';
import { BackendSettings, BackendChoice, signInLabel } from './components/BackendSettings';
import { storageOptions } from './lib/storageSetting';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

function App() {
  const [activeTab, setActiveTab] = useState<'test' | 'chat' | 'studio' | 'bench' | 'system'>('chat');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Bridge State
  const [engine, setEngine] = useState<any>(null);
  const [bridgeStatus, setBridgeStatus] = useState<string>('Not Init');
  const [bridgeStatusType, setBridgeStatusType] = useState<'info' | 'success' | 'error' | 'warning'>('info');
  const [engineType, setEngineType] = useState<string>('-');
  const [latency, setLatency] = useState<string>('-');
  const [tps, setTps] = useState<string>('-');
  const [ttft, setTtft] = useState<string>('-');
  const [isInitializing, setIsInitializing] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [resolvedConfig, setResolvedConfig] = useState<any>(null);

  // Global Settings State
  const [selectedEngine, setSelectedEngine] = useState<string>('auto');
  const [selectedFamily, setSelectedFamily] = useState<string>('auto');
  const [backend, setBackend] = useState<BackendChoice>({});

  const [prioritizeSpeed, setPrioritizeSpeed] = useState(false);
  /** Any model: catalog id, Hugging Face repo (owner/repo[@rev][:file.gguf]), URL, or WebLLM "-MLC" id. */
  const [customModel, setCustomModel] = useState('');
  const [temperature, setTemperature] = useState<number>(0.7);
  const [topP, setTopP] = useState<number>(0.9);
  const [topK, setTopK] = useState<number>(40);
  const [presencePenalty, setPresencePenalty] = useState<number>(0);
  const [frequencyPenalty, setFrequencyPenalty] = useState<number>(0);
  const [repeatPenalty, setRepeatPenalty] = useState<number>(1.1);
  const [maxTokens, setMaxTokens] = useState<number | string>(512);
  const [allowFullGeneration, setAllowFullGeneration] = useState(false);
  const [stopSequences, setStopSequences] = useState<string>('');
  const [seed, setSeed] = useState<number | undefined>(undefined);

  // Test Mode State
  const [prompt, setPrompt] = useState('The capital of France is');
  const [isStreaming, setIsStreaming] = useState(true);
  const [output, setOutput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [logs, setLogs] = useState<{ type: string, message: string, time: string }[]>([]);

  // Chat Mode State
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'ai' | 'system', content: string, info?: string, parsedContent?: string }[]>([]);

  const addLog = (message: string, type: 'log' | 'error' | 'warn' = 'log') => {
    setLogs(prev => [...prev.slice(-99), {
      type,
      message,
      time: new Date().toLocaleTimeString()
    }]);
  };

  // Intercept global console logs to mirror onto the UI panel
  useEffect(() => {
    const origLog = console.log;
    const origWarn = console.warn;
    const origError = console.error;

    const handleLog = (type: 'log' | 'warn' | 'error', ...args: any[]) => {
      const message = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      if (!message.includes('A component is changing')) { // Ignore React strict mode warnings if any
        addLog(message, type);
      }
    };

    console.log = (...args) => { origLog(...args); handleLog('log', ...args); };
    console.warn = (...args) => { origWarn(...args); handleLog('warn', ...args); };
    console.error = (...args) => { origError(...args); handleLog('error', ...args); };

    return () => {
      console.log = origLog;
      console.warn = origWarn;
      console.error = origError;
    };
  }, []);

  const updateStatus = (message: string, type: 'info' | 'success' | 'error' | 'warning' = 'info') => {
    setBridgeStatus(message);
    setBridgeStatusType(type);
  };

  const [initProgress, setInitProgress] = useState<{ progress: number, text: string } | null>(null);

  const handleInitBridge = async () => {
    setIsInitializing(true);
    setInitProgress({ progress: 0, text: 'Connecting to device...' });
    updateStatus('Initializing System...', 'info');
    try {
      const initEngine = new UltimateAIConnector({
        family: selectedFamily === 'auto' ? undefined : selectedFamily,
        prioritizeSpeed: prioritizeSpeed,
        model: customModel.trim() || undefined,
        storage: storageOptions(),
        apiConfig: backend.apiConfig,
        agent: backend.agent,
        account: backend.account,
      });

      const forceEngine = selectedEngine === 'auto' ? undefined : selectedEngine as any;
      if (forceEngine === 'account') {
        // Restore a saved sign-in; otherwise sign in now, while this click still allows a popup.
        try {
          await initEngine.initialize({ forceEngine });
        } catch (error) {
          if (!(error instanceof SignInRequiredError)) throw error;
          setInitProgress({ progress: 0.5, text: 'Waiting for you to sign in…' });
          await initEngine.signIn({ forceEngine });
        }
        const who = initEngine.getAccount();
        addLog(`Signed in${who?.email ? ` as ${who.email}` : who?.name ? ` as ${who.name}` : ''}.`);
      } else {
        await initEngine.initialize({
          forceEngine,
          onProgress: (info: InitializeProgress) => {
            setInitProgress({ progress: info.progress, text: info.text });
          }
        });
      }

      const config = initEngine.getResolvedConfig();
      setResolvedConfig(config);

      setEngineType(config?.engine || 'smart');
      setEngine(initEngine);

      setBridgeStatus('Ready');
      updateStatus(`Connected: ${config?.model?.name || 'Auto'}`, 'success');

      setChatMessages(prev => [...prev, { role: 'system', content: `✅ Engine initialized. Using ${config?.model?.name} (${config?.tierName})` }]);
      addLog(`Bridge initialized successfully on ${config?.engine}. Tier: ${config?.tierName}`);

    } catch (error: any) {
      updateStatus(`Failed`, 'error');
      addLog(`Initialization error: ${error.message}`, 'error');
    }
    setIsInitializing(false);
  };

  /** Forget the account sign-in on this device (and revoke it where the provider supports that). */
  const handleSignOut = async () => {
    try {
      await engine?.signOut?.();
      addLog('Signed out.');
    } catch (error: any) {
      addLog(`Sign-out error: ${error.message}`, 'error');
    }
    await handleDisposeBridge();
  };

  const handleDisposeBridge = async () => {
    if (engine) {
      updateStatus('Disposing...', 'warning');
      try {
        if (typeof engine.dispose === 'function') {
          await engine.dispose();
        }
        setEngine(null);
        setResolvedConfig(null);
        setEngineType('-');
        setLatency('-');
        setTps('-');
        setTtft('-');
        setBridgeStatus('Disconnected');
        updateStatus('Disconnected', 'info');
        setChatMessages(prev => [...prev, { role: 'system', content: `❌ Bridge disposed.` }]);
        addLog('Bridge disposed.');
      } catch (err: any) {
        updateStatus(`Failed`, 'error');
        addLog(`Disposal error: ${err.message}`, 'error');
      }
    }
  };

  const handleGenerate = async () => {
    if (!engine) return;
    setIsGenerating(true);
    setOutput('Generating response...');

    const startTime = performance.now();
    try {
      const options = {
        maxTokens: allowFullGeneration ? undefined : Number(maxTokens),
        temperature: temperature,
        topP: topP,
        topK: topK,
        presencePenalty: presencePenalty,
        frequencyPenalty: frequencyPenalty,
        repeatPenalty: repeatPenalty,
        seed: seed,
        stop: stopSequences ? stopSequences.split(',').map(s => s.trim()) : undefined
      };

      if (isStreaming) {
        setOutput('');
        let currentOutput = '';
        for await (const chunk of engine.generateStream(prompt, options)) {
          currentOutput += chunk;
          setOutput(currentOutput);
        }
        addLog('Streaming complete.');
      } else {
        const res = await engine.generate(prompt, options);
        setOutput(`📝 Generated Text:\n${res.content}`);
        addLog('Generation complete.');
      }

      // Fetch internally calculated engine metrics
      // This works for both generate and generateStream universally
      if (engine.getLastMetrics && typeof engine.getLastMetrics === 'function') {
        const metrics = engine.getLastMetrics();
        if (metrics) {
            setLatency(`${Math.round(metrics.latencyMs)} ms`);
            setTtft(`${Math.round(metrics.timeToFirstTokenMs)} ms`);
            setTps(`${metrics.tokensPerSecond.toFixed(1)} t/s`);
        } else {
            setLatency('-');
            setTtft('-');
            setTps('-');
        }
      } else {
          // Fallback if engine hasn't fully updated to the unified metrics interface
          const timeTaken = performance.now() - startTime;
          setLatency(`~${timeTaken.toFixed(0)} ms`);
          setTtft('-');
          setTps('-');
      }

    } catch (err: any) {
      setOutput(`Error: ${err.message}`);
      addLog(`Generation error: ${err.message}`, 'error');
    }
    setIsGenerating(false);
  };

  useEffect(() => {
    if (allowFullGeneration) {
      setMaxTokens('Full');
    } else {
      setMaxTokens(512);
    }
  }, [allowFullGeneration]);

  // Derived styling for status dot
  const statusColors = {
    info: 'bg-blue-500',
    success: 'bg-green-500',
    error: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]',
    warning: 'bg-yellow-500'
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground font-sans">

      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Controls */}
      <aside className={`fixed lg:relative z-50 w-80 lg:w-72 h-full transition-transform transform ${isMobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'} lg:translate-x-0 bg-secondary/95 lg:bg-secondary/30 backdrop-blur-3xl lg:backdrop-blur-xl border-r border-border flex flex-col flex-shrink-0`}>
        {/* Mobile Close Button */}
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-4 right-4 lg:hidden rounded-full text-muted-foreground hover:bg-muted"
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <X size={20} />
        </Button>

        <div className="p-5 pb-3 border-b border-border/50">
          <div className="flex items-center gap-2 mb-1">
            <div className="bg-primary text-primary-foreground w-7 h-7 flex items-center justify-center rounded-md shadow-sm">
              <span className="font-bold text-lg leading-none" style={{ fontFamily: 'Georgia, serif', marginTop: '-2px' }}>µ</span>
            </div>
            <h2 className="text-lg font-bold tracking-tight">ultimate-ai-connector</h2>
          </div>
          <p className="text-primary text-[10px] font-bold uppercase tracking-widest mb-2">One API for every AI</p>
          <p className="text-[11px] text-muted-foreground leading-relaxed italic pr-2">
            Small models. Big impact. <span className="text-foreground font-medium not-italic">Local first.</span>
          </p>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-5 custom-scrollbar">

          <div className="mb-6">
            <h3 className="text-[11px] uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2 font-semibold">
              <Cpu size={14} /> Connection
            </h3>

            <div className="space-y-3">
              <div className="pt-2">
                {!engine ? (
                  <div className="space-y-3">
                    <Button className="w-full shadow-md transition-all hover:translate-y-[-1px]" onClick={handleInitBridge} disabled={isInitializing}>
                      <Power size={16} className="mr-2" />
                      {isInitializing ? 'Connecting...' : selectedEngine === 'account' ? signInLabel(backend.account?.provider) : 'Connect Engine'}
                    </Button>

                    {isInitializing && initProgress && (
                      <div className="w-full space-y-1.5 animate-in fade-in duration-300">
                        <div className="flex justify-between text-[10px] text-muted-foreground font-medium px-1">
                          <span className="truncate pr-2">{initProgress.text}</span>
                          <span className="min-w-[40px] text-right font-mono">
                            {Math.round(initProgress.progress * 100)}%
                          </span>
                        </div>
                        <div className="h-2 w-full bg-secondary/80 rounded-full overflow-hidden border border-border/50">
                          <div
                            className="h-full bg-primary/90 transition-all duration-300 ease-out"
                            style={{ width: `${Math.max(5, initProgress.progress * 100)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {engineType === 'account' && (
                      <Button variant="outline" data-testid="account-sign-out" className="w-full" onClick={handleSignOut}>
                        Sign out{engine?.getAccount?.()?.email ? ` (${engine.getAccount().email})` : ''}
                      </Button>
                    )}
                    <Button variant="destructive" className="w-full shadow-md transition-all hover:translate-y-[-1px]" onClick={handleDisposeBridge}>
                      <Power size={16} className="mr-2" /> Disconnect
                    </Button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 mt-3 text-xs text-muted-foreground font-medium bg-background/50 p-2 rounded-md border border-border/50">
                <div className={`w-2 h-2 rounded-full ${statusColors[bridgeStatusType]}`} />
                <span>{bridgeStatus}</span>
                {engineType !== '-' && <span className="ml-auto bg-secondary px-1.5 py-0.5 rounded text-[10px] uppercase font-bold text-primary/80">{engineType}</span>}
              </div>
            </div>
          </div>

          <div className="mb-6">
            <h3 className="text-[11px] uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2 font-semibold">
              <Layers size={14} /> Model Selector
            </h3>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[11px] font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                  Preferred Family
                </label>
                <Select value={selectedFamily} onValueChange={setSelectedFamily}>
                  <SelectTrigger className="w-full bg-background/50 border-border/50 text-xs h-8">
                    <SelectValue placeholder="Select Model Family" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto (Hardware Optimized)</SelectItem>
                    <SelectItem value="llama">Llama (Meta)</SelectItem>
                    <SelectItem value="qwen">Qwen (Alibaba)</SelectItem>
                    <SelectItem value="phi">Phi (Microsoft)</SelectItem>
                    <SelectItem value="smollm">SmolLM (HuggingFace)</SelectItem>
                  </SelectContent>
                </Select>
              </div>



              <div className="space-y-2">
                <label htmlFor="customModel" className="text-[11px] font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                  Custom Model (optional)
                </label>
                <Input
                  id="customModel"
                  data-testid="custom-model"
                  value={customModel}
                  onChange={e => setCustomModel(e.target.value)}
                  placeholder="owner/repo, hf:owner/repo:file.gguf, URL, or …-MLC"
                  className="bg-background/50 border-border/50 text-xs h-8"
                />
                <p className="text-[10px] text-muted-foreground leading-snug">
                  Any Hugging Face GGUF repo (best file for this device is picked), a .gguf URL, a catalog id, or a WebLLM id.
                </p>
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <Checkbox
                  id="speedPriority"
                  checked={prioritizeSpeed}
                  onCheckedChange={(c: boolean | string) => setPrioritizeSpeed(c === true)}
                />
                <label htmlFor="speedPriority" className="text-xs font-semibold leading-none cursor-pointer text-muted-foreground">
                  Prioritize Speed (smallest model)
                </label>
              </div>
            </div>
          </div>

          <div className="mb-6">
            <h3 className="text-[11px] uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2 font-semibold">
              <Zap size={14} /> Advanced
            </h3>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[11px] font-medium text-muted-foreground uppercase">Force Engine Backend</label>
                <Select value={selectedEngine} onValueChange={setSelectedEngine}>
                  <SelectTrigger data-testid="engine-select" className="w-full bg-background/50 border-border/50 text-xs h-8">
                    <SelectValue placeholder="Select Engine" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto (Smart Route)</SelectItem>
                    <SelectItem value="webgpu">WebGPU (Metal/Vulkan/DirectX)</SelectItem>
                    <SelectItem value="wasm">WASM (Universal CPU)</SelectItem>
                    <SelectItem value="native">Built-in browser AI (Chrome/Edge)</SelectItem>
                    <SelectItem value="http-api">Your API key (BYOK)</SelectItem>
                    <SelectItem value="acp">Your local agent (bridge)</SelectItem>
                    <SelectItem value="account">Sign in with your account</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <BackendSettings engine={selectedEngine} onChange={setBackend} />
            </div>
          </div>

          <div className="mb-2">
            <h3 className="text-[11px] uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2 font-semibold">
              <Settings size={14} /> Settings
            </h3>

            <div className="flex gap-3 mb-4">
              <div className="flex-1 space-y-2">
                <label className="text-sm font-medium">Temp</label>
                <Input
                  type="number"
                  value={temperature}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTemperature(Number(e.target.value))}
                  min="0" max="2" step="0.1"
                  className="font-mono text-sm"
                />
              </div>
              <div className="flex-1 space-y-2">
                <label className="text-sm font-medium">Tokens</label>
                <Input
                  type="text"
                  value={maxTokens}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => !allowFullGeneration && setMaxTokens(e.target.value)}
                  disabled={allowFullGeneration}
                  className="font-mono text-sm"
                />
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="fullGen"
                  checked={allowFullGeneration}
                  onCheckedChange={(c: boolean | string) => setAllowFullGeneration(c === true)}
                />
                <label htmlFor="fullGen" className="text-[11px] font-medium leading-none cursor-pointer">
                  Allow full generation
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="streamOut"
                  checked={isStreaming}
                  onCheckedChange={(c: boolean | string) => setIsStreaming(c === true)}
                />
                <label htmlFor="streamOut" className="text-[11px] font-medium leading-none cursor-pointer">
                  Stream output
                </label>
              </div>
            </div>

            {/* Collapsable Advanced Metrics */}
            <details className="mt-4 group border border-border/50 rounded-lg overflow-hidden bg-secondary/20 transition-all select-none">
              <summary className="cursor-pointer bg-secondary/40 px-3 py-2 text-[10px] uppercase tracking-wider font-bold hover:bg-secondary/60 transition-colors flex items-center justify-between group-open:border-b group-open:border-border/40">
                <span className="flex items-center gap-2">
                  <Activity size={12} className="text-primary/70" />
                  Sampling & Penalties
                </span>
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-200 group-open:rotate-180 opacity-70"><polyline points="6 9 12 15 18 9"></polyline></svg>
              </summary>
              <div className="p-3 space-y-3 bg-background/30">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Top P</label>
                    <Input
                      type="number"
                      value={topP}
                      onChange={(e) => setTopP(Number(e.target.value))}
                      min="0" max="1" step="0.05"
                      className="h-7 text-[11px] font-mono bg-background/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Top K</label>
                    <Input
                      type="number"
                      value={topK}
                      onChange={(e) => setTopK(Number(e.target.value))}
                      min="1" max="100" step="1"
                      className="h-7 text-[11px] font-mono bg-background/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Presence</label>
                    <Input
                      type="number"
                      value={presencePenalty}
                      onChange={(e) => setPresencePenalty(Number(e.target.value))}
                      min="-2" max="2" step="0.1"
                      className="h-7 text-[11px] font-mono bg-background/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Frequency</label>
                    <Input
                      type="number"
                      value={frequencyPenalty}
                      onChange={(e) => setFrequencyPenalty(Number(e.target.value))}
                      min="-2" max="2" step="0.1"
                      className="h-7 text-[11px] font-mono bg-background/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Repeat Pen.</label>
                    <Input
                      type="number"
                      value={repeatPenalty}
                      onChange={(e) => setRepeatPenalty(Number(e.target.value))}
                      min="1" max="2" step="0.05"
                      className="h-7 text-[11px] font-mono bg-background/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Seed</label>
                    <Input
                      type="number"
                      placeholder="Random"
                      value={seed === undefined ? '' : seed}
                      onChange={(e) => setSeed(e.target.value ? Number(e.target.value) : undefined)}
                      className="h-7 text-[11px] font-mono bg-background/50"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase">Stop Sequences</label>
                  <Input
                    type="text"
                    placeholder="e.g. \n,User:,System:"
                    value={stopSequences}
                    onChange={(e) => setStopSequences(e.target.value)}
                    className="h-7 text-[11px] font-mono bg-background/50"
                  />
                  <p className="text-[9px] text-muted-foreground italic">Comma separated strings</p>
                </div>
              </div>
            </details>
          </div>

        </div>

        <div className="p-4 border-t border-border/50 bg-background/30 backdrop-blur-lg">
          <div className="flex justify-between items-center text-[11px] text-muted-foreground mb-1.5">
            <span>Latency</span>
            <strong className="text-foreground font-mono bg-secondary/50 px-1.5 py-0.5 rounded">{latency}</strong>
          </div>
          <div className="flex justify-between items-center text-[11px] text-muted-foreground mb-1.5">
            <span>Time to First Token</span>
            <strong className="text-foreground font-mono bg-secondary/50 px-1.5 py-0.5 rounded">{ttft}</strong>
          </div>
          <div className="flex justify-between items-center text-[11px] text-muted-foreground mb-4">
            <span>Speed (TPS)</span>
            <strong className="text-foreground font-mono bg-secondary/50 px-1.5 py-0.5 rounded">{tps}</strong>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
            onClick={() => setShowLogs(!showLogs)}
          >
            <TerminalSquare size={14} className="mr-2" />
            {showLogs ? 'Hide System Logs' : 'View System Logs'}
          </Button>

          <AnimatePresence>
            {showLogs && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="mt-3 bg-black/80 rounded-md border border-border/50 overflow-hidden"
              >
                <div className="h-48 overflow-y-auto p-3 text-[10px] font-mono leading-relaxed space-y-1 custom-scrollbar">
                  {logs.length === 0 ? (
                    <div className="text-muted-foreground italic text-center py-8">No logs yet...</div>
                  ) : (
                    logs.map((log, i) => (
                      <div key={i} className="flex gap-2 isolate">
                        <span className="text-muted-foreground/60 select-none shrink-0 flex items-center justify-between w-14">
                          [{log.time}]
                        </span>
                        <span className={`break-words ${log.type === 'error' ? 'text-red-400 font-medium' :
                          log.type === 'warn' ? 'text-yellow-400 font-medium' :
                            'text-green-400/80'
                          }`}>
                          {log.message}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col bg-background relative overflow-hidden w-full">

        <header className="h-16 flex items-center justify-between px-4 lg:px-6 border-b border-border z-10 bg-background/80 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden rounded-full mr-2 text-foreground"
              onClick={() => setIsMobileMenuOpen(true)}
            >
              <Menu size={22} />
            </Button>

            <div className="flex gap-1 p-1 bg-secondary/50 rounded-lg">
              <button
                className={`relative flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'chat' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                onClick={() => setActiveTab('chat')}
              >
                {activeTab === 'chat' && (
                  <motion.div layoutId="active-tab" className="absolute inset-0 bg-background shadow-sm rounded-md" transition={{ type: "spring", bounce: 0.2, duration: 0.6 }} />
                )}
                <span className="relative z-10 flex items-center gap-2"><MessageSquare size={16} /> Assistant</span>
              </button>
              <button
                className={`relative flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'test' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                onClick={() => setActiveTab('test')}
              >
                {activeTab === 'test' && (
                  <motion.div layoutId="active-tab" className="absolute inset-0 bg-background shadow-sm rounded-md" transition={{ type: "spring", bounce: 0.2, duration: 0.6 }} />
                )}
                <span className="relative z-10 flex items-center gap-2"><TerminalSquare size={16} /> Testing</span>
              </button>
              <button
                data-testid="tab-studio"
                className={`relative flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'studio' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                onClick={() => setActiveTab('studio')}
              >
                {activeTab === 'studio' && (
                  <motion.div layoutId="active-tab" className="absolute inset-0 bg-background shadow-sm rounded-md" transition={{ type: "spring", bounce: 0.2, duration: 0.6 }} />
                )}
                <span className="relative z-10 flex items-center gap-2"><Sparkles size={16} /> Studio</span>
              </button>
              <button
                data-testid="tab-bench"
                className={`relative flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'bench' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                onClick={() => setActiveTab('bench')}
              >
                {activeTab === 'bench' && (
                  <motion.div layoutId="active-tab" className="absolute inset-0 bg-background shadow-sm rounded-md" transition={{ type: "spring", bounce: 0.2, duration: 0.6 }} />
                )}
                <span className="relative z-10 flex items-center gap-2"><Gauge size={16} /> Bench</span>
              </button>
              <button
                data-testid="tab-system"
                className={`relative flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'system' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                onClick={() => setActiveTab('system')}
              >
                {activeTab === 'system' && (
                  <motion.div layoutId="active-tab" className="absolute inset-0 bg-background shadow-sm rounded-md" transition={{ type: "spring", bounce: 0.2, duration: 0.6 }} />
                )}
                <span className="relative z-10 flex items-center gap-2"><Activity size={16} /> System</span>
              </button>
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-hidden flex justify-center bg-gradient-to-b from-transparent to-muted/20">
          <AnimatePresence mode="wait">
            {activeTab === 'test' ? (
              <motion.div
                key="test"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-5xl h-full flex flex-col p-6"
              >
                <TestBoard
                  engine={engine}
                  engineType={engineType}
                  latency={latency}
                  bridgeStatus={bridgeStatus}
                  prompt={prompt}
                  setPrompt={setPrompt}
                  maxTokens={maxTokens}
                  setMaxTokens={setMaxTokens}
                  temperature={temperature}
                  setTemperature={setTemperature}
                  selectedEngine={selectedEngine}
                  setSelectedEngine={setSelectedEngine}
                  selectedModel={selectedFamily}
                  setSelectedModel={setSelectedFamily}
                  isStreaming={isStreaming}
                  setIsStreaming={setIsStreaming}
                  allowFullGeneration={allowFullGeneration}
                  setAllowFullGeneration={setAllowFullGeneration}
                  isInitializing={isInitializing}
                  isGenerating={isGenerating}
                  handleInitBridge={handleInitBridge}
                  handleGenerate={handleGenerate}
                  handleDisposeBridge={handleDisposeBridge}
                  output={output}
                  logs={logs}
                  generationOptions={{
                    maxTokens: allowFullGeneration ? undefined : Number(maxTokens),
                    temperature,
                    topP,
                    topK,
                    presencePenalty,
                    frequencyPenalty,
                    repeatPenalty,
                    seed,
                    stop: stopSequences ? stopSequences.split(',').map(s => s.trim()) : undefined
                  }}
                />
              </motion.div>
            ) : activeTab === 'chat' ? (
              <motion.div
                key="chat"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-5xl h-full flex flex-col p-6 pb-2"
              >
                <ChatApp
                  engine={engine}
                  selectedEngine={selectedEngine}
                  setSelectedEngine={setSelectedEngine}
                  selectedModel={selectedFamily}
                  setSelectedModel={setSelectedFamily}
                  isInitializing={isInitializing}
                  handleInitBridge={handleInitBridge}
                  handleDisposeBridge={handleDisposeBridge}
                  chatMessages={chatMessages}
                  setChatMessages={setChatMessages}
                  generationOptions={{
                    maxTokens: allowFullGeneration ? undefined : Number(maxTokens),
                    temperature,
                    topP,
                    topK,
                    presencePenalty,
                    frequencyPenalty,
                    repeatPenalty,
                    seed,
                    stop: stopSequences ? stopSequences.split(',').map(s => s.trim()) : undefined
                  }}
                />
              </motion.div>
            ) : activeTab === 'bench' ? (
              <motion.div
                key="bench"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-6xl h-full flex flex-col p-6 overflow-y-auto"
              >
                <Benchmark />
              </motion.div>
            ) : activeTab === 'studio' ? (
              <motion.div
                key="studio"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-5xl h-full flex flex-col p-6 overflow-y-auto"
              >
                <Studio />
              </motion.div>
            ) : (
              <motion.div
                key="system"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-5xl h-full flex flex-col p-6"
              >
                <SystemDetails
                  resolvedConfig={resolvedConfig}
                  isInitializing={isInitializing}
                />
                <StoragePanel />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

    </div>
  );
}

export default App;
