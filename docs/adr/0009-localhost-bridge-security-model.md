# ADR-0009: A localhost bridge with origin allowlist, pairing code and sandbox folder

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Browsers cannot start programs, so a web page can reach a local agent only through a helper the user runs. That helper opens a path from a website into the user's computer.

## Decision

`@ultimate-ai-connector/bridge` (`npx @ultimate-ai-connector/bridge --allow-origin <site>`) forwards ACP messages between a page and a local agent, with these guards:
- listens on `127.0.0.1` only and accepts only loopback `Host` headers (blocks DNS rebinding);
- requires `--allow-origin`; the WebSocket upgrade checks `Origin` itself because WebSockets bypass CORS;
- requires a pairing code (about 40 bits, printed in the terminal, also passed as a `#ultimate-ai-connector-pair=` link), compared in constant time, with a one-minute lockout after 10 wrong codes;
- runs each connection's agent in a new empty temporary folder, rewriting `session/new|load|resume` to it, and strips page-supplied MCP servers unless `--allow-mcp-servers`;
- one agent process per connection, stopped when the page disconnects; the page sees agent names, never command lines.

## Consequences

- A page can use an agent only after the user starts the bridge for that site and hands over the code.
- Other sites cannot even detect the bridge, so `findLocalBridge` cannot tell "not running" from "wrong site" from "blocked by the browser".
- Agents cannot touch the user's files unless the user passes `--workspace`.

## Evidence

- `packages/bridge/src/server.ts`, `packages/bridge/src/security.ts`, `docs/agents.md#security-model`.
