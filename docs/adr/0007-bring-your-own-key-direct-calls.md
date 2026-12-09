# ADR-0007: Bring your own key: call providers directly, never store keys

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Some users want cloud quality with their own provider account. Routing their key through a server you run would make you responsible for it.

## Decision

`HttpApiEngine` (forceEngine `'http-api'`) calls the provider straight from the user's browser or process: Anthropic, OpenAI, Gemini, Grok, and any OpenAI- or Anthropic-compatible server. `modelName` is always required (no default model names, because providers retire them); `baseUrl` is required for compatible servers, which may need no key. The library never stores keys. In browsers it sends Anthropic's opt-in CORS header and explains CORS failures; when a provider refuses browsers, the user can run the bridge's `byok` agent so the key stays in their terminal environment.

## Consequences

- Same `generate`/`generateStream` API as on-device models.
- Apps must never ship their own key in a page; the docs say so.
- Provider-specific request formats (system prompt placement, SSE shapes) live in one engine.

## Evidence

- `packages/core/src/engines/HttpApiEngine.ts`, `docs/configuration.md#bring-your-own-key-byok`, `packages/bridge/src/agents.ts` (`connectorAgents`).
