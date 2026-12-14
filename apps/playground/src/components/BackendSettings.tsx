import { useEffect, useState } from 'react';
import { findLocalBridge, pairingCodeFromLocation, DEFAULT_BRIDGE_URL, KNOWN_ACCOUNTS } from '@ultimate-ai-connector/sdk';
import type { AccountConfig, AgentConfig, ApiConfig, LocalBridgeStatus } from '@ultimate-ai-connector/sdk';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

/** What the selected backend needs: the user's API key (BYOK), their local agent (bridge) or their account. */
export interface BackendChoice {
    apiConfig?: ApiConfig;
    agent?: AgentConfig;
    account?: AccountConfig;
}

/** Shown on the sign-in button, per provider (OpenAI asks for "Continue with ChatGPT"). */
export function signInLabel(provider: string | undefined): string {
    const name = KNOWN_ACCOUNTS.find(p => p.name === provider)?.displayName ?? 'your account';
    return `Continue with ${name}`;
}

const PROVIDERS: Array<{ value: ApiConfig['provider']; label: string; needsUrl?: boolean; keyOptional?: boolean; example: string }> = [
    { value: 'anthropic', label: 'Anthropic', example: 'claude-sonnet-4-5' },
    { value: 'openai', label: 'OpenAI', example: 'gpt-4.1-mini' },
    { value: 'openai-compatible', label: 'OpenAI-compatible URL (OpenRouter, Groq, Ollama, LM Studio…)', needsUrl: true, keyOptional: true, example: 'llama3.2' },
    { value: 'anthropic-compatible', label: 'Anthropic-compatible URL', needsUrl: true, example: 'claude-sonnet-4-5' },
    { value: 'gemini', label: 'Google Gemini', example: 'gemini-2.5-flash' },
    { value: 'grok', label: 'xAI Grok', example: 'grok-4' },
];

const REMEMBER_KEY = 'ultimate-ai-connector.byok';

function readRemembered(): Partial<ApiConfig> {
    try {
        return JSON.parse(sessionStorage.getItem(REMEMBER_KEY) ?? '{}');
    } catch {
        return {};
    }
}

const fieldClass = 'w-full bg-background/50 border border-border/50 rounded-md text-xs h-8 px-2';

/** Settings for "Your API key" and "Your local agent", shown under the engine picker. */
export function BackendSettings({ engine, onChange, disabled = false }: { engine: string; onChange: (choice: BackendChoice) => void; disabled?: boolean }) {
    const remembered = readRemembered();
    const [provider, setProvider] = useState<ApiConfig['provider']>(remembered.provider ?? 'anthropic');
    const [modelName, setModelName] = useState(remembered.modelName ?? '');
    const [baseUrl, setBaseUrl] = useState(remembered.baseUrl ?? '');
    const [apiKey, setApiKey] = useState(remembered.apiKey ?? '');
    const [remember, setRemember] = useState(Boolean(remembered.apiKey));

    const [bridgeUrl, setBridgeUrl] = useState(DEFAULT_BRIDGE_URL);
    const [pairingCode, setPairingCode] = useState(pairingCodeFromLocation() ?? '');
    const [status, setStatus] = useState<LocalBridgeStatus | null>(null);
    const [checking, setChecking] = useState(false);
    const [agentName, setAgentName] = useState('');
    const [copied, setCopied] = useState(false);

    const [accountProvider, setAccountProvider] = useState(KNOWN_ACCOUNTS[0]?.name ?? 'openrouter');
    const [accountModel, setAccountModel] = useState('');
    const account = KNOWN_ACCOUNTS.find(p => p.name === accountProvider);

    const info = PROVIDERS.find(p => p.value === provider)!;
    const startCommand = `npx @ultimate-ai-connector/bridge --allow-origin ${typeof location !== 'undefined' ? location.origin : 'https://your-app'}`;

    useEffect(() => {
        if (engine === 'http-api') {
            onChange({ apiConfig: { provider, modelName: modelName.trim() || undefined, baseUrl: baseUrl.trim() || undefined, apiKey: apiKey.trim() || undefined } });
            try {
                if (remember) sessionStorage.setItem(REMEMBER_KEY, JSON.stringify({ provider, modelName, baseUrl, apiKey }));
                else sessionStorage.removeItem(REMEMBER_KEY);
            } catch {
                // storage unavailable: nothing is remembered
            }
        } else if (engine === 'acp') {
            onChange({ agent: agentName ? { name: agentName, pairingCode: pairingCode.trim(), bridgeUrl: bridgeUrl.trim() } : undefined });
        } else if (engine === 'account') {
            onChange({ account: { provider: accountProvider, model: accountModel.trim() || undefined, appName: 'ultimate-ai-connector playground', pairingCode: pairingCode.trim() || undefined, bridgeUrl: bridgeUrl.trim() || undefined } });
        } else {
            onChange({});
        }
    }, [engine, provider, modelName, baseUrl, apiKey, remember, agentName, pairingCode, bridgeUrl, accountProvider, accountModel]);

    const check = async () => {
        setChecking(true);
        const found = await findLocalBridge({ bridgeUrl: bridgeUrl.trim(), pairingCode: pairingCode.trim() || undefined });
        setStatus(found);
        if (found.agents.length && !found.agents.some(a => a.name === agentName)) setAgentName(found.agents[0].name);
        setChecking(false);
    };

    useEffect(() => {
        if (engine === 'acp') void check();
    }, [engine]);

    if (engine === 'http-api') {
        return (
            <fieldset disabled={disabled} className="space-y-2 disabled:opacity-60" data-testid="byok-settings">
                <p className="text-[11px] text-muted-foreground">Your own key, sent only from this browser to the provider. Never put your app's key in a web page.</p>
                <select aria-label="Provider" data-testid="byok-provider" className={fieldClass} value={provider} onChange={e => setProvider(e.target.value as ApiConfig['provider'])}>
                    {PROVIDERS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
                {info.needsUrl && <Input aria-label="Base URL" data-testid="byok-base-url" className="h-8 text-xs" placeholder={provider === 'openai-compatible' ? 'http://localhost:11434/v1' : 'https://gateway.example.com'} value={baseUrl} onChange={e => setBaseUrl(e.target.value)} />}
                <Input aria-label="Model" data-testid="byok-model" className="h-8 text-xs" placeholder={`Model id, e.g. ${info.example}`} value={modelName} onChange={e => setModelName(e.target.value)} />
                <Input aria-label="API key" data-testid="byok-key" type="password" autoComplete="off" className="h-8 text-xs" placeholder={info.keyOptional ? 'API key (optional for local servers)' : 'API key'} value={apiKey} onChange={e => setApiKey(e.target.value)} />
                <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <input type="checkbox" data-testid="byok-remember" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember in this tab only
                </label>
                <p className="text-[11px] text-muted-foreground">If the provider blocks browser requests, run <code>npx @ultimate-ai-connector/bridge</code> with <code>ULTIMATE_AI_CONNECTOR_BYOK_MODEL</code> set and pick its “byok” agent: the key then stays on your computer.</p>
            </fieldset>
        );
    }

    if (engine === 'account' && account) {
        const local = account.runsIn === 'local';
        const loginCommand = `npx @ultimate-ai-connector/bridge login ${account.name}`;
        return (
            <fieldset disabled={disabled} className="space-y-2 disabled:opacity-60" data-testid="account-settings">
                <p className="text-[11px] text-muted-foreground">Sign in with your own AI account: your plan or credits pay for the requests. No API key to copy.</p>
                <select aria-label="Account provider" data-testid="account-provider" className={fieldClass} value={accountProvider} onChange={e => setAccountProvider(e.target.value)}>
                    {KNOWN_ACCOUNTS.map(p => <option key={p.name} value={p.name}>{p.displayName}</option>)}
                </select>
                <Input aria-label="Account model" data-testid="account-model" className="h-8 text-xs" placeholder={account.defaultModel ? `Model id (default ${account.defaultModel})` : 'Model id (default: the account\'s first model)'} value={accountModel} onChange={e => setAccountModel(e.target.value)} />
                <div data-testid="account-setup" className="text-[11px] text-muted-foreground space-y-1 bg-muted/30 rounded p-2">
                    <p><span className="font-medium text-foreground">App:</span> {account.setup.app}</p>
                    <p><span className="font-medium text-foreground">You:</span> {account.setup.user}</p>
                </div>
                {local && (
                    <div className="space-y-2" data-testid="account-bridge">
                        <p className="text-[11px] text-muted-foreground">{account.displayName} signs in on your computer, never in this page. Start the bridge in a terminal:</p>
                        <div className="flex gap-1">
                            <code className="flex-1 text-[10px] bg-muted/50 rounded px-2 py-1 break-all">{startCommand}</code>
                            <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => navigator.clipboard?.writeText(startCommand).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</Button>
                        </div>
                        <Input aria-label="Pairing code" data-testid="account-pairing" className="h-8 text-xs" placeholder="Pairing code from the terminal" value={pairingCode} onChange={e => setPairingCode(e.target.value)} />
                        <Input aria-label="Bridge address" data-testid="account-bridge-url" className="h-8 text-xs" value={bridgeUrl} onChange={e => setBridgeUrl(e.target.value)} />
                        <p className="text-[11px] text-muted-foreground">Or sign in from the terminal: <code>{loginCommand}</code></p>
                    </div>
                )}
            </fieldset>
        );
    }

    if (engine === 'acp') {
        return (
            <fieldset disabled={disabled} className="space-y-2 disabled:opacity-60" data-testid="agent-settings">
                <p className="text-[11px] text-muted-foreground">Use an AI agent on your computer (OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi or ultimate-ai-connector). Start the bridge in a terminal:</p>
                <div className="flex gap-1">
                    <code data-testid="bridge-command" className="flex-1 text-[10px] bg-muted/50 rounded px-2 py-1 break-all">{startCommand}</code>
                    <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => navigator.clipboard?.writeText(startCommand).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</Button>
                </div>
                <Input aria-label="Pairing code" data-testid="bridge-pairing" className="h-8 text-xs" placeholder="Pairing code from the terminal" value={pairingCode} onChange={e => setPairingCode(e.target.value)} />
                <Input aria-label="Bridge address" data-testid="bridge-url" className="h-8 text-xs" value={bridgeUrl} onChange={e => setBridgeUrl(e.target.value)} />
                <Button size="sm" variant="outline" className="h-7 text-xs w-full" data-testid="bridge-check" disabled={checking} onClick={() => void check()}>{checking ? 'Checking…' : 'Find my agents'}</Button>
                {status && (
                    <p data-testid="bridge-status" className={`text-[11px] ${status.paired ? 'text-green-600' : 'text-amber-600'}`}>
                        {status.paired ? `Connected to the bridge: ${status.agents.length} agent(s) available.` : status.reason}
                    </p>
                )}
                {status?.agents.length ? (
                    <select aria-label="Agent" data-testid="bridge-agent" className={fieldClass} value={agentName} onChange={e => setAgentName(e.target.value)}>
                        {status.agents.map(a => <option key={a.name} value={a.name}>{a.displayName}</option>)}
                    </select>
                ) : null}
            </fieldset>
        );
    }
    return null;
}
