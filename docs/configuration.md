# Configuration

ultimate-ai-connector is designed to be fully platform-agnostic. It eliminates the need for environment variables in your application logic, favoring strict, object-based configuration that can be passed at runtime.

`BrowserEngine` and `NodeEngine` select a device tier (browser and Node have separate rules) and load a model from the curated, licence-checked [model catalog](./models.md). In the browser, WebGPU devices use the model's WebLLM/MLC build and everything else uses its GGUF with WASM; Node uses the GGUF with llama.cpp. ultimate-ai-connector does not proxy or host model weights.

## Core Configuration Options

When creating a `BrowserEngine` or `NodeEngine`, you can pass several options to control the routing behavior:

```typescript
const engine = new BrowserEngine({
  /** Use one family's lineup, still one model per tier: 'smollm' | 'qwen' | 'llama' | 'phi' */
  family: 'llama',

  /** Prefer the Tier 0 discovery limits */
  prioritizeSpeed: true,

  /** Your model for specific tiers (0–4): catalog id, Hugging Face repo, URL or WebLLM id */
  tierModels: {
    1: 'https://cdn.example.com/tiny-llama-q4.gguf',
    3: 'bartowski/Llama-3.2-3B-Instruct-GGUF'
  },

  /** Speech, vision and image tasks: model, family or tierModels per task */
  tasks: {
    'speech-to-text': { family: 'moonshine' },
    'image-upscale': { model: 'swin2sr-realworld-x4' },
  },

  /** Progress for every download; info.task names the task (absent for the text model) */
  onProgress: info => console.log(info.task ?? 'text', Math.round(info.progress * 100), info.text),

  /** Use your own catalog (e.g. hosted in your Hugging Face org) and/or your mirrored copies */
  catalogUrl: 'https://huggingface.co/<your-org>/catalog/resolve/main/models.json',
  mirrorOrg: '<your-org>',

  /** Force an engine: 'webgpu' | 'wasm' | 'native' (built-in browser AI) | 'http-api' (your key) | 'account' (the user's AI account) | 'acp' (a local agent) */
  forceEngine: 'wasm',

  /** Keep downloads private to this site (default) or share them; ask the browser not to evict them */
  storage: { sharing: 'site-only', persist: 'auto' },

  /** Quiet routing logs */
  logger: false,

  /** wllama (WASM) / llama.cpp (Node): context size and KV cache precision */
  contextWindow: 8192,
  kvCacheDtype: 'q8_0',

  /** WebLLM (WebGPU): KV cache size; its precision comes with the model build (see Cloud options, usage and context) */
  webllmKvCache: { contextWindow: 8192 },

  /** Optional: credentials for HttpApiEngine cloud usage (modelName is required) */
  apiConfig: {
    provider: 'openai',
    apiKey: 'sk-...',
    modelName: 'gpt-4o-mini'
  }
});

// Plan without downloading anything: inspect what would be loaded on this device
await engine.initialize({ dryRun: true });
console.log(engine.getResolvedConfig());
console.log(await engine.prepare('speech-to-text', { dryRun: true }));

// Or just use it: the first call loads the model for that task
await engine.generate('Hello');
await engine.transcribe(audio);
```

---

## Per-tier models and families

The catalog gives each tier **one** model. You can change that per tier, or for a whole family:

```typescript
const engine = new BrowserEngine({
  family: 'qwen',            // the Qwen lineup on every tier…
  tierModels: {              // …except where you name a model
    0: 'smollm2-135m-instruct',
    4: 'https://cdn.example.com/my-finetune-q4.gguf',
  },
});
```

`tierModels` takes anything `model` takes: catalog ids, Hugging Face references, URLs (GGUF, loaded through WASM in the browser), local paths (Node) and WebLLM ids. `model` wins over both and applies to every tier. `modelUrls` and `preferredFamily` still work as aliases. See [Models & Catalog](./models.md#one-model-per-tier-and-families).

## Model Source

By default models come from the bundled catalog: fixed per release, pinned to Hugging Face commits, verified by sha256 in Node, and reviewed for licence. See [Models & Catalog](./models.md).

Live Hugging Face search is still available as an opt-in (`modelSource: 'hugging-face-search'`). It looks for public, non-gated GGUF files near the catalog's choice and falls back to the catalog if the Hub is unreachable. Results can change from day to day and come from third-party uploaders, so do not use it in production.

## Bring your own key (BYOK)

Users can run your app on **their own AI provider key**, through the same engine API as on-device models:

```typescript
const ai = new BrowserEngine({
  forceEngine: 'http-api',
  apiConfig: { provider: 'anthropic', apiKey: userKey, modelName: 'claude-sonnet-4-5' },
});
const { content } = await ai.generate('Hello!');
```

| `provider` | Talks to | `baseUrl` | Key |
|---|---|---|---|
| `anthropic` | Anthropic Messages API | optional | required |
| `openai` | OpenAI Chat Completions | optional | required |
| `gemini` | Google Gemini API | optional | required |
| `grok` | xAI (OpenAI-compatible) | optional | required |
| `openai-compatible` (alias `custom`) | Any OpenAI-compatible server: OpenRouter, Groq, Together, vLLM, Ollama, LM Studio, llama.cpp server, gateways | **required** | optional (local servers need none) |
| `anthropic-compatible` | Any server speaking the Anthropic Messages API | **required** | as the server needs |

There are no default model names: providers retire them often, so `modelName` is always yours to choose. `ai.listModels()` lists the models a key may use (`listApiModels(apiConfig)` before connecting). Add `headers` for gateways that need extra headers (for example OpenRouter's `HTTP-Referer`).

**Effort, speed, structured output and usage:** every request can set `effort`, `speed`, `jsonSchema`, `userId` and `extraBody`, which map to each provider's own fields, and every reply reports `usage` (cached tokens included) and `stopReason`. See [Cloud options, usage and context](./cloud-options.md).

**Errors:** failed requests throw `ApiRequestError`, with `status` (the HTTP status) and, for rate limits, `retryAfterSeconds` from the provider's `Retry-After` header. A rejected key (401), a key without access (403) and a rate limit (429) come with a plain hint for the user. Errors a provider sends after the stream has started (Anthropic `overloaded_error`, OpenRouter error chunks) are raised too. An Anthropic refusal (`stop_reason: "refusal"`) is an error, not an empty reply.

**Keys in browsers:**
- **Use only the user's own key in a page.** A key in your page's code is visible to every visitor; serve those calls from your server instead.
- ultimate-ai-connector never stores keys. Whether to remember one (for example in `sessionStorage`) is your app's choice; the playground keeps it in memory unless the user ticks "remember in this tab".
- Anthropic accepts browser calls only with the opt-in header `anthropic-dangerous-direct-browser-access`, which ultimate-ai-connector sends in browsers only.
- Some providers refuse browser (CORS) requests. ultimate-ai-connector then explains this instead of reporting a bare network error. In that case, have the user run the [local bridge](./agents.md#bring-your-own-key-without-putting-it-in-the-page) with their key in their environment, so the key never reaches the page.

## Sign in with your account

Users can sign in with **their own AI account** (OpenRouter, Puter, or their ChatGPT plan), and usage is billed to that account. There is no key to paste and no key of yours in the page:

```typescript
const ai = new BrowserEngine({ forceEngine: 'account', account: { provider: 'openrouter', appName: 'My app' } });
signInButton.onclick = () => ai.signIn();   // a popup; remembered on this device
await ai.generate('Hi');
await ai.signOut();
```

`initialize()` restores a remembered sign-in, or throws `SignInRequiredError` so you can show a sign-in button (browsers block popups that no click opened). See [Sign in with your account](./accounts.md) for each provider's setup steps.

## Fallbacks: one engine, several backends

`fallback` lists backends to try, in order, if the first cannot start:

```typescript
const ai = new BrowserEngine({
  forceEngine: 'acp', agent: { name: 'claude', pairingCode },  // the user's local agent first
  apiConfig: { provider: 'openai', apiKey: userKey, modelName: 'gpt-4.1-mini' },
  fallback: ['http-api', 'device'],                            // then their key, then on-device
});
await ai.generate('Hi');   // getResolvedConfig().warnings says which one is used, and why
```

`'device'` means the normal device-routed model. See [Local agents](./agents.md).

### When the GPU goes away

On the device, a WebGPU model that fails to load is loaded on the CPU (WASM) instead. If the browser loses the GPU while the model is answering (common on phones when the tab goes to the background, or when memory runs low), the engine loads the model again and asks once more; after a second loss in the same session it moves to the CPU for good. A reply that was already streaming when the GPU went away is not repeated: the stream ends with a `GpuResetError` ("send the message again"), and the model is ready again. `getResolvedConfig().warnings` records each reset.

## Switching source at runtime

`use(source)` moves text generation to another source on the **same engine**: no new object, no re-wiring. Task models (speech, images…) stay loaded.

```typescript
const ai = new UltimateAIConnector();
await ai.use({ kind: 'device' });                                  // on-device model (optionally { model, family })
await ai.use({ kind: 'browser' });                                 // Chrome / Edge built-in AI
await ai.use({ kind: 'key', provider: 'anthropic', apiKey, model: 'claude-sonnet-4-5' });
await ai.use({ kind: 'account', provider: 'openrouter' });         // state 'needs-sign-in' → ai.signIn() from a click
await ai.use({ kind: 'agent', name: 'codex', pairingCode });       // browsers: through the bridge
await ai.use(source, { load: false });                             // switch now, load on the first request
await ai.use(source, { fallback: ['device'] });                    // an explicit choice has no fallback unless you ask
```

`use()` resolves with the new state. Needing a sign-in and a declined download are states, not errors; other failures reject. `getSource()` returns the current source, `detectSources()` what this user can use (device model and its download size, browser AI, bridge agents, saved accounts), without downloading anything.

### State

```typescript
const off = ai.subscribe(state => render(state));
ai.getState(); // { status, source, progress, download, error, config, account, accountId, generating, tasks }
```

`status` is `idle`, `loading`, `needs-consent`, `needs-sign-in`, `ready` or `error`. `tasks['speech-to-text']` and the other tasks have their own `{ status, progress, error }`.

### Asking before downloads

| `downloadPolicy` | Behaviour |
|---|---|
| `'auto'` (default) | Download on first use |
| `'ask'` | Ask first: `onDownloadRequest(request)` if you pass it, otherwise status `needs-consent` until `approveDownload()` or `declineDownload()` |
| `'never'` | Use only models already on the device; otherwise `DownloadNotAllowedError` |

```typescript
const ai = new UltimateAIConnector({
    downloadPolicy: 'ask',
    onDownloadRequest: ({ modelName, downloadMB, license }) => confirm(`Download ${modelName} (${downloadMB} MB, ${license})?`),
});
ai.setDownloadPolicy('ask');                   // e.g. while a chat screen is open; undefined restores the option
await ai.approveDownload({ remember: true });  // "don't ask again on this site" (forgetDownloadConsent() undoes it)
```

Models already on the device (browser model stores, Node's model folder) and local files never ask. A declined download stops the load with `DownloadDeclinedError`. The fallback chain does **not** move on to another backend, so nothing is downloaded and no prompt goes elsewhere without the user's say. Task models (speech, vision, images) follow the same policy. The Node example server reads `DOWNLOAD_POLICY=auto|never`.

## InitializeOptions

Additional options can be passed to `initialize()`:

```typescript
await engine.initialize({
    flashAttention: true,        // Enable flash attention (if engine supports it)
    contextWindow: 2048,         // Override max context window
    kvCacheDtype: 'f16',         // KV cache precision: 'f16', 'q8_0', or 'q4_0'
    offloadLayers: 32,           // GPU layer offload count
    onProgress: (info) => {      // Progress callback during model loading
        console.log(`${info.text}: ${(info.progress * 100).toFixed(0)}%`);
    }
});
```
