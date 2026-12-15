import { useState, useEffect } from 'react';
import { UltimateAIConnector, InitializeProgress, SignInRequiredError, ModelStorage } from '@ultimate-ai-connector/sdk';
import {
  TerminalSquare, MessageSquare, Cpu, Settings, Power, Menu, X, Activity, Sparkles, Gauge, LayoutGrid, KeyRound, UserRound, Laptop
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { TestBoard } from './components/TestBoard';
import { ChatApp } from './components/ChatApp';
import { SystemDetails } from './components/SystemDetails';
import { Studio } from './components/Studio';
import { Benchmark } from './components/Benchmark';
import { StoragePanel } from './components/StoragePanel';
import { ComponentsDemo } from './components/ComponentsDemo';
import { AIProvider } from '@ultimate-ai-connector/react';
import '@ultimate-ai-connector/react/styles.css';
import { BackendSettings, BackendChoice, signInLabel } from './components/BackendSettings';
import { ApiOptionsPanel, apiGenerateOptions, engineLoadOptions, type ApiOptionsValue } from './components/ApiOptions';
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

type ConnectionType = 'device' | 'http-api' | 'account' | 'acp';

/** The four ways chat can reach a model, all shown at once; only the chosen one's settings appear below. */
const CONNECTIONS: Array<{ value: ConnectionType; label: string; hint: string; Icon: typeof Cpu }> = [
  { value: 'device', label: 'This device', hint: 'Private, offline after download', Icon: Cpu },
  { value: 'http-api', label: 'API key', hint: 'Your provider key (BYOK)', Icon: KeyRound },
  { value: 'account', label: 'AI account', hint: 'OpenRouter, Puter, ChatGPT', Icon: UserRound },
  { value: 'acp', label: 'Local agent', hint: 'Agent on your computer', Icon: Laptop },
];

function App() {
  const [activeTab, setActiveTab] = useState<'test' | 'chat' | 'studio' | 'bench' | 'system' | 'components'>('chat');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Bridge State
  const [engine, setEngine] = useState<any>(null);
  /** The engine being connected: rendered in <AIProvider> right away so its download question can show. */
  const [connecting, setConnecting] = useState<UltimateAIConnector | null>(null);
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
  const [connectionType, setConnectionType] = useState<ConnectionType>('device');
  const [selectedFamily, setSelectedFamily] = useState<string>('auto');
  const [backend, setBackend] = useState<BackendChoice>({});
  const isDeviceConnection = connectionType === 'device';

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
  /** Cloud API options (effort, speed, structured output…) and the KV cache settings. */
  const [apiOptions, setApiOptions] = useState<ApiOptionsValue>({});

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
    setInitProgress({ progress: 0, text: isDeviceConnection ? 'Checking this device and choosing a model…' : 'Connecting to your AI provider…' });
    updateStatus('Initializing System...', 'info');
    try {
      const modelStorageOptions = storageOptions();
      const initEngine = new UltimateAIConnector({
        family: selectedFamily === 'auto' ? undefined : selectedFamily,
        prioritizeSpeed: prioritizeSpeed,
        model: customModel.trim() || undefined,
        storage: modelStorageOptions,
        apiConfig: backend.apiConfig,
        agent: backend.agent,
        account: backend.account,
        ...engineLoadOptions(apiOptions),
        // A chat app always asks before downloading a model; models already on this device load without asking.
        downloadPolicy: 'ask',
      });
      setConnecting(initEngine);

      const forceEngine = selectedEngine === 'auto' ? undefined : selectedEngine as any;
      if (isDeviceConnection) {
        await initEngine.initialize({ forceEngine, dryRun: true });
        const plan = initEngine.getResolvedConfig();
        const downloadGB = plan?.routing.candidates.find(candidate => candidate.id === plan.model.id && candidate.engine === plan.engine)?.downloadGB;
        const downloadSize = downloadGB && downloadGB > 0
          ? ` · about ${downloadGB >= 1 ? `${downloadGB.toFixed(1)} GB` : `${Math.round(downloadGB * 1024)} MB`} to download`
          : '';
        const cacheDestination = modelStorageOptions.sharing === 'site-only' ? 'this site' : 'the configured shared browser storage';
        setInitProgress({ progress: 0, text: `Preparing ${plan?.model.name ?? 'on-device model'}${downloadSize}. It will be cached in ${cacheDestination} when storage allows.` });
      }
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
            const savingHint = isDeviceConnection && info.progress < 1 ? ' · writing to model cache' : '';
            setInitProgress({ progress: info.progress, text: `${info.text}${savingHint}` });
          }
        });
      }

      const config = initEngine.getResolvedConfig();
      setResolvedConfig(config);

      setEngineType(config?.engine || 'smart');
      setEngine(initEngine);

      setBridgeStatus('Ready');
      updateStatus(`Connected: ${config?.model?.name || 'Auto'}`, 'success');

      const storage = config?.storage;
      let storageNote = config?.engine === 'http-api' || config?.engine === 'account' || config?.engine === 'acp'
        ? 'This connection uses a remote provider or assistant; no local text model was downloaded.'
        : config?.engine === 'native'
          ? 'The browser provides this model; the connector did not download model weights.'
        : storage?.cached === false
          ? 'The model could not be cached, so it may need to download again next time.'
          : storage?.crossOriginStorage === 'unsupported-engine'
            ? 'The model is kept in this site’s browser storage; the browser may evict it if storage is low.'
            : `Model storage: ${storage?.sharing === 'site-only' ? 'this site only' : 'shared storage'}${storage?.persisted === true ? ', persistent where supported' : storage?.persisted === false ? ', may be evicted when storage is low' : ''}.`;
      if (isDeviceConnection && config?.engine !== 'native') {
        try {
          const stored = await new ModelStorage().list();
          const modelFile = stored.find(model => model.id === config?.model.id || model.repo === config?.model.id);
          storageNote = modelFile
            ? `Verified in browser storage: ${Math.round(modelFile.sizeBytes / 1_000_000)} MB saved for reuse ${storage?.sharing === 'site-only' ? 'on this site' : 'through shared browser storage'}${storage?.persisted === false ? '; the browser may evict it under storage pressure' : ''}.`
            : 'The model loaded, but its saved files could not be confirmed in this site’s list. Shared browser storage may not be enumerable. Open System → Model storage to inspect the cache.';
        } catch {
          storageNote = 'The model loaded. Browser storage could not be inspected; open System → Model storage to check the cache.';
        }
      }
      setChatMessages(prev => [...prev, { role: 'system', content: `✅ Connected: ${config?.model?.name} (${config?.tierName}). ${storageNote}` }]);
      addLog(`Bridge initialized successfully on ${config?.engine}. Tier: ${config?.tierName}`);

    } catch (error: any) {
      if (error?.code === 'download-declined') {
        updateStatus('Download declined', 'warning');
        setInitProgress(null);
        addLog('Download declined: nothing was downloaded. Pick a smaller model, an API key or an account instead.', 'warn');
      } else {
        updateStatus(`Failed`, 'error');
        addLog(`Initialization error: ${error.message}`, 'error');
      }
    }
    setConnecting(null);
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
        ...apiGenerateOptions(apiOptions),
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

  const consentEngine = connecting ?? engine;
  const page = (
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
              <Cpu size={14} /> Text connection
            </h3>

            <div className="space-y-3">
              <div className="space-y-2">
                <label id="connection-label" className="text-[11px] font-medium text-muted-foreground uppercase">How should chat use AI?</label>
                <div role="radiogroup" aria-labelledby="connection-label" data-testid="engine-select" className="grid grid-cols-2 gap-2">
                  {CONNECTIONS.map(({ value, label, hint, Icon }) => {
                    const selected = connectionType === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`connection-${value}`}
                        disabled={Boolean(engine) && !selected}
                        onClick={() => {
                          if (engine || selected) return;
                          setConnectionType(value);
                          setSelectedEngine(value === 'device' ? 'auto' : value);
                        }}
                        className={`text-left rounded-lg border p-2.5 transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${selected ? 'border-primary bg-primary/10 shadow-sm' : 'border-border/60 bg-background/50 hover:border-primary/50'}`}
                      >
                        <span className={`flex items-center gap-1.5 text-xs font-semibold ${selected ? 'text-primary' : 'text-foreground'}`}><Icon size={14} /> {label}</span>
                        <span className="block text-[10px] text-muted-foreground mt-0.5 leading-snug">{hint}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-muted-foreground">Powers Assistant and Testing. Studio task demos load separate on-device models.</p>
                {engine && <p className="text-[10px] text-muted-foreground">Disconnect before changing the connection.</p>}
              </div>
              <div className="rounded-lg border border-border/50 bg-background/30 p-3">
                {isDeviceConnection ? (
                <div className="space-y-4" data-testid="device-settings">
                  <p className="text-[11px] text-muted-foreground">Runs privately on this device. The model is picked for this device and downloaded once (you are asked first).</p>
              <div className="space-y-2">
                <label className="text-[11px] font-medium text-muted-foreground uppercase flex items-center gap-1.5">
                  Preferred Family
                </label>
                <Select value={selectedFamily} onValueChange={setSelectedFamily} disabled={Boolean(engine)}>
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
                  disabled={Boolean(engine)}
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
                  disabled={Boolean(engine)}
                  onCheckedChange={(c: boolean | string) => setPrioritizeSpeed(c === true)}
                />
                <label htmlFor="speedPriority" className="text-xs font-semibold leading-none cursor-pointer text-muted-foreground">
                  Prioritize Speed (smallest model)
                </label>
              </div>
                  <details className="group">
                    <summary className="text-[11px] font-medium text-muted-foreground uppercase cursor-pointer select-none">Advanced: runtime</summary>
                    <div className="pt-3 space-y-2">
                  <div className="space-y-2">
                  <label className="text-[11px] font-medium text-muted-foreground uppercase">Runtime</label>
                  <Select value={selectedEngine} onValueChange={setSelectedEngine} disabled={Boolean(engine)}>
                    <SelectTrigger data-testid="runtime-select" className="w-full bg-background/50 border-border/50 text-xs h-8">
                      <SelectValue placeholder="Automatic" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Automatic · recommended</SelectItem>
                      <SelectItem value="webgpu">WebGPU</SelectItem>
                      <SelectItem value="wasm">WASM · CPU</SelectItem>
                      <SelectItem value="native">Built-in browser AI</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                      <p className="text-[10px] text-muted-foreground">Choose a runtime only to troubleshoot or compare device backends.</p>
                    </div>
                  </details>
                </div>
                ) : (
                  <BackendSettings engine={selectedEngine} onChange={setBackend} disabled={Boolean(engine)} />
                )}
              </div>

              <div className="pt-2">
                {!engine ? (
                  <div className="space-y-3">
                    <Button className="w-full shadow-md transition-all hover:translate-y-[-1px]" onClick={handleInitBridge} disabled={isInitializing}>
                      <Power size={16} className="mr-2" />
                      {isInitializing ? 'Connecting...' : selectedEngine === 'account' ? signInLabel(backend.account?.provider) : 'Connect'}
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

            <ApiOptionsPanel value={apiOptions} onChange={setApiOptions} engine={engine} />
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
                data-testid="tab-components"
                className={`relative flex items-center gap-2 px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${activeTab === 'components' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                onClick={() => setActiveTab('components')}
              >
                {activeTab === 'components' && (
                  <motion.div layoutId="active-tab" className="absolute inset-0 bg-background shadow-sm rounded-md" transition={{ type: "spring", bounce: 0.2, duration: 0.6 }} />
                )}
                <span className="relative z-10 flex items-center gap-2"><LayoutGrid size={16} /> Components</span>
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
                    ...apiGenerateOptions(apiOptions),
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
                  chatSettings={{ effort: apiOptions.effort, speed: apiOptions.speed }}
                  onChatSettings={next => setApiOptions(prev => ({ ...prev, effort: next.effort, speed: next.speed }))}
                  generationOptions={{
                    ...apiGenerateOptions(apiOptions),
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
            ) : activeTab === 'components' ? (
              <motion.div
                key="components"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-6xl h-full flex flex-col p-6 overflow-y-auto"
              >
                <ComponentsDemo />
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
  // <AIProvider> with no children renders just the download question for the engine being connected
  // (or in use), next to the page so the page itself never remounts.
  return (
    <>
      {page}
      {consentEngine ? <AIProvider engine={consentEngine} /> : null}
    </>
  );
}

export default App;
