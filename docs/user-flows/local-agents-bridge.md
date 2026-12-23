# Local agents and the bridge

A web page or Node app answers with the AI agent the user already has on their computer, over the Agent Client Protocol.

Requirements for this domain: [EARS](../ears/local-agents-bridge.md).

## UC-AGT-1: Pair a web app with the local bridge

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | The user can run `npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge` on the same computer as the browser. |
| **Minimal guarantees** | No agent starts and no agent list is shown without a valid pairing code from an allowed origin. |
| **Success guarantees** | `findLocalBridge` returns `paired: true` and the list of agent names. |
| **Trigger** | The user starts the bridge with `--allow-origin <the app's origin>`. |

**Stakeholders and interests**

- **End user:** Only the site they chose can use their agents; nothing on their computer is exposed.
- **App developer:** A simple way to detect and pair with the bridge.

**Main success scenario**

1. The bridge listens on `127.0.0.1:7457` and prints the pairing code and a pairing link.
2. The user opens the pairing link (or types the code into the app).
3. The app calls `findLocalBridge({ pairingCode })`.
4. The bridge checks host, origin and code, then returns agent names (never command lines).
5. The app lets the user pick an agent.

**Extensions**

- **3a.** The bridge is not running, was started for another site, or the browser blocked local access: `findLocalBridge` returns `available: false` with a reason naming all three.
- **4a.** Wrong code: `paired: false`. After 10 wrong codes the bridge refuses everything for a minute (429).
- **4b.** Chrome or Edge asks for Local Network Access: the user must allow it.

## UC-AGT-2: Answer a prompt with the user's local agent from a web page

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | UC-AGT-1 succeeded; the app created an engine with `forceEngine: 'acp'` and `agent: { name, pairingCode }`. |
| **Minimal guarantees** | The agent runs in an empty temporary folder; page-supplied MCP servers are removed; permission requests are refused unless the app decides. |
| **Success guarantees** | The agent's answer streams back; the agent process stops when the page disconnects. |
| **Trigger** | The app calls `generate()` or `generateStream()`. |

**Stakeholders and interests**

- **End user:** The agent cannot touch their files or run commands sent by the page.
- **App developer:** Same `generate` API; tool calls available through `onUpdate`.

**Main success scenario**

1. The engine opens a WebSocket to the bridge with the pairing code.
2. The bridge starts the chosen agent in a new temporary folder.
3. The engine sends `initialize`; the agent reports its name and ACP version.
4. The engine opens a session; the bridge rewrites its folder to the sandbox and strips MCP servers.
5. The engine sends the prompt; the agent streams `session/update` chunks.
6. The engine yields the text chunks to the app.
7. The app disposes the engine; the bridge stops the agent and deletes the folder.

**Extensions**

- **3a.** The agent speaks another ACP version: initialization fails naming both versions.
- **3b.** The agent cannot start: the bridge closes the socket and initialization fails.
- **5a.** The agent asks for permission: unless `onPermissionRequest` picks a valid option, the engine selects the agent's own reject option, so the turn continues.
- **5b.** The app aborts: the engine sends `session/cancel`.
- **5c.** The agent ends with `refusal`: the engine throws.
- **7a.** The page stops answering pings (laptop asleep, network changed): the bridge drops it after one missed heartbeat and stops the agent.

## UC-AGT-3: Use a local agent directly from a Node app

| | |
|---|---|
| **Primary actor** | App developer |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | The agent (or its adapter) is installed on the machine. |
| **Minimal guarantees** | The agent runs in a new temporary folder unless `cwd` is given. |
| **Success guarantees** | Answers stream from the agent subprocess. |
| **Trigger** | The app creates a `NodeEngine` with `forceEngine: 'acp'` and `agent: { name }` or `{ command, args }`. |

**Stakeholders and interests**

- **App developer:** Use any ACP agent from a script or server without the bridge.

**Main success scenario**

1. The engine resolves how to start the agent: an explicit command, `on-device`/`byok`, or a known agent found on PATH (adapters pinned).
2. The engine spawns it and talks ACP over stdio.
3. Prompts and answers flow as in UC-AGT-2 steps 3–6.

**Extensions**

- **1a.** Unknown agent name: the error lists known agents.
- **1b.** Known agent not installed: the error gives its install command.
- **2a.** The agent exits at start-up: initialization fails with its exit code and last stderr lines (for example "not logged in").
