# API Reference

The primary goal of ultimate-ai-connector is to keep your code clean and platform-agnostic. `BrowserEngine`, `NodeEngine` and `UltimateAIConnector` (the entry package's name for whichever fits the runtime) are **one engine for every task**: text generation plus speech, vision, embeddings, upscaling and image generation. Each task loads its own model on first use.

## Entry Points

| Package | Import | Description |
|---------|--------|-------------|
| `@ultimate-ai-connector/sdk` | `UltimateAIConnector` | `BrowserEngine` in browsers and workers, `NodeEngine` in Node, Bun and Deno |
| `@ultimate-ai-connector/browser` | `BrowserEngine` | Every task in the browser (WebGPU / WASM / built-in AI for text, transformers.js for the rest) |
| `@ultimate-ai-connector/node` | `NodeEngine` | Every task in Node.js (llama.cpp for text, ONNX Runtime for the rest) |
| `@ultimate-ai-connector/core` | `HttpApiEngine`, `AcpEngine`, `findLocalBridge`, `SmartRouter`, `TaskRouter`, `DEFAULT_MODEL_CATALOG`, `KNOWN_AGENTS`, `toSamples`, … | Platform-agnostic utilities |
| `@ultimate-ai-connector/bridge` | `npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge` | Lets a web page use an agent installed on the user's computer ([agents](./agents.md)) |

---

## Methods

### `initialize(options?: InitializeOptions): Promise<void>`

Profiles the device, selects the best tier, and loads the text model into memory. It is optional: `generate()` and `generateStream()` call it on first use. Call it yourself to load at startup, or with `{ dryRun: true }` to plan without downloading.

```typescript
await ai.initialize({
    /** 0 to 1 progress updates during model loading */
    onProgress: (info) => console.log(info.text, info.progress),
    
    /** Max sequence length to allocate */
    contextWindow: 2048,

    /** Enable flash attention (when supported) */
    flashAttention: true,

    /** KV cache data type: 'f16', 'q8_0', or 'q4_0' */
    kvCacheDtype: 'f16',
});
```

### `generate(prompt: string, options?: GenerateOptions): Promise<GenerateResponse>`

Sends a prompt to the resolved engine and returns the text response.

```typescript
const res = await ai.generate('Who are you?', {
    maxTokens: 200,
    temperature: 0.7,
    topP: 0.9,
});
console.log(res.content); // "I am an AI assistant..."
console.log(res.latency); // Time in ms
console.log(res.engine);  // 'wasm', 'webgpu', 'node-native', etc.
```

### `generateStream(prompt: string, options?: GenerateOptions): AsyncGenerator<string>`

Streams tokens as they are generated. Available on all engines that support streaming.

```typescript
for await (const token of ai.generateStream('Tell me a story.', { maxTokens: 500 })) {
    process.stdout.write(token);
}
```

### Accounts

- `signIn()` / `addAccount()`: sign in with the account provider; call from a click. `listAccounts()`, `switchAccount(id)`, `removeAccount(id)`, `signOut()`, `getAccount()`, `isSignedIn()`.
- `prepareSignIn(provider?): () => void`: open the sign-in window now, inside the click (Safari and Firefox block it later); `signIn()` calls it itself. Call the returned function if you do not sign in.
- `hasSavedSignIn(provider)` (browser package): whether a sign-in is saved on this device, without awaiting.

See [Sign in with your account](./accounts.md).

### Models, usage and context

- `listModels(): Promise<ApiModel[]>`: the current source's models (`{ id, name, contextWindow?, maxOutputTokens? }`): a key's from the provider, an account's, an agent's, or the device catalog.
- `listApiModels(apiConfig)`: a provider's models before connecting.
- `getUsage(): UsageTotals` / `resetUsage()`: every request added up (`requests`, `inputTokens`, `outputTokens`, `cachedInputTokens`, `cacheWriteTokens`, `estimated`). Also in `getState().usage`, with `getState().lastTurn`.
- `getContextWindow(): number | undefined`: the text model's context window, when known.
- `conversation(options?): Conversation`: turns kept across requests, with `stream()`, `send()`, `getContext()`, `subscribe()`, `clear()`, `setMessages()` and `toJSON()`. Drops the oldest turns when the next would not fit (`trim: false` keeps them).
- `getAgentConfigOptions()` / `setAgentConfigOption(id, value)`: a local agent's own settings (model, mode, reasoning level).

See [Cloud options, usage and context](./cloud-options.md).

### `getResolvedConfig(): ResolvedConfig | null`

Returns a full snapshot of the text model's state and decisions. Returns `null` before the text model is planned or loaded.

### Task methods

Each method loads its task's model on first use (sized for the device, or as set in `tasks[task]`, which can also bring your own model: see [Bring your own model](./tasks.md#bring-your-own-model)), then runs it.

| Method | Task | Returns |
|---|---|---|
| `transcribe(audio, { language, translate, timestamps })` | `speech-to-text` | `{ text, chunks?, durationSeconds }` |
| `speak(text, { speakerEmbeddings, speed })` | `text-to-speech` | `{ samples, sampleRate, durationSeconds, toWav(), toBlob() }` |
| `embed(texts, { kind, normalize })` | `embeddings` | `number[][]` |
| `rank(query, documents, topK?)` | `embeddings` | `{ document, index, score }[]` |
| `caption(image)` | `image-to-text` | `string` |
| `ask(images, question)` | `image-text-to-text` | `string` |
| `classify(image, { topK })` | `image-classification` | `{ label, score }[]` |
| `detect(image, { threshold })` | `object-detection` | `{ label, score, box }[]` |
| `upscale(image, { tileSize, overlap, maxInputPixels, onProgress })` | `image-upscale` | `{ width, height, scale, data, toBlob() }` |
| `generateImage(prompt, { size })` | `text-to-image` | `{ source, width, height, toBlob() }` |
| `describeVideo(video, { frames, prompt })` | `video-to-text` | `{ text, frames }` |

### Backends

`forceEngine` picks where text generation runs: the device (`'webgpu'`, `'wasm'`, `'native'`, Node `'node-native'`), **the user's API key** (`'http-api'` with `apiConfig`), or **the user's local agent** (`'acp'` with `agent`). `fallback: ['acp', 'http-api', 'device']` tries backends in order. See [Local agents & BYOK](./agents.md).

### `run(task, ...args)`

Any task by name, with the same arguments and result as its method: `ai.run('speech-to-text', audio)`, `ai.run('text-generation', prompt)`.

### `prepare(task, { dryRun?, onProgress? }): Promise<TaskResolvedConfig>`

Loads a task's model now, or with `dryRun` only decides which model, device and precision it would use. Returns the decision: `{ model: { id, name, repo, license }, device, dtype, downloadMB, tier, warnings, routing }`.

### `getTaskConfig(task)` / `getTaskSupport()`

`getTaskConfig(task)` returns what a task resolved to, or `null` before it was prepared or used. `getTaskSupport()` lists every task with the model it would use on this device, or why it can't run. Nothing is downloaded.

### `task(task)`

The underlying engine for one task, created but not loaded (advanced: load or free one task's model on its own).

### `dispose(): Promise<void>`

Releases all resources: the text model and every task model (weights, GPU buffers, ONNX sessions).

### `clearCache(): Promise<void>`

Clears any cached model data.

---

## The `ResolvedConfig` Object

The `getResolvedConfig()` method returns an object that tells you exactly why the router chose a specific path.

```typescript
interface ResolvedConfig {
    /** Numeric tier selected (0 to 4) */
    tier: number;
    /** Human-readable label like "Tier 3 (Capable)" */
    tierName: string;
    /** The actual engine in use ('wasm', 'webgpu', 'node-native', 'http-api', etc.) */
    engine: Engine;
    /** Whether cloud API was used */
    isCloudFallback: boolean;

    /** Model details */
    model: {
        id: string;
        name: string;
        family: string;
        parametersBillion: number;
        size: string;
        /** Native model context window (before router capping) */
        nativeContextWindow: number;
    };

    /** Context window as capped by the router's RAM profile */
    maxContextWindow: number;

    /** URL or model ID passed to the engine */
    resolvedModelUrl?: string;
    /** Where the selected URL or model ID came from */
    urlSource: 'tier-override' | 'user-override' | 'hugging-face' | 'cache' | 'webllm-catalog';

    /** Device profile detected at initialization time */
    device: {
        totalMemoryGB: number;
        activeMemoryMB: number;
        logicalCores: number;
        hasWebGPU: boolean;
        hasWasmSIMD: boolean;
        hasSharedArrayBuffer: boolean;
    };

    /** Real-time status of the module */
    state: {
        isInitialized: boolean;
        isGenerating: boolean;
    };

    /** Pre-inference performance estimation based on hardware profiling */
    performance: {
        /** Estimated tokens/sec (bandwidth-based, not runtime measured) */
        estimatedTokensPerSec: number;
        /** 'webgpu' for GPU acceleration, 'wasm-cpu' for CPU fallback */
        computePath: 'webgpu' | 'wasm-cpu';
        /** Effective memory required including overhead (GB) */
        effectiveMemoryRequiredGB: number;
        /** Whether the model passed the browser compatibility check */
        compatibilityPassed: boolean;
    };
}
```

---

## `GenerateOptions`

```typescript
interface GenerateOptions {
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    topK?: number;
    presencePenalty?: number;
    frequencyPenalty?: number;
    stop?: string | string[];
    seed?: number;
    responseFormat?: { type: 'text' | 'json_object' };
    logitBias?: Record<number, number>;
    repeatPenalty?: number;
    minP?: number;
    signal?: AbortSignal;
    // Cloud APIs (keys, accounts, agents); on-device engines ignore them.
    effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
    speed?: 'standard' | 'fast';
    jsonSchema?: { name?: string; schema: Record<string, unknown>; strict?: boolean };
    userId?: string;
    extraBody?: Record<string, unknown>;
    /** Every engine: tokens used (estimated on the device), stop reason, context fill. */
    onFinish?: (info: FinishInfo) => void;
}
```

`GenerateResponse` adds `stopReason`, `usage` (`inputTokens`, `outputTokens`, `cachedInputTokens`, `cacheWriteTokens`) and `model` for cloud replies.

## `InitializeOptions`

```typescript
interface InitializeOptions {
    model?: string;
    modelUrl?: string;
    forceEngine?: Engine;
    flashAttention?: boolean;
    offloadLayers?: number;
    contextWindow?: number;                       // wllama / llama.cpp
    kvCacheDtype?: 'f16' | 'q8_0' | 'q4_0';       // wllama / llama.cpp
    webllmKvCache?: { contextWindow?: number; slidingWindow?: number; attentionSink?: number }; // WebLLM
    apiConfig?: ApiConfig;
    webllmModelId?: string;
    onProgress?: (info: InitializeProgress) => void;
}
```

## `ApiConfig`

```typescript
interface ApiConfig {
    provider: 'openai' | 'anthropic' | 'gemini' | 'grok' | 'openai-compatible' | 'anthropic-compatible' | 'openai-responses' | 'custom';
    apiKey?: string;       // optional for compatible servers that need none
    modelName?: string;    // required to connect
    baseUrl?: string;      // required for the compatible providers
    headers?: Record<string, string>;
}
```
