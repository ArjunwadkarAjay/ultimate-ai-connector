# ADR-0008: Use the Agent Client Protocol for the user's local agents

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Users already run coding agents (OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi) with their own sign-in. Each has its own CLI; integrating them one by one would not scale.

## Decision

Talk to agents through the Agent Client Protocol (ACP) v1 with the official TypeScript SDK (`@agentclientprotocol/sdk`), loaded on first use. `AcpEngine` in core holds the shared logic (initialize, sessions, streaming, cancel, permissions); platforms only supply a transport: a subprocess's stdio in Node, a WebSocket to the bridge in browsers. Known agents are detected from PATH; `npx` adapters are pinned to reviewed versions and used only when the agent's own CLI is installed. The client advertises no file system and no terminal, and refuses permission requests unless the app decides otherwise. The project also serves itself as an ACP agent (`ultimate-ai-connector-acp`) for editors.

## Consequences

- Any of ~50 ACP agents works, not just the known ones.
- Agents keep their own sign-in and models; prompts may go to their cloud, which `warnings` states.
- ACP v2 (draft) remote transports are not supported yet.

## Evidence

- `packages/core/src/acp/AcpEngine.ts`, `registry.ts`, `packages/node/src/engines/AcpClientEngine.ts`, `packages/node/src/acp/ConnectorAcpAgent.ts`, `docs/agents.md`.
