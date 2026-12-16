import type { ApiProvider, Engine, FinishInfo, InitializeProgress, ResolvedConfig } from '../engine.js';
import type { AccountInfo } from '../account/types.js';
import type { SavedAccount } from '../account/AccountManager.js';
import type { ModelTask } from '../catalog/TaskCatalog.js';
import type { UsageTotals } from './conversation.js';

/**
 * Where text generation runs, in the words of the user's choice. Pass one to `ai.use(source)` to
 * switch at runtime; `forceEngine` and friends keep working for code that sets them up front.
 */
export type AISource =
    /** A model on this device, picked for it (or `model` / `family`). Downloaded once, then offline. */
    | {
        kind: 'device'; model?: string; family?: string;
        /** Context size in tokens (wllama, llama.cpp). Above the device tier's default it uses more memory. */
        contextWindow?: number;
        /** KV cache precision (wllama, llama.cpp): smaller saves memory. */
        kvCacheDtype?: 'f16' | 'q8_0' | 'q4_0';
        /** WebLLM (WebGPU) KV cache size. */
        webllmKvCache?: import('../engine.js').WebLLMKvCacheOptions;
    }
    /** The AI built into the browser (Chrome / Edge on-device model). Nothing to download. */
    | { kind: 'browser' }
    /** The user's own API key ("bring your own key"). */
    | { kind: 'key'; provider: ApiProvider; apiKey?: string; model?: string; baseUrl?: string; headers?: Record<string, string> }
    /** The user's AI account (OpenRouter, Puter, ChatGPT…); `accountId` picks one of several saved accounts. */
    | { kind: 'account'; provider: string; accountId?: string; model?: string }
    /** The AI agent on the user's computer, over ACP (browsers: through the bridge). */
    | { kind: 'agent'; name?: string; command?: string; args?: string[]; pairingCode?: string; bridgeUrl?: string };

export type AISourceKind = AISource['kind'];

/**
 * - 'idle': nothing loaded yet (the first request or `initialize()` loads it)
 * - 'loading': resolving, downloading or loading a model, or connecting
 * - 'needs-consent': waiting for the user to allow a model download (`approveDownload()` / `declineDownload()`)
 * - 'needs-sign-in': the account source needs `signIn()` (from a click)
 * - 'ready': requests can run
 * - 'error': the last load failed (`state.error`)
 */
export type AIStatus = 'idle' | 'loading' | 'needs-consent' | 'needs-sign-in' | 'ready' | 'error';

/** A model download waiting for (or skipped by) the download policy. */
export interface DownloadRequest {
    /** 'text-generation' for the chat model, otherwise the task whose model it is. */
    task: ModelTask | 'text-generation';
    /** Catalog id, or the URL / repository the user chose. */
    modelId: string;
    modelName: string;
    /** Approximate download in MB (0 when unknown). */
    downloadMB: number;
    license?: string;
    engine?: Engine | string;
    /** Where the files come from, when known. */
    url?: string;
    repo?: string;
    /** Already on this device: no download, so no question is asked. */
    cached: boolean;
}

/**
 * When a model would be downloaded:
 * - 'auto' (default): download without asking
 * - 'ask': ask first (`onDownloadRequest`, or the 'needs-consent' state for UIs); models already on the device load without asking
 * - 'never': only use models already on the device; anything else fails with DownloadNotAllowedError
 */
export type DownloadPolicy = 'auto' | 'ask' | 'never';

export interface TaskState {
    status: AIStatus;
    progress?: InitializeProgress;
    error?: Error;
}

/** Everything a UI needs to show, in one snapshot. Subscribe with `ai.subscribe(listener)`. */
export interface AIState {
    status: AIStatus;
    /** The text source in use or being loaded. */
    source: AISource;
    /** Load progress while 'loading'. */
    progress?: InitializeProgress;
    /** The download waiting for consent while 'needs-consent'. */
    download?: DownloadRequest;
    /** What went wrong while 'error' (and the declined download while 'idle'). */
    error?: Error;
    /** What the engine resolved to, once loaded. */
    config: ResolvedConfig | null;
    /** Account source: who is signed in and which saved account is in use. */
    account?: AccountInfo;
    accountId?: string;
    /** A request is running. */
    generating: boolean;
    /** Speech, vision and image task models. */
    tasks: Partial<Record<ModelTask, TaskState>>;
    /** Tokens used by every request so far (`getUsage()`), estimates where an engine reports none. */
    usage?: UsageTotals;
    /** How the last request finished: stop reason, tokens, how full the context is. */
    lastTurn?: FinishInfo;
}

/** What `ai.detectSources()` found on this device and computer. Nothing is downloaded. */
export interface SourceAvailability {
    device: { available: boolean; download?: DownloadRequest; tierName?: string; engine?: Engine; reason?: string };
    browser: { available: boolean; reason?: string };
    agent: { available: boolean; paired: boolean; agents: Array<{ name: string; displayName: string }>; reason?: string };
    /** Saved accounts on this device, every provider. */
    accounts: SavedAccount[];
    /** Account providers the user can sign in with here. */
    accountProviders: Array<{ name: string; displayName: string; runsIn: 'anywhere' | 'browser' | 'local' }>;
    /** Providers that take the user's own key. */
    keyProviders: ApiProvider[];
}

/** The user (or `onDownloadRequest`) declined a model download. */
export class DownloadDeclinedError extends Error {
    readonly code = 'download-declined';
    constructor(readonly request: DownloadRequest) {
        super(`Download of ${request.modelName} (${request.downloadMB} MB) was declined.`);
        this.name = 'DownloadDeclinedError';
    }
}

/** downloadPolicy 'never' and the model is not on this device. */
export class DownloadNotAllowedError extends Error {
    readonly code = 'download-not-allowed';
    constructor(readonly request: DownloadRequest) {
        super(`${request.modelName} is not on this device and downloads are turned off (downloadPolicy 'never').`);
        this.name = 'DownloadNotAllowedError';
    }
}

export const KEY_PROVIDERS: ApiProvider[] = ['openai', 'anthropic', 'gemini', 'grok', 'openai-compatible', 'anthropic-compatible', 'openai-responses'];
