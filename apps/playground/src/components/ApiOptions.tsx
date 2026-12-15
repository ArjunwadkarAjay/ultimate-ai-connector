import { useEffect, useState } from 'react';
import { REASONING_EFFORTS, type FinishInfo, type GenerateOptions, type InitializeOptions, type ReasoningEffort, type UsageTotals } from '@ultimate-ai-connector/core';
import { Layers } from 'lucide-react';
import { Input } from '@/components/ui/input';

/**
 * Every option the playground can test beyond sampling: the cloud API options (reasoning effort,
 * speed, structured output, user id, any extra field) and the KV cache / context settings of the
 * on-device engines. Sent with each request (cloud options) or used when connecting (KV cache).
 */
export interface ApiOptionsValue {
    effort?: ReasoningEffort;
    speed?: 'standard' | 'fast';
    /** A JSON schema as text; the reply must match it. */
    jsonSchema?: string;
    userId?: string;
    /** More request fields as JSON text, e.g. {"service_tier":"flex"}. */
    extraBody?: string;
    /** wllama (WASM) / llama.cpp: context size and KV cache precision. */
    contextWindow?: number;
    kvCacheDtype?: 'f16' | 'q8_0' | 'q4_0';
    /** WebLLM (WebGPU): KV cache size. */
    webllmContextWindow?: number;
    webllmSlidingWindow?: number;
    webllmAttentionSink?: number;
}

function parseJson(text: string | undefined): Record<string, unknown> | undefined {
    if (!text?.trim()) return undefined;
    try {
        const value = JSON.parse(text);
        return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
    } catch {
        return undefined;
    }
}

/** The per-request options (`generate` / `generateStream`). */
export function apiGenerateOptions(value: ApiOptionsValue): Partial<GenerateOptions> {
    const schema = parseJson(value.jsonSchema);
    const extra = parseJson(value.extraBody);
    return {
        ...(value.effort ? { effort: value.effort } : {}),
        ...(value.speed === 'fast' ? { speed: 'fast' as const } : {}),
        ...(schema ? { jsonSchema: { name: 'response', schema } } : {}),
        ...(value.userId?.trim() ? { userId: value.userId.trim() } : {}),
        ...(extra ? { extraBody: extra } : {}),
    };
}

/** The load options (KV cache and context), applied when the engine connects. */
export function engineLoadOptions(value: ApiOptionsValue): Pick<InitializeOptions, 'contextWindow' | 'kvCacheDtype' | 'webllmKvCache'> {
    const webllm = {
        ...(value.webllmContextWindow ? { contextWindow: value.webllmContextWindow } : {}),
        ...(value.webllmSlidingWindow ? { slidingWindow: value.webllmSlidingWindow } : {}),
        ...(value.webllmAttentionSink ? { attentionSink: value.webllmAttentionSink } : {}),
    };
    return {
        ...(value.contextWindow ? { contextWindow: value.contextWindow } : {}),
        ...(value.kvCacheDtype ? { kvCacheDtype: value.kvCacheDtype } : {}),
        ...(Object.keys(webllm).length ? { webllmKvCache: webllm } : {}),
    };
}

const label = 'text-[10px] font-bold text-muted-foreground uppercase';
const field = 'h-7 text-[11px] font-mono bg-background/50';
const select = 'h-7 w-full rounded-md border border-input bg-background/50 px-2 text-[11px]';
const area = 'w-full rounded-md border border-input bg-background/50 p-2 text-[11px] font-mono';
const numberOrUndefined = (text: string) => (text.trim() === '' ? undefined : Number(text));

interface EngineLike {
    subscribe?(listener: (state: { usage?: UsageTotals; lastTurn?: FinishInfo }) => void): () => void;
    getState?(): { usage?: UsageTotals; lastTurn?: FinishInfo };
}

/** The sidebar panel: cloud API options, KV cache, and what the last requests used. */
export function ApiOptionsPanel({ value, onChange, engine }: { value: ApiOptionsValue; onChange(next: ApiOptionsValue): void; engine?: EngineLike | null }) {
    const set = (patch: Partial<ApiOptionsValue>) => onChange({ ...value, ...patch });
    const schemaBad = Boolean(value.jsonSchema?.trim()) && !parseJson(value.jsonSchema);
    const extraBad = Boolean(value.extraBody?.trim()) && !parseJson(value.extraBody);
    const usage = useEngineUsage(engine);

    return (
        <details className="mt-4 group border border-border/50 rounded-lg overflow-hidden bg-secondary/20" data-testid="api-options">
            <summary className="cursor-pointer bg-secondary/40 px-3 py-2 text-[10px] uppercase tracking-wider font-bold hover:bg-secondary/60 flex items-center gap-2">
                <Layers size={12} className="text-primary/70" /> Cloud API, KV cache &amp; usage
            </summary>
            <div className="p-3 space-y-3 bg-background/30">
                <p className="text-[10px] text-muted-foreground">Cloud options apply to API keys, accounts and agents; on-device engines ignore them.</p>
                <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1.5">
                        <span className={label}>Reasoning effort</span>
                        <select aria-label="Reasoning effort" className={select} value={value.effort ?? ''} onChange={e => set({ effort: (e.target.value || undefined) as ReasoningEffort | undefined })}>
                            <option value="">Model default</option>
                            {REASONING_EFFORTS.map(level => <option key={level} value={level}>{level}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1.5">
                        <span className={label}>Speed</span>
                        <select aria-label="Speed" className={select} value={value.speed ?? 'standard'} onChange={e => set({ speed: e.target.value as 'standard' | 'fast' })}>
                            <option value="standard">Standard</option>
                            <option value="fast">Fast</option>
                        </select>
                    </label>
                </div>
                <label className="block space-y-1.5">
                    <span className={label}>JSON schema (structured output)</span>
                    <textarea aria-label="JSON schema" rows={3} className={area} placeholder='{"type":"object","properties":{"answer":{"type":"string"}},"required":["answer"]}' value={value.jsonSchema ?? ''} onChange={e => set({ jsonSchema: e.target.value })} />
                    {schemaBad ? <span className="text-[10px] text-red-500">Not a JSON object: not sent.</span> : null}
                </label>
                <label className="block space-y-1.5">
                    <span className={label}>End-user id</span>
                    <Input aria-label="End-user id" className={field} placeholder="a hashed id" value={value.userId ?? ''} onChange={e => set({ userId: e.target.value })} />
                </label>
                <label className="block space-y-1.5">
                    <span className={label}>Extra request fields (JSON)</span>
                    <textarea aria-label="Extra request fields" rows={2} className={area} placeholder='{"service_tier":"flex"}' value={value.extraBody ?? ''} onChange={e => set({ extraBody: e.target.value })} />
                    {extraBad ? <span className="text-[10px] text-red-500">Not a JSON object: not sent.</span> : null}
                </label>

                <p className="text-[10px] text-muted-foreground pt-2 border-t border-border/40">KV cache: applied the next time you connect.</p>
                <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1.5">
                        <span className={label}>Context size</span>
                        <Input aria-label="Context window" type="number" min="256" step="256" className={field} placeholder="auto" value={value.contextWindow ?? ''} onChange={e => set({ contextWindow: numberOrUndefined(e.target.value) })} />
                    </label>
                    <label className="space-y-1.5">
                        <span className={label}>KV cache type</span>
                        <select aria-label="KV cache type" className={select} value={value.kvCacheDtype ?? ''} onChange={e => set({ kvCacheDtype: (e.target.value || undefined) as ApiOptionsValue['kvCacheDtype'] })}>
                            <option value="">Default</option>
                            <option value="f16">f16</option>
                            <option value="q8_0">q8_0</option>
                            <option value="q4_0">q4_0</option>
                        </select>
                    </label>
                    <label className="space-y-1.5">
                        <span className={label}>WebLLM window</span>
                        <Input aria-label="WebLLM context window" type="number" className={field} placeholder="model" value={value.webllmContextWindow ?? ''} onChange={e => set({ webllmContextWindow: numberOrUndefined(e.target.value) })} />
                    </label>
                    <label className="space-y-1.5">
                        <span className={label}>WebLLM sliding</span>
                        <Input aria-label="WebLLM sliding window" type="number" className={field} placeholder="off" value={value.webllmSlidingWindow ?? ''} onChange={e => set({ webllmSlidingWindow: numberOrUndefined(e.target.value) })} />
                    </label>
                    <label className="space-y-1.5 col-span-2">
                        <span className={label}>WebLLM attention sink</span>
                        <Input aria-label="WebLLM attention sink" type="number" className={field} placeholder="off" value={value.webllmAttentionSink ?? ''} onChange={e => set({ webllmAttentionSink: numberOrUndefined(e.target.value) })} />
                    </label>
                </div>
                <p className="text-[10px] text-muted-foreground">WebLLM keeps the KV cache precision its model was built with (q4f16 → f16, q4f32 → f32): pick the model variant for that.</p>

                <div className="pt-2 border-t border-border/40 text-[11px] font-mono space-y-0.5" data-testid="usage-readout">
                    <div className={label}>Usage</div>
                    {usage.totals?.requests ? (
                        <>
                            <div>{usage.totals.requests} requests · in {usage.totals.inputTokens.toLocaleString()} · out {usage.totals.outputTokens.toLocaleString()}{usage.totals.estimated ? ' (est.)' : ''}</div>
                            {usage.totals.cachedInputTokens ? <div>cached {usage.totals.cachedInputTokens.toLocaleString()} · written {usage.totals.cacheWriteTokens.toLocaleString()}</div> : null}
                            {usage.lastTurn?.context ? <div>context {usage.lastTurn.context.usedTokens.toLocaleString()}{usage.lastTurn.context.contextWindow ? ` / ${usage.lastTurn.context.contextWindow.toLocaleString()}` : ''}</div> : null}
                            {usage.lastTurn?.stopReason ? <div>last stop: {usage.lastTurn.stopReason}{usage.lastTurn.model ? ` · ${usage.lastTurn.model}` : ''}</div> : null}
                        </>
                    ) : <div className="text-muted-foreground">No requests yet.</div>}
                </div>
            </div>
        </details>
    );
}

function useEngineUsage(engine: EngineLike | null | undefined) {
    const [state, setState] = useState(() => ({ totals: engine?.getState?.().usage, lastTurn: engine?.getState?.().lastTurn }));
    useEffect(() => {
        setState({ totals: engine?.getState?.().usage, lastTurn: engine?.getState?.().lastTurn });
        return engine?.subscribe?.(next => setState({ totals: next.usage, lastTurn: next.lastTurn }));
    }, [engine]);
    return state;
}
