# ADR-0014: Rename to ultimate-ai-connector and add a standalone bridge SDK

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** 9f6eb7b

## Context

The project started as `web-ai-connector`. Apps that only want to reach a local agent should not have to install inference engines.

## Decision

Rename every package, binary, environment variable, URL and doc to `ultimate-ai-connector`. Add `@ultimate-ai-connector/bridge-client`, whose only dependency is the ACP SDK: `findLocalBridge` (never throws, says why the bridge is unusable) and `connectBridge` (prompt, stream, close). Core re-exports it.

## Consequences

- Environment variables use the `ULTIMATE_AI_CONNECTOR_` prefix; the pairing link uses `#ultimate-ai-connector-pair=`.
- Any web or Node app can use the bridge with a small dependency.

## Evidence

- Commit `9f6eb7b`, `packages/bridge-client/src/transport.ts`, `session.ts`, `docs/agents.md#bridge-sdk-ultimate-ai-connector-bridge-client`.
