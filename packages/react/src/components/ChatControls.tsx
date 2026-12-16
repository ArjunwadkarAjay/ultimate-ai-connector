import { useEffect, useId, useRef, useState } from 'react';
import { REASONING_EFFORTS, type AISource, type ReasoningEffort } from '@ultimate-ai-connector/core';
import { useAIState } from '../hooks.js';
import { useAI, useOptionalLabels } from '../context.js';
import { defaultLabels, type Labels } from '../labels.js';
import { useAgentSettings, useModels, useUsage } from '../models.js';
import { Icon } from './icons.js';

/** The per-request settings the controls change; pass them as `generateOptions`. */
export interface ChatSettings {
    effort?: ReasoningEffort;
    speed?: 'standard' | 'fast';
    /** Creativity (sampling temperature), 0–2. */
    temperature?: number;
    /** Longest reply in tokens; 0 = no limit. */
    maxTokens?: number;
}

export interface ChatControlsLabels {
    model: string;
    modelAuto: string;
    effort: string;
    effortDefault: string;
    speed: string;
    standard: string;
    fast: string;
    context: string;
    tokens: string;
    estimated: string;
    efforts: Record<ReasoningEffort, string>;
    options: string;
    temperature: string;
    maxTokens: string;
    noLimit: string;
    lengthShort: string;
    lengthMedium: string;
    lengthLong: string;
    device: string;
    contextSize: string;
    contextSizeHint: string;
    kvCache: string;
    kvCacheHint: string;
    kvCacheFixed: string;
    reloadHint: string;
    auto: string;
}

/** The controls' texts from the component labels (so `<AIProvider locale>` translates them). */
export function chatControlsLabels(l: Labels): ChatControlsLabels {
    return {
        model: l.model, modelAuto: l.modelAuto, effort: l.effort, effortDefault: l.effortDefault, speed: l.speed, standard: l.speedStandard, fast: l.speedFast,
        context: l.context, tokens: l.tokens, estimated: l.estimated,
        efforts: { none: l.effortNone, minimal: l.effortMinimal, low: l.effortLow, medium: l.effortMedium, high: l.effortHigh, xhigh: l.effortXhigh, max: l.effortMax },
        options: l.options, temperature: l.temperature, maxTokens: l.maxTokens, noLimit: l.noLimit,
        lengthShort: l.lengthShort, lengthMedium: l.lengthMedium, lengthLong: l.lengthLong,
        device: l.device, contextSize: l.contextSize, contextSizeHint: l.contextSizeHint, kvCache: l.kvCache, kvCacheHint: l.kvCacheHint,
        kvCacheFixed: l.kvCacheFixed, reloadHint: l.reloadHint, auto: l.auto,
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
    /** Show the Options panel: creativity and reply length, and context size and KV cache on the device (default true). */
    options?: boolean;
    /** Show the connected agent's own settings (mode, reasoning level…) (default true). */
    agentSettings?: boolean;
    /** Show how full the context is (default true). */
    usage?: boolean;
    labels?: Partial<ChatControlsLabels>;
}

/**
 * The controls a chat shows next to its input, as chat apps do: the model (with "Auto" on the
 * device), reasoning effort and speed for keys and accounts, an Options panel (creativity, reply
 * length, and the on-device model's context size and KV cache), a connected agent's own settings,
 * and how full the context is. Each control appears only where the current source supports it.
 */
export function ChatControls({ value, onChange, className, model = true, reasoning = true, options = true, agentSettings = true, usage = true, labels: custom }: ChatControlsProps) {
    const base = chatControlsLabels(useOptionalLabels());
    const labels = { ...base, ...custom, efforts: { ...base.efforts, ...custom?.efforts } };
    const state = useAIState();
    const models = useModels();
    const agent = useAgentSettings();
    const meter = useUsage();
    const id = useId();
    const kind = state.source.kind;
    const cloud = kind === 'key' || kind === 'account';
    const device = kind === 'device';
    const busy = state.generating || state.status === 'loading';
    const agentOptions = agent.options.filter(option => option.type === 'select' && option.category !== 'model' && option.id !== 'model');

    const selectedModel = models.models.find(m => m.id === models.current)?.name ?? models.current;
    // On the device, no chosen model means "Auto": show what it picked once loaded.
    const modelText = device && !models.current
        ? (models.loadedName ? `${labels.auto} · ${models.loadedName}` : labels.modelAuto)
        : selectedModel || labels.model;
    const tooltip = meter.totals
        ? `${labels.context}: ${meter.usedTokens?.toLocaleString() ?? 0}${meter.contextWindow ? ` / ${meter.contextWindow.toLocaleString()}` : ''} ${labels.tokens}`
            + ` · ${meter.totals.requests} × · in ${meter.totals.inputTokens.toLocaleString()} · out ${meter.totals.outputTokens.toLocaleString()}`
            + (meter.totals.cachedInputTokens ? ` · cached ${meter.totals.cachedInputTokens.toLocaleString()}` : '')
            + (meter.lastTurn?.estimated ? ` (${labels.estimated})` : '')
        : undefined;
    const level = meter.fraction === undefined ? undefined : meter.fraction >= 0.9 ? 'high' : meter.fraction >= 0.7 ? 'mid' : 'low';

    return (
        <div className={`uac-controls ${className ?? ''}`.trim()}>
            {model && (models.models.length > 0 || device) ? (
                <label className={`uac-chip${busy ? ' uac-chip--disabled' : ''}`} title={labels.model}>
                    <Icon name="model" />
                    <span className="uac-chip__value" aria-hidden="true">{modelText}</span>
                    <Icon name="chevron" />
                    <select
                        aria-label={labels.model}
                        value={models.current ?? ''}
                        disabled={busy}
                        onChange={event => void models.select(event.target.value)}
                    >
                        {device ? <option value="">{labels.modelAuto}</option> : null}
                        {models.current && !models.models.some(m => m.id === models.current) ? <option value={models.current}>{models.current}</option> : null}
                        {!device && !models.current ? <option value="">{labels.model}</option> : null}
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
            {options ? <OptionsPanel value={value} onChange={onChange} labels={labels} busy={busy} /> : null}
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

const LENGTHS = [256, 1024, 4096, 0] as const;
const CONTEXT_SIZES = [2048, 4096, 8192, 16384, 32768, 65536, 131072];
const KV_TYPES = ['f16', 'q8_0', 'q4_0'] as const;

/**
 * The Options chip and its panel: creativity and reply length for every source; for the on-device
 * model also its context size and KV cache, which apply when the model loads again.
 */
function OptionsPanel({ value, onChange, labels, busy }: { value: ChatSettings; onChange(next: ChatSettings): void; labels: ChatControlsLabels; busy: boolean }) {
    const engine = useAI();
    const state = useAIState();
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLSpanElement>(null);
    const panelId = useId();

    useEffect(() => {
        if (!open) return;
        const onPointer = (event: PointerEvent) => {
            if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const source = state.source;
    const device = source.kind === 'device' ? source : null;
    const engineKind = state.config?.engine;
    const nativeWindow = state.config?.model.nativeContextWindow;
    const sizes = CONTEXT_SIZES.filter(size => !nativeWindow || size <= nativeWindow);
    const temperature = value.temperature ?? 0.7;
    const length = value.maxTokens ?? 1024;
    const lengthName = (n: number) => (n === 0 ? labels.noLimit : n <= 256 ? labels.lengthShort : n <= 1024 ? labels.lengthMedium : labels.lengthLong);

    // Context size and KV cache are load settings: change the source, and the model loads with them on the next message.
    const setDevice = (patch: Partial<Extract<AISource, { kind: 'device' }>>) => {
        if (!device) return;
        const next = { ...device, ...patch };
        if ('contextWindow' in patch) next.webllmKvCache = patch.contextWindow ? { contextWindow: patch.contextWindow } : undefined;
        void engine.use(next, { load: false });
    };

    return (
        <span className="uac-popover-anchor" ref={root}>
            <button
                type="button"
                className={`uac-chip${open ? ' uac-chip--open' : ''}`}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen(!open)}
            >
                <Icon name="settings" />
                <span className="uac-chip__value">{labels.options}</span>
            </button>
            {open ? (
                <div id={panelId} className="uac-popover" role="dialog" aria-label={labels.options}>
                    <div className="uac-popover__row">
                        <label htmlFor={`${panelId}-t`}>{labels.temperature}</label>
                        <output>{temperature.toFixed(1)}</output>
                    </div>
                    <input id={`${panelId}-t`} className="uac-range" type="range" min={0} max={2} step={0.1} value={temperature}
                        onChange={event => onChange({ ...value, temperature: Number(event.target.value) })} />

                    <div className="uac-popover__label">{labels.maxTokens}</div>
                    <div className="uac-segmented" role="radiogroup" aria-label={labels.maxTokens}>
                        {LENGTHS.map(n => (
                            <button key={n} type="button" role="radio" aria-checked={length === n} className={length === n ? 'is-on' : ''}
                                onClick={() => onChange({ ...value, maxTokens: n })}>
                                {lengthName(n)}
                            </button>
                        ))}
                    </div>

                    {device ? (
                        <>
                            <div className="uac-popover__divider">{labels.device}</div>
                            <label className="uac-popover__field" title={labels.contextSizeHint}>
                                <span>{labels.contextSize}</span>
                                <select value={device.contextWindow ?? ''} disabled={busy} onChange={event => setDevice({ contextWindow: event.target.value ? Number(event.target.value) : undefined })}>
                                    <option value="">{labels.auto}</option>
                                    {sizes.map(size => <option key={size} value={size}>{compact(size)} {labels.tokens}</option>)}
                                </select>
                            </label>
                            <label className="uac-popover__field" title={labels.kvCacheHint}>
                                <span>{labels.kvCache}</span>
                                <select value={device.kvCacheDtype ?? ''} disabled={busy || engineKind === 'webgpu'} onChange={event => setDevice({ kvCacheDtype: (event.target.value || undefined) as typeof KV_TYPES[number] | undefined })}>
                                    <option value="">{labels.auto}</option>
                                    {KV_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
                                </select>
                            </label>
                            <p className="uac-popover__hint">{engineKind === 'webgpu' ? `${labels.kvCache}: ${labels.kvCacheFixed} ` : ''}{labels.reloadHint}</p>
                        </>
                    ) : null}
                </div>
            ) : null}
        </span>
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
