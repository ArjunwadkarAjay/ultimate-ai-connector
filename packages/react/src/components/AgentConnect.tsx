import { useState } from 'react';
import { BRIDGE_COMMAND, pairingCodeFromLocation } from '@ultimate-ai-connector/core';
import { useAI, useLabels } from '../context.js';
import { useLocalBridge } from '../hooks.js';

export interface AgentConnectProps {
    className?: string;
    bridgeUrl?: string;
    /** The site the bridge must allow. Default: this page's origin. */
    origin?: string;
    /** The command shown to start the bridge. Default: `BRIDGE_COMMAND --allow-origin <origin>` (the latest bridge from GitHub). */
    command?: string;
    onConnected?: (agent: string) => void;
}

/**
 * Use the AI agent on the user's computer (OpenCode, Claude Code, Codex…): shows the command that
 * starts the bridge, takes the pairing code it prints, and lists the agents it offers.
 */
export function AgentConnect({ className, bridgeUrl, origin, command: customCommand, onConnected }: AgentConnectProps) {
    const engine = useAI();
    const labels = useLabels();
    const [code, setCode] = useState(() => pairingCodeFromLocation() ?? '');
    const [submitted, setSubmitted] = useState(code);
    const [copied, setCopied] = useState(false);
    const [error, setError] = useState('');
    const { status, refresh } = useLocalBridge({ bridgeUrl, pairingCode: submitted });
    const site = origin ?? (globalThis as { location?: Location }).location?.origin ?? 'https://your.site';
    const command = customCommand ?? `${BRIDGE_COMMAND} --allow-origin ${site}`;

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(command);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

    const connect = async (name: string) => {
        setError('');
        try {
            await engine.use({ kind: 'agent', name, pairingCode: submitted, ...(bridgeUrl ? { bridgeUrl } : {}) });
            onConnected?.(name);
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
        }
    };

    return (
        <div className={`uac-agent ${className ?? ''}`.trim()}>
            <p>{labels.bridgeStart}</p>
            <div className="uac-command">
                <code>{command}</code>
                <button type="button" className="uac-button uac-button--quiet" onClick={() => void copy()}>{copied ? labels.copied : labels.copy}</button>
            </div>
            <form className="uac-actions" onSubmit={event => {
                event.preventDefault();
                setSubmitted(code.trim());
            }}>
                <input aria-label={labels.pairingCode} placeholder={labels.pairingCode} value={code} onChange={event => setCode(event.target.value)} />
                <button type="submit" className="uac-button">{labels.pair}</button>
                <button type="button" className="uac-button uac-button--quiet" onClick={() => void refresh()}>{labels.refresh}</button>
            </form>
            {status === null ? <p className="uac-muted">{labels.checking}</p> : status.paired ? (
                status.agents.length === 0 ? <p className="uac-muted">{labels.noAgents}</p> : (
                    <ul className="uac-list">
                        {status.agents.map(agent => (
                            <li key={agent.name} className="uac-list__item">
                                <span>{agent.displayName}</span>
                                <button type="button" className="uac-button" onClick={() => void connect(agent.name)}>{labels.useThis}</button>
                            </li>
                        ))}
                    </ul>
                )
            ) : <p className="uac-muted">{status.reason}</p>}
            {error ? <p className="uac-error" role="alert">{error}</p> : null}
        </div>
    );
}
