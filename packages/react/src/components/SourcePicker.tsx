import { useState } from 'react';
import type { AISourceKind } from '@ultimate-ai-connector/core';
import { useAI, useLabels } from '../context.js';
import { useAIState, useSources } from '../hooks.js';
import { formatSize } from '../labels.js';
import { ApiKeyForm, type ApiKeyFormProps } from './ApiKeyForm.js';
import { AccountSwitcher } from './AccountSwitcher.js';
import { AgentConnect } from './AgentConnect.js';

export interface SourcePickerProps {
    className?: string;
    /** Which choices to offer, in this order. Default: device, browser, key, account, agent. */
    kinds?: AISourceKind[];
    /** Props for the key form (providers, allowRemember…). */
    keyForm?: Omit<ApiKeyFormProps, 'className'>;
    /** Account providers to offer. */
    accountProviders?: string[];
    /** Called after the user switched source. */
    onChange?: (kind: AISourceKind) => void;
}

const ALL: AISourceKind[] = ['device', 'browser', 'key', 'account', 'agent'];

/**
 * Lets the user choose where the AI runs: a model on this device, the browser's built-in AI, their
 * API key, their AI account (several per provider) or the agent on their computer.
 */
export function SourcePicker({ className, kinds = ALL, keyForm, accountProviders, onChange }: SourcePickerProps) {
    const engine = useAI();
    const labels = useLabels();
    const state = useAIState();
    const { sources } = useSources();
    const [tab, setTab] = useState<AISourceKind>(kinds.includes(state.source.kind) ? state.source.kind : kinds[0]);
    const [error, setError] = useState('');

    const choose = async (kind: 'device' | 'browser') => {
        setError('');
        try {
            await engine.use({ kind });
            onChange?.(kind);
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
        }
    };
    const active = (kind: AISourceKind) => state.source.kind === kind && state.status !== 'idle' && state.status !== 'error';
    const download = sources?.device.download;

    return (
        <div className={`uac-picker ${className ?? ''}`.trim()}>
            <div className="uac-tabs" role="tablist">
                {kinds.map(kind => (
                    <button key={kind} type="button" role="tab" id={`uac-tab-${kind}`} aria-selected={tab === kind} aria-controls={`uac-panel-${kind}`}
                        className={`uac-tab${tab === kind ? ' uac-tab--selected' : ''}`} onClick={() => setTab(kind)}>
                        {labels[kind]}{state.source.kind === kind ? ' •' : ''}
                    </button>
                ))}
            </div>
            <div className="uac-panel" role="tabpanel" id={`uac-panel-${tab}`} aria-labelledby={`uac-tab-${tab}`}>
                {tab === 'device' ? (
                    <div>
                        <p className="uac-muted">{labels.deviceHint}</p>
                        {!sources ? <p className="uac-muted">{labels.checking}</p> : sources.device.available ? (
                            <p>
                                <strong>{download?.modelName}</strong>
                                <span className="uac-muted"> · {download?.cached ? labels.alreadyDownloaded : `${formatSize(download?.downloadMB ?? 0)} ${labels.download}`} · {sources.device.tierName}</span>
                            </p>
                        ) : <p className="uac-error">{labels.notAvailable}: {sources.device.reason}</p>}
                        <button type="button" className="uac-button uac-button--primary" disabled={active('device') || sources?.device.available === false} onClick={() => void choose('device')}>
                            {active('device') ? labels.inUse : labels.useThis}
                        </button>
                    </div>
                ) : null}
                {tab === 'browser' ? (
                    <div>
                        <p className="uac-muted">{labels.browserHint}</p>
                        {sources && !sources.browser.available ? <p className="uac-error">{labels.notAvailable}: {sources.browser.reason}</p> : null}
                        <button type="button" className="uac-button uac-button--primary" disabled={active('browser') || !sources?.browser.available} onClick={() => void choose('browser')}>
                            {active('browser') ? labels.inUse : labels.useThis}
                        </button>
                    </div>
                ) : null}
                {tab === 'key' ? <ApiKeyForm {...keyForm} onConnected={() => {
                    keyForm?.onConnected?.();
                    onChange?.('key');
                }} /> : null}
                {tab === 'account' ? <AccountSwitcher providers={accountProviders ?? sources?.accountProviders.map(p => p.name)} /> : null}
                {tab === 'agent' ? <AgentConnect onConnected={() => onChange?.('agent')} /> : null}
                {error ? <p className="uac-error" role="alert">{error}</p> : null}
            </div>
        </div>
    );
}
