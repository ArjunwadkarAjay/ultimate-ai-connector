# Bring your own key (BYOK): requirements (EARS)

Use cases: [Bring your own key (BYOK)](../user-flows/bring-your-own-key.md).

| ID | Pattern | Requirement | Use case | Implemented in |
|---|---|---|---|---|
| KEY-01 | Ubiquitous | The HTTP API engine shall send the user's key only to the configured provider endpoint. | UC-KEY-1 | `HttpApiEngine.ts` |
| KEY-02 | Ubiquitous | The library shall not store API keys. | UC-KEY-1 | `docs/configuration.md` |
| KEY-03 | Unwanted behaviour | If `apiConfig.modelName` is missing, then the engine shall fail initialization and ask for an explicit model name. | UC-KEY-1 ext 1a | `HttpApiEngine.ts`, `HttpApiEngine.test.ts` |
| KEY-04 | Unwanted behaviour | If the provider is `openai-compatible`, `custom` or `anthropic-compatible` and `baseUrl` is missing, then the engine shall fail initialization. | UC-KEY-1 ext 1a | `HttpApiEngine.ts` |
| KEY-05 | Unwanted behaviour | If the provider is a provider's own API and `apiKey` is missing, then the engine shall fail initialization. | UC-KEY-1 ext 1a | `HttpApiEngine.ts` |
| KEY-06 | Ubiquitous | The engine shall send the system prompt and history in each provider's own format (OpenAI messages, Anthropic `system`, Gemini `systemInstruction`). | UC-KEY-1 | `openAIMessages`, `anthropicMessages`, `geminiContents` |
| KEY-07 | State-driven | While running in a browser, the engine shall add Anthropic's direct-browser-access header to Anthropic requests. | UC-KEY-1 | `HttpApiEngine.ts` (`anthropicHeaders`) |
| KEY-08 | Unwanted behaviour | If a request cannot reach the provider, then the engine shall fail with the host name and, in a browser, explain CORS and the bridge's `byok` alternative. | UC-KEY-1 ext 3a | `HttpApiEngine.ts` (`send`) |
| KEY-09 | Unwanted behaviour | If the provider answers with an HTTP error, then the engine shall fail with the provider name, the status and the response body. | UC-KEY-1 ext 4a | `HttpApiEngine.ts` |
| KEY-10 | Event-driven | When the app calls `generateStream()`, the engine shall yield text deltas as the provider streams them. | UC-KEY-1 | `HttpApiEngine.ts`, `readSse` |
| KEY-11 | Optional feature | Where `ULTIMATE_AI_CONNECTOR_BYOK_MODEL` and a provider key are set when the bridge starts, the bridge shall offer a `byok` agent that calls the provider from the user's computer. | UC-KEY-2 | `packages/bridge/src/agents.ts` (`connectorAgents`) |
