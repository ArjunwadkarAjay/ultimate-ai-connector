# ADR-0019: Cloud options, usage and context

- **Status:** Proposed
- **Date:** 2026-12-15
- **Commit:** see the pull request from `dev`

## Context

The bring-your-own-key engine sent only text, sampling settings and `max_tokens`. Checked against the current OpenAI and Anthropic API references:

- **Bug:** `max_tokens` is deprecated on api.openai.com and refused by its reasoning models; `max_completion_tokens` replaces it. Compatible servers still read `max_tokens`.
- **Missing:** reasoning effort (`reasoning_effort`, `reasoning.effort`, `output_config.effort`), fast mode, structured output, an end-user id, and a way to send any other field.
- **Nothing came back:** no token usage, no cached-token counts, no stop reason (a cut-off reply looked complete), no model list for a key.
- **No context tracking:** each app kept its own history and had no way to know how full the model's context was. ACP agents report it (`usage_update`) but it was dropped, and their own settings (model, mode, reasoning level) could not be read or changed.
- **WebLLM:** its KV cache size could not be set.

## Decision

- **One option per shared idea, mapped per provider.** `GenerateOptions` gains `effort`, `speed`, `jsonSchema`, `userId`, `extraBody` and `onFinish`. Each provider format has one body builder (`openAIChatBody`, `responsesBody`, `anthropicBody`, `geminiBody`), so every mapping is in one place and tested. Only options common to the OpenAI and Anthropic formats get a name; everything else goes through `extraBody`, which is merged last.
- **api.openai.com gets `max_completion_tokens` and `safety_identifier`;** compatible servers keep `max_tokens` and `user`. Anthropic's effort has no `none` or `minimal`; those become `low`.
- **Every request reports how it finished**, whatever the engine: `stopReason`, `usage` (with `cachedInputTokens` and `cacheWriteTokens`; Anthropic's cached tokens are added to `inputTokens` so it is always the whole prompt), `model` and `context`. Engines with no counts get estimates (about four characters a token), marked `estimated`. WebLLM reports exact counts through the worker. Totals are in `getUsage()` and the observable state (`usage`, `lastTurn`).
- **Workers never receive functions.** `WorkerMessenger` drops every function from the options it posts, because `onFinish` would otherwise make `postMessage` throw.
- **`conversation()`** keeps the turns, tracks context fill and totals, and drops the oldest turns when the next request would not fit the window (keeping room for the reply). The Node ACP agent uses it per session and sends `usage_update`.
- **Model lists** come from the providers (`listApiModels`, `ai.listModels()`), including each model's context window where the provider gives it. Context windows learned this way feed `getContextWindow()`.
- **Agents' own settings** are read and changed with `getAgentConfigOptions()` / `setAgentConfigOption()`, applied to every new session; `effort` maps to the agent's `thought_level` setting.
- **`initialize({ forceEngine, … })` now picks the source** that `getSource()` reports, as `use()` does. Before, an engine connected this way still reported "device".
- **WebLLM KV cache size** is a separate option, `webllmKvCache`, passed as WebLLM `ChatOptions`. Its precision is fixed when the model is compiled, so it is not offered.
- **UI:** `ChatControls` (model, effort, speed, agent settings, context meter) under `ChatWindow`'s input, and the hooks `useModels`, `useAgentSettings` and `useUsage`. The playground shows every option.

## Consequences

- Apps get reasoning effort, fast mode, structured output, usage and a context meter from every source with one API, and can still reach any provider field through `extraBody`.
- Requests to api.openai.com that set `maxTokens` now send `max_completion_tokens`. This is what OpenAI requires; servers behind `baseUrl` are unchanged.
- `onFinish` is always passed to engines; third-party engines that forward options across a structured-clone boundary must drop functions, as `WorkerMessenger` now does.
- Estimated counts are good enough for a context meter, not for billing.
