import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useId, useRef, useState } from 'react';
import { REASONING_EFFORTS } from '@ultimate-ai-connector/core';
import { useAIState } from '../hooks.js';
import { useAI, useOptionalLabels } from '../context.js';
import { defaultLabels } from '../labels.js';
import { useAgentSettings, useModels, useUsage } from '../models.js';
import { Icon } from './icons.js';
/** The controls' texts from the component labels (so `<AIProvider locale>` translates them). */
export function chatControlsLabels(l) {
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
export const defaultChatControlsLabels = chatControlsLabels(defaultLabels);
/**
 * The controls a chat shows next to its input, as chat apps do: the model (with "Auto" on the
 * device), reasoning effort and speed for keys and accounts, an Options panel (creativity, reply
 * length, and the on-device model's context size and KV cache), a connected agent's own settings,
 * and how full the context is. Each control appears only where the current source supports it.
 */
export function ChatControls({ value, onChange, className, model = true, reasoning = true, options = true, agentSettings = true, usage = true, labels: custom }) {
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
    return (_jsxs("div", { className: `uac-controls ${className ?? ''}`.trim(), children: [model && (models.models.length > 0 || device) ? (_jsxs("label", { className: `uac-chip${busy ? ' uac-chip--disabled' : ''}`, title: labels.model, children: [_jsx(Icon, { name: "model" }), _jsx("span", { className: "uac-chip__value", "aria-hidden": "true", children: modelText }), _jsx(Icon, { name: "chevron" }), _jsxs("select", { "aria-label": labels.model, value: models.current ?? '', disabled: busy, onChange: event => void models.select(event.target.value), children: [device ? _jsx("option", { value: "", children: labels.modelAuto }) : null, models.current && !models.models.some(m => m.id === models.current) ? _jsx("option", { value: models.current, children: models.current }) : null, !device && !models.current ? _jsx("option", { value: "", children: labels.model }) : null, models.models.map(m => _jsx("option", { value: m.id, children: m.name }, m.id))] })] })) : null, reasoning && cloud ? (_jsxs(_Fragment, { children: [_jsxs("label", { className: `uac-chip${value.effort ? ' uac-chip--set' : ''}`, title: labels.effort, children: [_jsx(Icon, { name: "effort" }), _jsxs("span", { className: "uac-chip__value", "aria-hidden": "true", children: [_jsx("span", { className: "uac-chip__label", children: labels.effort }), value.effort ? labels.efforts[value.effort] : labels.effortDefault] }), _jsx(Icon, { name: "chevron" }), _jsxs("select", { "aria-label": labels.effort, value: value.effort ?? '', onChange: event => onChange({ ...value, effort: (event.target.value || undefined) }), children: [_jsxs("option", { value: "", children: [labels.effort, ": ", labels.effortDefault] }), REASONING_EFFORTS.map(level => _jsxs("option", { value: level, children: [labels.effort, ": ", labels.efforts[level]] }, level))] })] }), _jsxs("label", { className: `uac-chip uac-chip--toggle${value.speed === 'fast' ? ' uac-chip--on' : ''}`, title: labels.speed, children: [_jsx("input", { type: "checkbox", "aria-describedby": `${id}-speed`, checked: value.speed === 'fast', onChange: event => onChange({ ...value, speed: event.target.checked ? 'fast' : undefined }) }), _jsx(Icon, { name: "fast" }), _jsx("span", { id: `${id}-speed`, className: "uac-chip__value", children: labels.fast })] })] })) : null, agentSettings && kind === 'agent' ? agentOptions.map(option => {
                const current = option.options?.find(choice => choice.value === String(option.currentValue))?.name ?? String(option.currentValue);
                return (_jsxs("label", { className: "uac-chip", title: option.name, children: [_jsx(Icon, { name: option.category === 'thought_level' ? 'effort' : 'settings' }), _jsxs("span", { className: "uac-chip__value", "aria-hidden": "true", children: [_jsx("span", { className: "uac-chip__label", children: option.name }), current] }), _jsx(Icon, { name: "chevron" }), _jsx("select", { "aria-label": option.name, value: String(option.currentValue), onChange: event => void agent.set(option.id, event.target.value), children: option.options?.map(choice => _jsxs("option", { value: choice.value, children: [option.name, ": ", choice.name] }, choice.value)) })] }, option.id));
            }) : null, options ? _jsx(OptionsPanel, { value: value, onChange: onChange, labels: labels, busy: busy }) : null, usage && meter.usedTokens !== undefined ? (_jsxs("span", { className: `uac-context${level ? ` uac-context--${level}` : ''}`, title: tooltip, children: [meter.fraction !== undefined ? _jsx(Ring, { fraction: meter.fraction }) : null, _jsxs("span", { className: "uac-context__value", "aria-hidden": "true", children: [compact(meter.usedTokens), meter.contextWindow ? ` / ${compact(meter.contextWindow)}` : ` ${labels.tokens}`] }), _jsxs("span", { className: "uac-visually-hidden", children: [labels.context, ": ", meter.usedTokens.toLocaleString(), meter.contextWindow ? ` / ${meter.contextWindow.toLocaleString()}` : '', " ", labels.tokens, meter.lastTurn?.estimated ? ` (${labels.estimated})` : ''] })] })) : null] }));
}
const LENGTHS = [256, 1024, 4096, 0];
const CONTEXT_SIZES = [2048, 4096, 8192, 16384, 32768, 65536, 131072];
const KV_TYPES = ['f16', 'q8_0', 'q4_0'];
/**
 * The Options chip and its panel: creativity and reply length for every source; for the on-device
 * model also its context size and KV cache, which apply when the model loads again.
 */
function OptionsPanel({ value, onChange, labels, busy }) {
    const engine = useAI();
    const state = useAIState();
    const [open, setOpen] = useState(false);
    const root = useRef(null);
    const panelId = useId();
    useEffect(() => {
        if (!open)
            return;
        const onPointer = (event) => {
            if (root.current && !root.current.contains(event.target))
                setOpen(false);
        };
        const onKey = (event) => {
            if (event.key === 'Escape')
                setOpen(false);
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
    const lengthName = (n) => (n === 0 ? labels.noLimit : n <= 256 ? labels.lengthShort : n <= 1024 ? labels.lengthMedium : labels.lengthLong);
    // Context size and KV cache are load settings: change the source, and the model loads with them on the next message.
    const setDevice = (patch) => {
        if (!device)
            return;
        const next = { ...device, ...patch };
        if ('contextWindow' in patch)
            next.webllmKvCache = patch.contextWindow ? { contextWindow: patch.contextWindow } : undefined;
        void engine.use(next, { load: false });
    };
    return (_jsxs("span", { className: "uac-popover-anchor", ref: root, children: [_jsxs("button", { type: "button", className: `uac-chip${open ? ' uac-chip--open' : ''}`, "aria-expanded": open, "aria-controls": panelId, onClick: () => setOpen(!open), children: [_jsx(Icon, { name: "settings" }), _jsx("span", { className: "uac-chip__value", children: labels.options })] }), open ? (_jsxs("div", { id: panelId, className: "uac-popover", role: "dialog", "aria-label": labels.options, children: [_jsxs("div", { className: "uac-popover__row", children: [_jsx("label", { htmlFor: `${panelId}-t`, children: labels.temperature }), _jsx("output", { children: temperature.toFixed(1) })] }), _jsx("input", { id: `${panelId}-t`, className: "uac-range", type: "range", min: 0, max: 2, step: 0.1, value: temperature, onChange: event => onChange({ ...value, temperature: Number(event.target.value) }) }), _jsx("div", { className: "uac-popover__label", children: labels.maxTokens }), _jsx("div", { className: "uac-segmented", role: "radiogroup", "aria-label": labels.maxTokens, children: LENGTHS.map(n => (_jsx("button", { type: "button", role: "radio", "aria-checked": length === n, className: length === n ? 'is-on' : '', onClick: () => onChange({ ...value, maxTokens: n }), children: lengthName(n) }, n))) }), device ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "uac-popover__divider", children: labels.device }), _jsxs("label", { className: "uac-popover__field", title: labels.contextSizeHint, children: [_jsx("span", { children: labels.contextSize }), _jsxs("select", { value: device.contextWindow ?? '', disabled: busy, onChange: event => setDevice({ contextWindow: event.target.value ? Number(event.target.value) : undefined }), children: [_jsx("option", { value: "", children: labels.auto }), sizes.map(size => _jsxs("option", { value: size, children: [compact(size), " ", labels.tokens] }, size))] })] }), _jsxs("label", { className: "uac-popover__field", title: labels.kvCacheHint, children: [_jsx("span", { children: labels.kvCache }), _jsxs("select", { value: device.kvCacheDtype ?? '', disabled: busy || engineKind === 'webgpu', onChange: event => setDevice({ kvCacheDtype: (event.target.value || undefined) }), children: [_jsx("option", { value: "", children: labels.auto }), KV_TYPES.map(type => _jsx("option", { value: type, children: type }, type))] })] }), _jsxs("p", { className: "uac-popover__hint", children: [engineKind === 'webgpu' ? `${labels.kvCache}: ${labels.kvCacheFixed} ` : '', labels.reloadHint] })] })) : null] })) : null] }));
}
/** 1234 → "1.2k", 200000 → "200k", 1048576 → "1M". */
function compact(n) {
    if (n < 1000)
        return String(n);
    if (n < 1_000_000)
        return `${Number((n / 1000).toFixed(n < 10_000 ? 1 : 0))}k`;
    return `${Number((n / 1_000_000).toFixed(1))}M`;
}
/** How full the context is, as a small ring. */
function Ring({ fraction }) {
    const r = 6;
    const c = 2 * Math.PI * r;
    return (_jsxs("svg", { className: "uac-ring", width: "16", height: "16", viewBox: "0 0 16 16", "aria-hidden": "true", children: [_jsx("circle", { cx: "8", cy: "8", r: r, className: "uac-ring__track" }), _jsx("circle", { cx: "8", cy: "8", r: r, className: "uac-ring__fill", strokeDasharray: `${Math.max(fraction * c, 0.5)} ${c}`, transform: "rotate(-90 8 8)" })] }));
}
//# sourceMappingURL=ChatControls.js.map