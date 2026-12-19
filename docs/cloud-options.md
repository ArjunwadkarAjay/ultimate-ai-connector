# Cloud options, usage and context

When text comes from a cloud model (your user's API key, their signed-in account, or a local agent), every request can also set what the providers' own APIs offer: reasoning effort, fast mode, structured output, an end-user id, and any other field. Every request, cloud or on-device, reports what it used, and a conversation keeps track of how full the model's context is.

These options are the ones the OpenAI and Anthropic formats share. The library maps each one to the field the provider expects, so the same code works with either. On-device engines ignore them.

## Per-request options

```ts
const { content, usage, stopReason } = await ai.generate('Plan a 3-day trip to Kyoto.', {
  effort: 'high',            // how much the model reasons first
  speed: 'fast',             // the provider's fast mode, where the model has one
  maxTokens: 2000,
  jsonSchema: { name: 'trip', schema: { type: 'object', properties: { days: { type: 'array' } }, required: ['days'] } },
  userId: hashedUserId,      // for the provider's abuse checks; never an e-mail
  extraBody: { service_tier: 'flex' }, // any other field, sent as-is
  onFinish: info => console.log(info.usage, info.stopReason),
});
```

| Option | OpenAI Chat Completions | OpenAI Responses | Anthropic Messages | Gemini |
|---|---|---|---|---|
| `effort` | `reasoning_effort` | `reasoning.effort` | `output_config.effort` (`none` and `minimal` become `low`) | not sent |
| `speed: 'fast'` | `service_tier: 'fast'` | `service_tier: 'fast'` | `speed: 'fast'` | not sent |
| `jsonSchema` | `response_format` (`json_schema`, strict) | `text.format` | `output_config.format` | `responseJsonSchema` |
| `userId` | `safety_identifier` (api.openai.com), `user` (compatible servers) | `safety_identifier` | `metadata.user_id` | not sent |
| `maxTokens` | `max_completion_tokens` (api.openai.com), `max_tokens` (compatible servers) | not sent (some routes refuse it) | `max_tokens` (default 4096) | `maxOutputTokens` |
| `extraBody` | merged into the body | merged into the body | merged into the body | merged into the body |

The effort levels are `none`, `minimal`, `low`, `medium`, `high`, `xhigh` and `max` (`REASONING_EFFORTS`). Only reasoning models take them, and not every model takes every level: the provider answers with an error for a level its model does not have. Some Anthropic models need a beta header for fast mode; add it with `apiConfig.headers`.

`extraBody` is sent last, so it can add any field the provider documents (`thinking`, `service_tier: 'flex'`, `prompt_cache_key`…) or replace one of the library's.

A local agent (`forceEngine: 'acp'`) takes `effort` as well, when it offers a reasoning-level setting with that level (see [agent settings](#a-local-agent-s-own-settings)).

## Usage and why a reply ended

`generate()` returns `usage`, `stopReason` and `model`, and `onFinish` gets the same after a stream:

```ts
for await (const chunk of ai.generateStream('Explain KV caches.', { onFinish: info => show(info) })) print(chunk);
// info = { stopReason: 'end' | 'max_tokens' | 'stop_sequence' | 'tool_use' | 'content_filter' | 'refusal',
//          usage: { inputTokens, outputTokens, cachedInputTokens, cacheWriteTokens },
//          model, context: { usedTokens, contextWindow }, estimated? }
```

- `inputTokens` counts the whole prompt, cached tokens included. `cachedInputTokens` are the prompt tokens read from the provider's prompt cache; `cacheWriteTokens` (Anthropic) the ones written to it.
- `stopReason: 'max_tokens'` means the reply was cut off: raise `maxTokens`.
- Engines that report no counts (the on-device ones) get estimates of about four characters a token, marked `estimated: true`. WebLLM reports exact counts.

Every request adds up in `ai.getUsage()` (`requests`, `inputTokens`, `outputTokens`, `cachedInputTokens`, `cacheWriteTokens`), and `ai.getState()` carries `usage` and `lastTurn`, so a component subscribed with `ai.subscribe()` (or `useUsage()` in React) updates after each request. `ai.resetUsage()` starts again from zero.

## Models

`ai.listModels()` lists what the current source can use, for a model picker:

| Source | Where the list comes from |
|---|---|
| Your key | the provider's `GET /models` (Anthropic and Gemini add each model's context window and longest reply; so does OpenRouter) |
| An account | the account's models, when the provider lists them |
| A local agent | the agent's own model setting |
| This device | the model catalog for this platform |

Switch with `ai.use({ ...ai.getSource(), model: id })`. Before connecting, `listApiModels({ provider, apiKey })` asks a provider directly.

## Context: how full it is, and conversations that remember

`ai.getContextWindow()` is the text model's context window when it is known: the device model's window as the router capped it, the window a local agent reports, or a cloud model's window from `listModels()`.

`ai.conversation()` keeps the turns, sends them with each request, and tracks the context across them, with any source:

```ts
const chat = ai.conversation({ systemPrompt: 'Be brief.', generateOptions: { effort: 'low' } });

for await (const chunk of chat.stream('What is a KV cache?')) print(chunk);
await chat.send('And why does it grow with the conversation?');

chat.getContext();
// { usedTokens: 1840, contextWindow: 200000, fraction: 0.0092, estimated: false,
//   totals: { requests: 2, inputTokens: …, cachedInputTokens: … }, lastTurn, trimmedMessages: 0, messages: 4 }
chat.subscribe(status => renderMeter(status.fraction));
localStorage.chat = JSON.stringify(chat.toJSON());  // later: ai.conversation(JSON.parse(localStorage.chat))
```

When the next request would not fit the context window (keeping `maxTokens`, or 1024 tokens, free for the reply), the oldest turns are dropped first and counted in `trimmedMessages`. Pass `trim: false` to keep every turn, and `contextWindow` when the engine does not know the window.

A `Conversation` runs on any object with `generateStream()`, so `new Conversation(engine)` works with a single engine too.

## A local agent's own settings

Agents such as Claude Code, Codex or the `ultimate-ai-connector-acp` agent offer settings for their sessions (ACP `configOptions`): usually a model, a mode, and a reasoning level.

```ts
await ai.use({ kind: 'agent', name: 'claude', pairingCode });
const settings = await ai.getAgentConfigOptions();   // [{ id: 'model', category: 'model', options: […] }, …]
await ai.setAgentConfigOption('model', 'opus');       // applied now and to every new session
```

Agents that send ACP `usage_update` report how full their context is; it arrives in `onFinish` as `context` (and `cost`, when the agent says).

## WebLLM KV cache

WebLLM (WebGPU) keeps the KV cache precision its model was compiled with (q4f16 models use f16, q4f32 models f32), so choose the model variant for that. Its size is set when the model loads:

```ts
new BrowserEngine({
  webllmKvCache: {
    contextWindow: 8192,      // tokens the cache holds (context_window_size); more takes more GPU memory
    // or a sliding window that keeps the last N tokens, plus the first few:
    // contextWindow: -1, slidingWindow: 4096, attentionSink: 4,
  },
});
```

The wllama (WASM) and llama.cpp (Node) engines take `contextWindow` and `kvCacheDtype` (`'f16'`, `'q8_0'` or `'q4_0'`) instead. See [Configuration](./configuration.md#core-configuration-options).

## On-device context size and KV cache

The on-device model's load settings are part of the device source, so they can change at runtime:

```ts
await ai.use({ kind: 'device', contextWindow: 16384, kvCacheDtype: 'q8_0' });
// or with the constructor / initialize(): new BrowserEngine({ contextWindow: 16384, kvCacheDtype: 'q8_0' })
```

- `contextWindow` replaces the context size the router picks for the device tier, up to the model's own maximum. Above the tier's size it is allowed, with a warning in `getResolvedConfig().warnings`, because it takes more memory.
- `kvCacheDtype` sets the KV cache precision for wllama (browsers without WebGPU) and llama.cpp (Node): `q8_0` and `q4_0` save memory on long contexts, `f16` is the most exact.
- On WebGPU, `contextWindow` sets WebLLM's KV cache size too (`webllmKvCache`); its precision comes with the model build.

`<ChatWindow>`'s **Options** panel offers both for the device ([React](./react.md#chat-controls)).

## React and the playground

`<ChatWindow>` shows these controls under its input, as chat apps do: the model, the reasoning effort and fast mode for keys and accounts, an agent's own settings, and how full the context is. Use `<ChatControls>` on its own, or the hooks `useModels()`, `useAgentSettings()` and `useUsage()`. See [React](./react.md#chat-controls).

The [playground](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/playground/) has every option in its sidebar under **Cloud API, KV cache & usage**, and the same controls under the chat input.

## Node: the ACP agent

`ultimate-ai-connector-acp --byok openai --model gpt-5 --effort high --speed fast` starts with those settings, and clients that show session settings get a model picker (the key's own models), **Reasoning effort** and **Speed**. After each turn it sends `usage_update` with how full the session's context is, and it drops a session's oldest turns when the next would not fit. See [Agents](./agents.md#ultimate-ai-connector-as-an-acp-agent-editors-and-other-clients).
