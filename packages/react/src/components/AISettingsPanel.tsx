import { useState, type ReactNode } from 'react';
import { useLabels } from '../context.js';
import { useAIState } from '../hooks.js';
import { useAISettings, type AISettings } from '../settings.js';
import { useModels } from '../models.js';
import { REASONING_EFFORTS, type ReasoningEffort } from '@ultimate-ai-connector/core';

export interface AISettingsPanelProps {
    className?: string;
    /** Which groups to show (default all). */
    sections?: Array<'model' | 'reply' | 'advanced'>;
    /** Show the "Load model" button for this-device models (default true). */
    applyButton?: boolean;
}

const FAMILIES = ['', 'llama', 'qwen', 'phi', 'smollm', 'gemma'];

/** Every engine setting as a form, with a short label and a tooltip each. Changes apply at once. */
export function AISettingsPanel({ className, sections = ['model', 'reply', 'advanced'], applyButton = true }: AISettingsPanelProps) {
    const labels = useLabels();
    const state = useAIState();
    const { settings, set, reset, applyModel } = useAISettings();
    const [error, setError] = useState('');
    const models = useModels();
    const cloud = state.source.kind === 'key' || state.source.kind === 'account';
    const effortName: Record<ReasoningEffort, string> = { none: labels.effortNone, minimal: labels.effortMinimal, low: labels.effortLow, medium: labels.effortMedium, high: labels.effortHigh, xhigh: labels.effortXhigh, max: labels.effortMax };

    const field = (name: string, hint: string, control: ReactNode, value?: string) => (
        <label className="uac-setting">
            <span className="uac-setting__label">
                {name}
                <span className="uac-tip" tabIndex={0} role="img" aria-label={hint} data-tip={hint}>i</span>
                {value !== undefined ? <span className="uac-setting__value">{value}</span> : null}
            </span>
            {control}
        </label>
    );
    const range = (key: keyof AISettings, min: number, max: number, step: number) => (
        <input type="range" min={min} max={max} step={step} value={Number(settings[key] ?? 0)} onChange={e => set({ [key]: Number(e.target.value) } as Partial<AISettings>)} />
    );
    const number = (key: keyof AISettings, min: number, max: number, step: number) => (
        <input type="number" min={min} max={max} step={step} value={Number(settings[key] ?? 0)} onChange={e => set({ [key]: Number(e.target.value) } as Partial<AISettings>)} />
    );

    return (
        <div className={`uac-settings ${className ?? ''}`.trim()} data-testid="uac-settings">
            {sections.includes('model') ? (
                <fieldset className="uac-settings__group">
                    <legend>{labels.settingsModel}</legend>
                    {cloud && models.models.length > 0 ? field(labels.providerModel, labels.providerModelHint,
                        <select value={models.current ?? ''} disabled={state.generating} onChange={e => void models.select(e.target.value).catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))}>
                            {!models.current ? <option value="">{labels.modelPlaceholder}</option> : null}
                            {models.current && !models.models.some(m => m.id === models.current) ? <option value={models.current}>{models.current}</option> : null}
                            {models.models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>) : null}
                    {field(labels.model, labels.modelHint,
                        <input value={settings.model} placeholder={labels.modelAuto} onChange={e => set({ model: e.target.value })} />)}
                    {field(labels.family, labels.familyHint,
                        <select value={settings.family} onChange={e => set({ family: e.target.value })}>
                            {FAMILIES.map(f => <option key={f} value={f}>{f ? f[0].toUpperCase() + f.slice(1) : labels.familyAny}</option>)}
                        </select>)}
                    {field(labels.downloads, labels.downloadsHint,
                        <select value={settings.downloadPolicy} onChange={e => set({ downloadPolicy: e.target.value as AISettings['downloadPolicy'] })}>
                            <option value="ask">{labels.policyAsk}</option>
                            <option value="auto">{labels.policyAuto}</option>
                            <option value="never">{labels.policyNever}</option>
                        </select>)}
                    {applyButton ? (
                        <button type="button" className="uac-button" disabled={state.status === 'loading'} onClick={() => {
                            setError('');
                            applyModel().catch(caught => setError(caught instanceof Error ? caught.message : String(caught)));
                        }}>{labels.applyModel}</button>
                    ) : null}
                    {error ? <p className="uac-error" role="alert">{error}</p> : null}
                </fieldset>
            ) : null}
            {sections.includes('reply') ? (
                <fieldset className="uac-settings__group">
                    <legend>{labels.settingsReply}</legend>
                    {field(labels.systemPrompt, labels.systemPromptHint,
                        <textarea rows={2} value={settings.systemPrompt} placeholder={labels.systemPromptPlaceholder} onChange={e => set({ systemPrompt: e.target.value })} />)}
                    {field(labels.temperature, labels.temperatureHint, range('temperature', 0, 2, 0.1), settings.temperature.toFixed(1))}
                    {field(labels.maxTokens, labels.maxTokensHint, range('maxTokens', 0, 4096, 64), settings.maxTokens ? String(settings.maxTokens) : labels.noLimit)}
                    {field(labels.effort, labels.effortHint,
                        <select value={settings.effort ?? ''} onChange={e => set({ effort: (e.target.value || null) as ReasoningEffort | null })}>
                            <option value="">{labels.effortDefault}</option>
                            {REASONING_EFFORTS.map(level => <option key={level} value={level}>{effortName[level]}</option>)}
                        </select>)}
                    {field(labels.speed, labels.speedHint,
                        <select value={settings.speed} onChange={e => set({ speed: e.target.value as AISettings['speed'] })}>
                            <option value="standard">{labels.speedStandard}</option>
                            <option value="fast">{labels.speedFast}</option>
                        </select>)}
                </fieldset>
            ) : null}
            {sections.includes('advanced') ? (
                <details className="uac-settings__group uac-settings__advanced">
                    <summary>{labels.settingsAdvanced}</summary>
                    <div className="uac-settings__grid">
                        {field('Top P', labels.topPHint, number('topP', 0, 1, 0.05))}
                        {field('Top K', labels.topKHint, number('topK', 1, 200, 1))}
                        {field('Min P', labels.minPHint, number('minP', 0, 1, 0.01))}
                        {field(labels.repeatPenalty, labels.repeatPenaltyHint, number('repeatPenalty', 1, 2, 0.05))}
                        {field(labels.presencePenalty, labels.penaltyHint, number('presencePenalty', -2, 2, 0.1))}
                        {field(labels.frequencyPenalty, labels.penaltyHint, number('frequencyPenalty', -2, 2, 0.1))}
                        {field(labels.seed, labels.seedHint,
                            <input type="number" value={settings.seed ?? ''} placeholder={labels.random} onChange={e => set({ seed: e.target.value === '' ? null : Number(e.target.value) })} />)}
                        {field(labels.stopWords, labels.stopWordsHint,
                            <input value={settings.stop.join(', ')} placeholder="User:, ###" onChange={e => set({ stop: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} />)}
                    </div>
                </details>
            ) : null}
            <button type="button" className="uac-button uac-button--quiet uac-settings__reset" onClick={reset}>{labels.reset}</button>
        </div>
    );
}
