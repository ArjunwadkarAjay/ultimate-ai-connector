import { useId } from 'react';
import { REASONING_EFFORTS, type ReasoningEffort } from '@ultimate-ai-connector/core';
import { useAIState } from '../hooks.js';
import { useOptionalLabels } from '../context.js';
import { defaultLabels, type Labels } from '../labels.js';
import { useAgentSettings, useModels, useUsage } from '../models.js';

/** The per-request settings the controls change; pass them as `generateOptions`. */
export interface ChatSettings {
    effort?: ReasoningEffort;
    speed?: 'standard' | 'fast';
}

export interface ChatControlsLabels {
    model: string;
    effort: string;
    effortDefault: string;
    speed: string;
    standard: string;
    fast: string;
    context: string;
    tokens: string;
    estimated: string;
    efforts: Record<ReasoningEffort, string>;
}

/** The controls' texts from the component labels (so `<AIProvider locale>` translates them). */
export function chatControlsLabels(l: Labels): ChatControlsLabels {
    return {
        model: l.model, effort: l.effort, effortDefault: l.effortDefault, speed: l.speed, standard: l.speedStandard, fast: l.speedFast,
        context: l.context, tokens: l.tokens, estimated: l.estimated,
        efforts: { none: l.effortNone, minimal: l.effortMinimal, low: l.effortLow, medium: l.effortMedium, high: l.effortHigh, xhigh: l.effortXhigh, max: l.effortMax },
    };
}

export const defaultChatControlsLabels: ChatControlsLabels = chatControlsLabels(defaultLabels);

export interface ChatControlsProps {
    value: ChatSettings;
    onChange(next: ChatSettings): void;
    className?: string;
    /** Show the model picker (default true). */
    model?: boolean;
    /** Show effort and speed for keys and accounts (default true). */
    reasoning?: boolean;
    /** Show the connected agent's own settings (mode, reasoning level…) (default true). */
    agentSettings?: boolean;
    /** Show how full the context is (default true). */
    usage?: boolean;
    labels?: Partial<ChatControlsLabels>;
}

/**
 * The controls a chat shows next to its input, as chat apps do: the model, reasoning effort and
 * speed for keys and accounts, a connected agent's own settings, and how full the context is.
 * Each control appears only where the current source supports it.
 */
export function ChatControls({ value, onChange, className, model = true, reasoning = true, agentSettings = true, usage = true, labels: custom }: ChatControlsProps) {
    const base = chatControlsLabels(useOptionalLabels());
    const labels = { ...base, ...custom, efforts: { ...base.efforts, ...custom?.efforts } };
    const state = useAIState();
    const models = useModels();
    const agent = useAgentSettings();
    const meter = useUsage();
    const id = useId();
    const kind = state.source.kind;
    const cloud = kind === 'key' || kind === 'account';
    const agentOptions = agent.options.filter(option => option.type === 'select' && option.category !== 'model' && option.id !== 'model');

    return (
        <div className={`uac-controls ${className ?? ''}`.trim()}>
            {model && models.models.length > 0 ? (
                <label className="uac-control">
                    <span className="uac-visually-hidden">{labels.model}</span>
                    <select
                        aria-label={labels.model}
                        value={models.current ?? ''}
                        disabled={state.generating}
                        onChange={event => void models.select(event.target.value)}
                    >
                        {models.current && !models.models.some(m => m.id === models.current) ? <option value={models.current}>{models.current}</option> : null}
                        {!models.current ? <option value="">{labels.model}</option> : null}
                        {models.models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                </label>
            ) : null}
            {reasoning && cloud ? (
                <>
                    <label className="uac-control">
                        <span className="uac-visually-hidden">{labels.effort}</span>
                        <select aria-label={labels.effort} value={value.effort ?? ''} onChange={event => onChange({ ...value, effort: (event.target.value || undefined) as ReasoningEffort | undefined })}>
                            <option value="">{labels.effort}: {labels.effortDefault}</option>
                            {REASONING_EFFORTS.map(level => <option key={level} value={level}>{labels.effort}: {labels.efforts[level]}</option>)}
                        </select>
                    </label>
                    <label className="uac-control uac-check">
                        <input
                            type="checkbox"
                            aria-describedby={`${id}-speed`}
                            checked={value.speed === 'fast'}
                            onChange={event => onChange({ ...value, speed: event.target.checked ? 'fast' : undefined })}
                        />
                        <span id={`${id}-speed`}>{labels.fast}</span>
                    </label>
                </>
            ) : null}
            {agentSettings && kind === 'agent' ? agentOptions.map(option => (
                <label key={option.id} className="uac-control">
                    <span className="uac-visually-hidden">{option.name}</span>
                    <select aria-label={option.name} value={String(option.currentValue)} onChange={event => void agent.set(option.id, event.target.value)}>
                        {option.options?.map(choice => <option key={choice.value} value={choice.value}>{option.name}: {choice.name}</option>)}
                    </select>
                </label>
            )) : null}
            {usage && meter.usedTokens !== undefined ? (
                <span
                    className="uac-context"
                    title={meter.totals ? `${meter.totals.requests} × · in ${meter.totals.inputTokens.toLocaleString()} · out ${meter.totals.outputTokens.toLocaleString()}${meter.totals.cachedInputTokens ? ` · cached ${meter.totals.cachedInputTokens.toLocaleString()}` : ''}` : undefined}
                >
                    {meter.fraction !== undefined ? <meter min={0} max={1} low={0.7} high={0.9} optimum={0} value={meter.fraction} aria-label={labels.context} /> : null}
                    <span>
                        {labels.context}: {meter.usedTokens.toLocaleString()}
                        {meter.contextWindow ? ` / ${meter.contextWindow.toLocaleString()}` : ''} {labels.tokens}
                        {meter.lastTurn?.estimated ? ` (${labels.estimated})` : ''}
                    </span>
                </span>
            ) : null}
        </div>
    );
}
