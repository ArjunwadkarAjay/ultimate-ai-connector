# @ultimate-ai-connector/core

## 0.1.0-beta.3

### Minor Changes

- WebGPU recovery: losing the GPU while the text model answers (phones putting the tab in the background, low memory) now reloads the model and asks again, moving to the CPU after a second loss; a reply cut off half-way ends with `GpuResetError`. Task models (speech, vision, upscaling) run on the CPU on phones by default, as ONNX Runtime's WebGPU backend fails there (pass `device: 'webgpu'` to try it); when a task model fails on WebGPU and again on the CPU, the error keeps both reasons. The WebGPU engine no longer hangs when disposed after a GPU loss.
- On-device model options at runtime and a redesigned React chat. The device source takes `contextWindow`, `kvCacheDtype` and `webllmKvCache` (`ai.use({ kind: 'device', contextWindow: 16384, kvCacheDtype: 'q8_0' })`); a requested context size now replaces the tier's (up to the model's own, with a warning above the tier), and llama.cpp in Node honours `kvCacheDtype`. React: `<ChatWindow>` renders replies as safe Markdown (code blocks with Copy, links limited to http(s) and mailto), with an avatar, copy buttons, typing dots, a rounded growing input with a round send/stop button, "New chat", and an empty-chat welcome with `empty.suggestions`; its controls add **Auto (best for this device)** to the model picker and an **Options** panel (creativity, reply length, and the device's context size and KV cache). Form controls across the components get a modern look (custom dropdown arrows, focus rings, a segmented source picker). New texts in all 8 languages.
- 66abf8d: Cloud options, usage and context. Every request can set `effort`, `speed`, `jsonSchema`, `userId` and `extraBody`, mapped to the OpenAI (Chat Completions and Responses), Anthropic and Gemini formats, and api.openai.com now gets `max_completion_tokens` instead of the deprecated `max_tokens`. Replies report `stopReason`, `usage` (with cached tokens) and `model`; `onFinish` reports them for every engine (estimated on the device), and `getUsage()` / the state add them up. `ai.listModels()` and `listApiModels()` list a key's models; `ai.conversation()` keeps the turns and tracks how full the context is; `getAgentConfigOptions()` / `setAgentConfigOption()` change a local agent's own model and settings, and agents' `usage_update` is reported. WebLLM's KV cache size is set with `webllmKvCache`. `initialize({ forceEngine })` now sets the source `getSource()` reports. The ACP agent offers the provider's models, reasoning effort and speed (`--effort`, `--speed`) and sends `usage_update`. React: `ChatControls` under `ChatWindow`'s input (model, effort, speed, agent settings, context), `useModels`, `useAgentSettings`, `useUsage`, and model suggestions in `ApiKeyForm`.
- 4284959: Switch where AI runs at any time with `ai.use(source)` (device, browser AI, key, account, agent) and follow it with `ai.getState()` / `ai.subscribe()`. Ask before model downloads with `downloadPolicy: 'ask'` (or `'never'`), `onDownloadRequest`, `approveDownload()` and `declineDownload()`; models already on the device never ask. Keep several accounts per provider (`addAccount`, `listAccounts`, `switchAccount`, `removeAccount`); sign-ins saved by earlier versions move over automatically. `detectSources()` lists what the user can use without downloading anything. New package `@ultimate-ai-connector/react`: `AIProvider`, `useAIState`, `useChat`, `useTask`, `useAccounts`, `useSources`, `useLocalBridge`, and `SourcePicker`, `ApiKeyForm`, `AccountSwitcher`, `AgentConnect`, `ModelStatus`, `DownloadConsent` and `ChatWindow` (the chat always asks before downloading).
- 0691ad3: Sign in with your account: `forceEngine: 'account'` lets users sign in with OpenRouter, Puter or their ChatGPT plan and have usage billed to them.

  - One API for every provider: `signIn()`, `signOut()`, `isSignedIn()`, `getAccount()`, `listAccountModels()`; `initialize()` throws `SignInRequiredError` until the user signs in.
  - Browsers: popup sign-in (works on cross-origin isolated sites), remembered in site-only `localStorage`; `handleSignInCallback()` for custom callback pages.
  - Node: sign-in through the system browser and a one-shot 127.0.0.1 listener, remembered in a 0600 accounts file.
  - ChatGPT in browsers runs through the bridge's new `chatgpt` agent; `bridge login|logout <provider>` and `ultimate-ai-connector-acp --account <provider> --login|--logout`.
  - `HttpApiEngine` gains the `openai-responses` provider (OpenAI Responses API).
  - Add providers with `registerAccountProvider()`, extending `OAuthPkceProvider` or `SdkProvider`.

### Patch Changes

- fb5ff52: Sturdier agent and API-key connections:

  - ACP: a refused permission request now selects the agent's own reject option, so the turn continues (`cancelled` only when the agent offers no reject option).
  - ACP (Node): when an agent dies at start-up, the error includes its exit code and last stderr lines (for example "not logged in").
  - Bridge: pings each page every 15 s (`heartbeatMs`) and drops pages that stop answering, which stops their agents after sleep or a network change.
  - BYOK: `ApiRequestError` with `status` and `retryAfterSeconds`, plain hints for 401/403/429, errors sent mid-stream (Anthropic `overloaded_error`, OpenRouter) and Anthropic refusals are raised, Anthropic replies join every text block, and all streams accept `data:` lines without a space.

- e395592: First release under the name ultimate-ai-connector: one API for on-device models, your own API key, and the AI agent already on your computer (via ACP and `npx @ultimate-ai-connector/bridge`).
- 9dd2ce0: React: `<AIChat>` (a whole chat in one component), `<SignInPanel>` (a sign-in page: saved accounts, "Continue with…", then the ways without an account), `useAISettings()` and `<AISettingsPanel>` (every engine option, shared by every chat on the engine), `<Loader>`, and `<PrivacyNotice>` with `allowsStorage()` (nothing optional is kept before the user chooses). Built-in texts in 8 languages with `<AIProvider locale>`; styles are teal by default, with accent themes and light/dark.

  Sign-in works in Safari: the sign-in window now opens inside the click (`ai.prepareSignIn()`, called by `signIn()`, `addAccount()` and the hooks), instead of after the saved-account lookups. `hasSavedSignIn(provider)` tells synchronously whether a sign-in is saved.

  `detectSources()` no longer reports "this device" as unavailable when two checks overlap (two components, React StrictMode).

- Updated dependencies [e395592]
- Updated dependencies [4284959]
  - @ultimate-ai-connector/bridge-client@0.1.0-beta.3
