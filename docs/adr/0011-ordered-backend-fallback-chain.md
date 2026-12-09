# ADR-0011: An ordered fallback chain across backends

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

An app may prefer the user's agent, then their key, then an on-device model, but any of these can be unavailable at start-up (bridge not running, key rejected, device too small).

## Decision

`fallback: ['acp', 'http-api', 'device']` lists backends to try after the requested one. Initialization tries each in order, records why each failed, and adds "Fell back to …" to `getResolvedConfig().warnings`. If none starts, it throws one error listing every failure.

## Consequences

- Apps get one engine with predictable degradation, and can show users which backend they got and why.
- Failures are reported, never hidden.

## Evidence

- `packages/core/src/utils/SmartModeEngine.ts` (`initializeWithFallback`), `docs/configuration.md#fallbacks-one-engine-several-backends`.
