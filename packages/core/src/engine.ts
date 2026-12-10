export type Environment = 'browser' | 'node' | 'worker';
export type Engine = 'native' | 'wasm' | 'webgpu' | 'webllm-cpu' | 'rwkv-webgpu' | 'rwkv-cpu' | 'rwkv-node-cpu' | 'node-native' | 'http-api' | 'acp' | 'account' | 'smart-router' | 'node-rwkv';

import type { ModelSearchSpec } from './utils/ModelRegistry.js';
import type { AccountConfig } from './account/types.js';

/**
 * Cloud or self-hosted API (bring your own key):
 * - 'openai' | 'anthropic' | 'gemini' | 'grok': the providers' own APIs
 * - 'openai-compatible' (alias 'custom'): any server speaking OpenAI Chat Completions at `baseUrl`
 *   (OpenRouter, Together, Groq, vLLM, Ollama, LM Studio, llama.cpp server, Azure-style gateways, …)
 * - 'anthropic-compatible': any server speaking the Anthropic Messages API at `baseUrl`
 * - 'openai-responses': the OpenAI Responses API (`/responses`, streamed) at `baseUrl` or api.openai.com
 */
export type ApiProvider = 'openai' | 'anthropic' | 'gemini' | 'grok' | 'custom' | 'openai-compatible' | 'anthropic-compatible' | 'openai-responses';

export interface ApiConfig {
    provider: ApiProvider;
    /** The user's key. Optional for compatible servers that need none (e.g. a local Ollama). */
    apiKey?: string;
    modelName?: string;
    baseUrl?: string;
    /** Extra request headers, e.g. for gateways (`{ 'HTTP-Referer': … }` for OpenRouter). */
    headers?: Record<string, string>;
}

/**
 * An AI agent reached through the Agent Client Protocol (ACP): a coding agent the user runs
 * locally (OpenCode, Codex, Claude Code, Gemini CLI, Copilot CLI, Pi, …) or any ACP agent.
 * Node starts it directly; browsers reach it through the local bridge (`npx @ultimate-ai-connector/bridge`).
 */
export interface AgentConfig {
    /** A known agent ('opencode', 'codex', 'claude', 'gemini', 'copilot', 'pi', 'on-device', 'byok') or a name from the bridge. */
    name?: string;
    /** Node: the command that starts any ACP agent over stdio (instead of `name`). */
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    /** Working directory for the agent session (absolute). Node default: a new temporary folder. */
    cwd?: string;
    /** Browser: the bridge address. Default ws://127.0.0.1:7457 */
    bridgeUrl?: string;
    /** Browser: the pairing code the bridge printed (or read from a #ultimate-ai-connector-pair= link). */
    pairingCode?: string;
    /** MCP servers to give the agent for this session (ACP `mcpServers`). */
    mcpServers?: unknown[];
    /**
     * Answer the agent's permission requests (edit a file, run a command…). Return the chosen
     * `optionId`, or nothing to refuse. Default: refuse everything.
     */
    onPermissionRequest?: (request: { title?: string; kind?: string; options: Array<{ optionId: string; name: string; kind: string }>; raw: unknown }) => string | undefined | Promise<string | undefined>;
    /** Every raw ACP `session/update` (tool calls, plans, thoughts), for apps that want to show them. */
    onUpdate?: (update: { sessionUpdate: string; [key: string]: unknown }) => void;
    /** Keep one agent session across generate() calls (the agent keeps the history). Default false: one session per call. */
    keepSession?: boolean;
}

export interface InitializeProgress {
    progress: number; // 0.0 to 1.0
    timeElapsed?: number;
    text: string;
    /** Which task's model is loading (absent for the text model). */
    task?: string;
}

export interface InitializeOptions {
    model?: string;
    /** Explicit model URL or local path. Overrides the catalog (GGUF engines only). */
    modelUrl?: string;
    /** Expected sha256 of `modelUrl`; downloads that do not match are rejected (Node). */
    modelSha256?: string;
    /** Expected size in bytes of `modelUrl`; used to detect truncated downloads (Node). */
    modelSizeBytes?: number;
    /** Force an engine instead of letting the router pick one (e.g. 'wasm', 'webgpu', 'native', 'http-api', 'acp', 'account'). */
    forceEngine?: Engine;
    /** Resolve tier, model and engine without downloading or loading anything. */
    dryRun?: boolean;
    /** Where and how downloaded models are kept (site-only by default). See ModelStorageOptions. */
    storage?: import('./storage/StorageOptions.js').ModelStorageOptions;
    /** URLs of the wllama .wasm binaries. Defaults to a version-pinned CDN copy. */
    wasmPaths?: { singleThread: string; multiThread: string };
    flashAttention?: boolean;
    offloadLayers?: number;
    apiConfig?: ApiConfig;
    /** For forceEngine 'acp': which agent to use. */
    agent?: AgentConfig;
    /** For forceEngine 'account': the provider the user signs in with, e.g. { provider: 'openrouter' }. */
    account?: AccountConfig;
    webllmModelId?: string;
    webllmModel?: WebGPUModelRecord;
    webgpuModelSearch?: ModelSearchSpec;
    webgpuMemoryBudgetGB?: number;
    webgpuFeatures?: string[];
    webgpuBufferSizeBytes?: number;
    onProgress?: (info: InitializeProgress) => void;
    contextWindow?: number;
    kvCacheDtype?: 'f16' | 'q8_0' | 'q4_0';
}

export interface WebGPUModelRecord {
    model: string;
    model_id: string;
    model_lib: string;
    overrides?: Record<string, unknown>;
    vram_required_MB?: number;
    low_resource_required?: boolean;
    buffer_size_required_bytes?: number;
    required_features?: string[];
}

export interface ResolvedWebGPUModel {
    id: string;
    name: string;
    family: string;
    parametersBillion: number;
    quantizationBits: number;
    modelSizeGB: number;
    contextWindow: number;
    modelUrl: string;
    modelId: string;
}

export interface ChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface GenerateOptions {
    /** Prior conversation turns. When set, the prompt is sent as the next user turn after them. */
    messages?: ChatMessage[];
    /** System prompt placed before `messages`. */
    systemPrompt?: string;
    /** Send the text as-is without applying the model's chat template (wllama only). */
    rawPrompt?: boolean;
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    topK?: number;
    presencePenalty?: number;
    frequencyPenalty?: number;
    stop?: string | string[];
    seed?: number;
    responseFormat?: { type: 'text' | 'json_object' } | any;
    logitBias?: Record<number, number>;
    repeatPenalty?: number;
    minP?: number;
    modelPath?: string;
    signal?: AbortSignal;
    sessionId?: string;
    useCache?: boolean;
}

export interface GenerateResponse {
    content: string;
    latency: number;
    tokensPerSecond?: number;
    timeToFirstTokenMs?: number;
    engine: Engine;
}

/**
 * Full runtime configuration snapshot — what the engine actually resolved and is running on.
 * Available via engine.getResolvedConfig() after initialize() has been called.
 * Includes the detected device profile that caused the tier to be selected.
 */
export interface ResolvedConfig {
    /** Numeric tier selected by the SmartRouter */
    tier: number;
    /** Human-readable tier label e.g. "Tier 3 (Balanced)" */
    tierName: string;
    /** The engine type in use */
    engine: Engine;
    /** Whether the cloud HTTP API fallback is active */
    isCloudFallback: boolean;
    model: {
        id: string;
        name: string;
        family: string;
        parametersBillion: number;
        size: string;
        /** Native model context window (before router capping) */
        nativeContextWindow: number;
        /** Licence of the model weights (SPDX id or vendor licence name) */
        license?: string;
    };
    /** The context window limit actually enforced by the router (may be smaller than model's native limit) */
    maxContextWindow: number;
    /** The fully resolved model URL or model ID that was passed to the engine */
    resolvedModelUrl: string | undefined;
    /** Where the resolved URL came from */
    urlSource: 'catalog' | 'tier-override' | 'user-override' | 'hugging-face' | 'cache' | 'webllm-catalog' | 'none';
    /** Runtime platform the router planned for */
    platform: 'browser' | 'node';
    /** Version of the model catalog used for selection */
    catalogVersion: string;
    /** Non-fatal routing problems worth surfacing to users or logs */
    warnings: string[];
    /** How the model is stored: who can reuse it and whether it is protected from eviction */
    storage?: {
        sharing: 'site-only' | 'shared' | 'allowlist';
        /** Whether this site's storage is persistent (not evicted under storage pressure). */
        persisted?: boolean;
        /** false when the model could not be cached (storage full, or a private window) and was loaded into memory only. */
        cached?: boolean;
        /** Cross-Origin Storage outcome for this load. */
        crossOriginStorage: 'off' | 'hit' | 'stored' | 'unavailable' | 'no-hash' | 'unsupported-engine' | 'not-applicable';
    };
    /** Why this tier and model were chosen, and every candidate that was considered */
    routing: {
        reasons: string[];
        candidates: Array<{
            id: string;
            engine: Engine;
            accepted: boolean;
            rejectedBecause: string[];
            estimatedTokensPerSec: number;
            memoryRequiredGB: number;
            downloadGB: number;
        }>;
    };
    /** Raw device profile detected at initialization time — explains WHY this tier was chosen */
    device: {
        /** Total detected memory in GB */
        totalMemoryGB: number;
        /** Effective memory used for tier selection (e.g. 75% of total for browser) */
        activeMemoryMB: number;
        /** Number of logical CPU cores */
        logicalCores: number;
        /** Whether WebGPU is available */
        hasWebGPU: boolean;
        /** Whether WASM SIMD is available */
        hasWasmSIMD: boolean;
        /** Whether SharedArrayBuffer is available */
        hasSharedArrayBuffer: boolean;
        /** GPU name, when the browser exposes it */
        gpu?: string;
        /** e.g. "chrome 131 on windows" */
        browser?: string;
        mobile?: boolean;
    };
    /** Current real-time state of the engine */
    state: {
        /** Whether initialize() has successfully completed */
        isInitialized: boolean;
        /** Whether the engine is currently processing an inference request */
        isGenerating: boolean;
    };
    /** Pre-inference performance estimation based on hardware profiling */
    performance: {
        /** Est. speed based on hw bandwidth */
        estimatedTokensPerSec: number;
        /** The hardware path powering inference */
        computePath: 'webgpu' | 'wasm-cpu' | 'native-cpu';
        /** Effective max footprint */
        effectiveMemoryRequiredGB: number;
        /** Did it pass browser tab limit / budget? */
        compatibilityPassed: boolean;
    };
}

export interface GenerationMetrics {
    latencyMs: number;
    timeToFirstTokenMs: number;
    tokensPerSecond: number;
    totalTokens: number;
}

export abstract class AbstractInferenceEngine {
    protected initialized: boolean = false;
    protected cachingEnabled: boolean = true;
    protected lastMetrics: GenerationMetrics | null = null;

    abstract initialize(options?: InitializeOptions): Promise<void>;
    abstract generate(text: string, options: GenerateOptions): Promise<GenerateResponse>;
    abstract dispose(): Promise<void>;
    abstract clearCache(): Promise<void>;

    async checkCacheStatus(): Promise<{ cached: boolean; progress?: number; size?: number }> {
        return { cached: false };
    }

    // Optional stream
    generateStream?(text: string, options: GenerateOptions): AsyncGenerator<string, void, unknown>;

    /**
     * Returns the full resolved runtime configuration after initialize() is called.
     * Includes tier, model, engine, device profile, and URL source.
     * Returns null if the engine has not been initialized yet.
     */
    getResolvedConfig?(): ResolvedConfig | null;

    public setCachingEnabled(enabled: boolean): void {
        this.cachingEnabled = enabled;
    }

    public isCachingEnabled(): boolean {
        return this.cachingEnabled;
    }

    public isInitialized(): boolean {
        return this.initialized;
    }

    /**
     * Retrieve the performance metrics measured during the last generation run.
     * Guaranteed to be populated after generate() or generateStream() finishes.
     */
    public getLastMetrics(): GenerationMetrics | null {
        return this.lastMetrics;
    }
}
