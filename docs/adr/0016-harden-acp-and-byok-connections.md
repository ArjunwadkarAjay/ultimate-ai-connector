# ADR-0016: Harden ACP and bring-your-own-key connections

- **Status:** Accepted
- **Date:** 2026-12-09
- **Commit:** fb5ff52, d3a8bb5 (merged in 322f5b2, PR #7)

## Context

A review of the sibling project [ai-agent-session-analyzer](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer), which also runs local agents over ACP and calls providers with the user's key, showed gaps here:

- Refused permission requests were answered `cancelled`, which ACP reserves for turns the user stopped.
- An agent that died at start-up (for example, not logged in) gave only "Could not start".
- A page lost to laptop sleep or a network change left its agent process running on the bridge.
- Provider errors sent mid-stream were dropped silently, so replies were just cut short.
- Anthropic refusals came back as empty replies, and replies that began with a thinking block came back empty.

## Decision

- **Permissions:** a refusal selects the agent's own reject option (`reject_once`, else `reject_always`). `cancelled` is used only when the agent offers no reject option (`permissionOutcome`).
- **Start-up diagnostics:** transports may expose `diagnostics()`. The Node transport reports the exit code and last stderr lines, and start-up errors include them.
- **Bridge heartbeat:** the bridge pings each page every `heartbeatMs` (default 15 s; 0 turns it off) and terminates pages that missed the previous ping. Closing the socket stops the agent.
- **BYOK errors:** failed requests throw `ApiRequestError` with `status` and `retryAfterSeconds`, and add plain hints for 401, 403 and 429. Mid-stream errors and Anthropic refusals throw. Anthropic replies join every text block. All providers share one SSE parser (`readSse`).

## Consequences

- Agents carry on after a "no" instead of ending the turn.
- Users see why an agent would not start.
- Idle agent processes no longer leak on the user's computer.
- Apps can branch on `error.status` (e.g. back off on 429) and show users actionable messages.

## Evidence

- `packages/core/src/acp/AcpEngine.ts`, `packages/node/src/engines/AcpClientEngine.ts`, `packages/bridge/src/server.ts`, `packages/core/src/engines/HttpApiEngine.ts`, and their tests.
- `.changeset/acp-byok-hardening.md`.
