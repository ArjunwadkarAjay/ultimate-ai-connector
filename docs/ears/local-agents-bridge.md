# Local agents and the bridge: requirements (EARS)

Use cases: [Local agents and the bridge](../user-flows/local-agents-bridge.md).

| ID | Pattern | Requirement | Use case | Implemented in |
|---|---|---|---|---|
| AGT-01 | Ubiquitous | The bridge shall listen on `127.0.0.1` only. | UC-AGT-1 | `server.ts` |
| AGT-02 | Unwanted behaviour | If a request's `Host` header is not a loopback name for the bridge's port, then the bridge shall refuse it with 403. | UC-AGT-1 | `security.ts` (`hostAllowed`), `bridge.test.ts` |
| AGT-03 | Ubiquitous | The bridge shall require at least one allowed origin at start-up. | UC-AGT-1 | `server.ts`, `bridge.test.ts` |
| AGT-04 | Unwanted behaviour | If a WebSocket upgrade or HTTP request comes from an origin that is not allowed, then the bridge shall refuse it without CORS headers. | UC-AGT-1 ext 3a | `server.ts`, `bridge.test.ts` |
| AGT-05 | Unwanted behaviour | If a connection or agent listing presents a missing or wrong pairing code, then the bridge shall refuse it with 401. | UC-AGT-1 ext 4a | `server.ts`, `security.ts` |
| AGT-06 | Unwanted behaviour | If 10 wrong pairing codes arrive, then the bridge shall refuse every request for one minute with 429. | UC-AGT-1 ext 4a | `FailureLimiter`, `cli.test.ts` |
| AGT-07 | Ubiquitous | The bridge shall compare pairing codes ignoring case and in constant time. | UC-AGT-1 | `samePairingCode` |
| AGT-08 | Event-driven | When a page lists agents with a valid code, the bridge shall return agent names and display names, never command lines. | UC-AGT-1 | `publicAgent`, `bridge.test.ts` |
| AGT-09 | Event-driven | When a paired page connects to an agent, the bridge shall start one agent process for that connection in a new empty temporary folder, unless `--workspace` is given. | UC-AGT-2 | `server.ts` (`connectAgent`) |
| AGT-10 | Event-driven | When the page sends `session/new`, `session/load` or `session/resume`, the bridge shall set the session folder to the connection's workspace and remove `additionalDirectories`. | UC-AGT-2 | `enforceSandbox` |
| AGT-11 | State-driven | While `--allow-mcp-servers` is not set, the bridge shall remove MCP servers sent by the page. | UC-AGT-2 | `enforceSandbox`, `bridge.test.ts` |
| AGT-12 | Event-driven | When the page disconnects, the bridge shall stop the agent and delete the temporary folder. | UC-AGT-2 | `server.ts`, `bridge.test.ts` |
| AGT-13 | Ubiquitous | The ACP client shall advertise no file system and no terminal capabilities to agents. | UC-AGT-2 | `AcpEngine.ts` |
| AGT-14 | Unwanted behaviour | If an agent requests permission and the app's `onPermissionRequest` gives no valid option, then the ACP client shall refuse the request by selecting the agent's `reject_once` option, else its `reject_always` option, and shall answer `cancelled` only when the agent offers no reject option. | UC-AGT-2 ext 5a | `AcpEngine.ts` (`permissionOutcome`), `AcpEngine.test.ts` |
| AGT-15 | Unwanted behaviour | If the agent reports a different ACP protocol version, then the ACP client shall fail initialization naming both versions. | UC-AGT-2 ext 3a | `AcpEngine.ts` |
| AGT-16 | Event-driven | When the app's abort signal fires during a turn, the ACP client shall send `session/cancel`. | UC-AGT-2 ext 5b | `AcpEngine.ts` |
| AGT-17 | Unwanted behaviour | If a turn ends with stop reason `refusal`, then the ACP client shall throw an error. | UC-AGT-2 ext 5c | `AcpEngine.ts` |
| AGT-18 | Event-driven | When `findLocalBridge` cannot reach the bridge, it shall return `available: false` with a reason, without throwing. | UC-AGT-1 ext 3a | `bridge-client/src/transport.ts` |
| AGT-19 | Optional feature | Where the page URL contains `#ultimate-ai-connector-pair=CODE`, the client shall use that code when the app gives none. | UC-AGT-1 | `pairingCodeFromLocation` |
| AGT-20 | Event-driven | When a Node app uses a known agent name, the engine shall start the agent's installed binary, or its pinned adapter only if the agent's own CLI is installed. | UC-AGT-3 | `registry.ts` (`resolveKnownAgent`) |
| AGT-21 | Unwanted behaviour | If a Node app names an unknown agent or one that is not installed, then the engine shall fail listing the known agents or the install command. | UC-AGT-3 ext 1a, 1b | `AcpClientEngine.ts` (`resolveAgentLaunch`) |
| AGT-22 | State-driven | While `agent.cwd` is not set, the Node ACP engine shall start each session in a new temporary folder. | UC-AGT-3 | `AcpClientEngine.ts` |
| AGT-23 | Complex | While a page is connected, when a heartbeat interval (`heartbeatMs`, default 15 s) passes without an answer to the previous ping, the bridge shall drop the connection and stop its agent. | UC-AGT-2 ext 7a | `server.ts` (heartbeat), `bridge.test.ts` |
| AGT-24 | Unwanted behaviour | If an agent started by the Node engine exits before initialization completes, then the engine shall fail with the agent's exit code and its last stderr lines. | UC-AGT-3 ext 2a | `AcpClientEngine.ts` (`diagnostics`), `client.test.ts` |
