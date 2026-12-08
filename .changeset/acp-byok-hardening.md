---
"@ultimate-ai-connector/core": patch
"@ultimate-ai-connector/node": patch
"@ultimate-ai-connector/bridge": patch
---

Sturdier agent and API-key connections:

- ACP: a refused permission request now selects the agent's own reject option, so the turn continues (`cancelled` only when the agent offers no reject option).
- ACP (Node): when an agent dies at start-up, the error includes its exit code and last stderr lines (for example "not logged in").
- Bridge: pings each page every 15 s (`heartbeatMs`) and drops pages that stop answering, which stops their agents after sleep or a network change.
- BYOK: `ApiRequestError` with `status` and `retryAfterSeconds`, plain hints for 401/403/429, errors sent mid-stream (Anthropic `overloaded_error`, OpenRouter) and Anthropic refusals are raised, Anthropic replies join every text block, and all streams accept `data:` lines without a space.
