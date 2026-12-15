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

    const selectedModel = models.models.find(m => m.id === models.current)?.name ?? models.current;
    const tooltip = meter.totals
        ? `${labels.context}: ${meter.usedTokens?.toLocaleString() ?? 0}${meter.contextWindow ? ` / ${meter.contextWindow.toLocaleString()}` : ''} ${labels.tokens}`
            + ` · ${meter.totals.requests} × · in ${meter.totals.inputTokens.toLocaleString()} · out ${meter.totals.outputTokens.toLocaleString()}`
            + (meter.totals.cachedInputTokens ? ` · cached ${meter.totals.cachedInputTokens.toLocaleString()}` : '')
            + (meter.lastTurn?.estimated ? ` (${labels.estimated})` : '')
        : undefined;
    const level = meter.fraction === undefined ? undefined : meter.fraction >= 0.9 ? 'high' : meter.fraction >= 0.7 ? 'mid' : 'low';

    return (
        <div className={`uac-controls ${className ?? ''}`.trim()}>
            {model && models.models.length > 0 ? (
                <label className={`uac-chip${state.generating ? ' uac-chip--disabled' : ''}`} title={labels.model}>
                    <Icon name="model" />
                    <span className="uac-chip__value" aria-hidden="true">{selectedModel || labels.model}</span>
                    <Icon name="chevron" />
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
                    <label className={`uac-chip${value.effort ? ' uac-chip--set' : ''}`} title={labels.effort}>
                        <Icon name="effort" />
                        <span className="uac-chip__value" aria-hidden="true">
                            <span className="uac-chip__label">{labels.effort}</span>
                            {value.effort ? labels.efforts[value.effort] : labels.effortDefault}
                        </span>
                        <Icon name="chevron" />
                        <select aria-label={labels.effort} value={value.effort ?? ''} onChange={event => onChange({ ...value, effort: (event.target.value || undefined) as ReasoningEffort | undefined })}>
                            <option value="">{labels.effort}: {labels.effortDefault}</option>
                            {REASONING_EFFORTS.map(level => <option key={level} value={level}>{labels.effort}: {labels.efforts[level]}</option>)}
                        </select>
                    </label>
                    <label className={`uac-chip uac-chip--toggle${value.speed === 'fast' ? ' uac-chip--on' : ''}`} title={labels.speed}>
                        <input
                            type="checkbox"
                            aria-describedby={`${id}-speed`}
                            checked={value.speed === 'fast'}
                            onChange={event => onChange({ ...value, speed: event.target.checked ? 'fast' : undefined })}
                        />
                        <Icon name="fast" />
                        <span id={`${id}-speed`} className="uac-chip__value">{labels.fast}</span>
                    </label>
                </>
            ) : null}
            {agentSettings && kind === 'agent' ? agentOptions.map(option => {
                const current = option.options?.find(choice => choice.value === String(option.currentValue))?.name ?? String(option.currentValue);
                return (
                    <label key={option.id} className="uac-chip" title={option.name}>
                        <Icon name={option.category === 'thought_level' ? 'effort' : 'settings'} />
                        <span className="uac-chip__value" aria-hidden="true">
                            <span className="uac-chip__label">{option.name}</span>
                            {current}
                        </span>
                        <Icon name="chevron" />
                        <select aria-label={option.name} value={String(option.currentValue)} onChange={event => void agent.set(option.id, event.target.value)}>
                            {option.options?.map(choice => <option key={choice.value} value={choice.value}>{option.name}: {choice.name}</option>)}
                        </select>
                    </label>
                );
            }) : null}
            {usage && meter.usedTokens !== undefined ? (
                <span className={`uac-context${level ? ` uac-context--${level}` : ''}`} title={tooltip}>
                    {meter.fraction !== undefined ? <Ring fraction={meter.fraction} /> : null}
                    <span className="uac-context__value" aria-hidden="true">
                        {compact(meter.usedTokens)}{meter.contextWindow ? ` / ${compact(meter.contextWindow)}` : ` ${labels.tokens}`}
                    </span>
                    <span className="uac-visually-hidden">
                        {labels.context}: {meter.usedTokens.toLocaleString()}
                        {meter.contextWindow ? ` / ${meter.contextWindow.toLocaleString()}` : ''} {labels.tokens}
                        {meter.lastTurn?.estimated ? ` (${labels.estimated})` : ''}
                    </span>
                </span>
            ) : null}
        </div>
    );
}

/** 1234 → "1.2k", 200000 → "200k", 1048576 → "1M". */
function compact(n: number): string {
    if (n < 1000) return String(n);
    if (n < 1_000_000) return `${Number((n / 1000).toFixed(n < 10_000 ? 1 : 0))}k`;
    return `${Number((n / 1_000_000).toFixed(1))}M`;
}

/** How full the context is, as a small ring. */
function Ring({ fraction }: { fraction: number }) {
    const r = 6;
    const c = 2 * Math.PI * r;
    return (
        <svg className="uac-ring" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r={r} className="uac-ring__track" />
            <circle cx="8" cy="8" r={r} className="uac-ring__fill" strokeDasharray={`${Math.max(fraction * c, 0.5)} ${c}`} transform="rotate(-90 8 8)" />
        </svg>
    );
}

const PATHS: Record<string, string> = {
    model: 'M9.94 14.06 8 20l-1.94-5.94L0 12l6.06-1.94L8 4l1.94 6.06L16 12zM19 3l.9 2.1L22 6l-2.1.9L19 9l-.9-2.1L16 6l2.1-.9z',
    effort: 'M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Zm0 0a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Zm0-13v13',
    fast: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
    settings: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
    chevron: 'm6 9 6 6 6-6',
};

function Icon({ name }: { name: keyof typeof PATHS }) {
    return (
        <svg className={`uac-icon uac-icon--${name}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={PATHS[name]} />
        </svg>
    );
}
