---
"@ultimate-ai-connector/core": minor
"@ultimate-ai-connector/browser": minor
"@ultimate-ai-connector/node": minor
"@ultimate-ai-connector/react": minor
"@ultimate-ai-connector/sdk": minor
---

Cloud options, usage and context. Every request can set `effort`, `speed`, `jsonSchema`, `userId` and `extraBody`, mapped to the OpenAI (Chat Completions and Responses), Anthropic and Gemini formats, and api.openai.com now gets `max_completion_tokens` instead of the deprecated `max_tokens`. Replies report `stopReason`, `usage` (with cached tokens) and `model`; `onFinish` reports them for every engine (estimated on the device), and `getUsage()` / the state add them up. `ai.listModels()` and `listApiModels()` list a key's models; `ai.conversation()` keeps the turns and tracks how full the context is; `getAgentConfigOptions()` / `setAgentConfigOption()` change a local agent's own model and settings, and agents' `usage_update` is reported. WebLLM's KV cache size is set with `webllmKvCache`. `initialize({ forceEngine })` now sets the source `getSource()` reports. The ACP agent offers the provider's models, reasoning effort and speed (`--effort`, `--speed`) and sends `usage_update`. React: `ChatControls` under `ChatWindow`'s input (model, effort, speed, agent settings, context), `useModels`, `useAgentSettings`, `useUsage`, and model suggestions in `ApiKeyForm`.
