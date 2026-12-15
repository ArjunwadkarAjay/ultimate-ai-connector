# @ultimate-ai-connector/react

## 0.1.0-beta.3

### Minor Changes

- 66abf8d: Cloud options, usage and context. Every request can set `effort`, `speed`, `jsonSchema`, `userId` and `extraBody`, mapped to the OpenAI (Chat Completions and Responses), Anthropic and Gemini formats, and api.openai.com now gets `max_completion_tokens` instead of the deprecated `max_tokens`. Replies report `stopReason`, `usage` (with cached tokens) and `model`; `onFinish` reports them for every engine (estimated on the device), and `getUsage()` / the state add them up. `ai.listModels()` and `listApiModels()` list a key's models; `ai.conversation()` keeps the turns and tracks how full the context is; `getAgentConfigOptions()` / `setAgentConfigOption()` change a local agent's own model and settings, and agents' `usage_update` is reported. WebLLM's KV cache size is set with `webllmKvCache`. `initialize({ forceEngine })` now sets the source `getSource()` reports. The ACP agent offers the provider's models, reasoning effort and speed (`--effort`, `--speed`) and sends `usage_update`. React: `ChatControls` under `ChatWindow`'s input (model, effort, speed, agent settings, context), `useModels`, `useAgentSettings`, `useUsage`, and model suggestions in `ApiKeyForm`.
- 9dd2ce0: React: `<AIChat>` (a whole chat in one component), `<SignInPanel>` (a sign-in page: saved accounts, "Continue with…", then the ways without an account), `useAISettings()` and `<AISettingsPanel>` (every engine option, shared by every chat on the engine), `<Loader>`, and `<PrivacyNotice>` with `allowsStorage()` (nothing optional is kept before the user chooses). Built-in texts in 8 languages with `<AIProvider locale>`; styles are teal by default, with accent themes and light/dark.

  Sign-in works in Safari: the sign-in window now opens inside the click (`ai.prepareSignIn()`, called by `signIn()`, `addAccount()` and the hooks), instead of after the saved-account lookups. `hasSavedSignIn(provider)` tells synchronously whether a sign-in is saved.

  `detectSources()` no longer reports "this device" as unavailable when two checks overlap (two components, React StrictMode).

- 4284959: Switch where AI runs at any time with `ai.use(source)` (device, browser AI, key, account, agent) and follow it with `ai.getState()` / `ai.subscribe()`. Ask before model downloads with `downloadPolicy: 'ask'` (or `'never'`), `onDownloadRequest`, `approveDownload()` and `declineDownload()`; models already on the device never ask. Keep several accounts per provider (`addAccount`, `listAccounts`, `switchAccount`, `removeAccount`); sign-ins saved by earlier versions move over automatically. `detectSources()` lists what the user can use without downloading anything. New package `@ultimate-ai-connector/react`: `AIProvider`, `useAIState`, `useChat`, `useTask`, `useAccounts`, `useSources`, `useLocalBridge`, and `SourcePicker`, `ApiKeyForm`, `AccountSwitcher`, `AgentConnect`, `ModelStatus`, `DownloadConsent` and `ChatWindow` (the chat always asks before downloading).

### Patch Changes

- Updated dependencies [fb5ff52]
- Updated dependencies [66abf8d]
- Updated dependencies [e395592]
- Updated dependencies [9dd2ce0]
- Updated dependencies [4284959]
- Updated dependencies [0691ad3]
  - @ultimate-ai-connector/core@0.1.0-beta.3
