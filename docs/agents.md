# Local agents (ACP) and bring your own key

Besides on-device models, a ultimate-ai-connector engine can answer with:

- **The AI agent the user already has on their computer**: OpenCode, Claude Code, Codex, Gemini CLI, GitHub Copilot CLI, Pi, or any other agent that speaks the Agent Client Protocol.
- **The user's own API key** (Anthropic, OpenAI, or any OpenAI- or Anthropic-compatible server). See [Bring your own key](./configuration.md#bring-your-own-key-byok).

The API stays the same: `generate()`, `generateStream()` and `run('text-generation', …)`.

> **Before the first npm release:** `@ultimate-ai-connector/bridge` and `@ultimate-ai-connector/node` are not published yet. Until they are, clone [the repository](https://github.com/ArjunwadkarAjay/ultimate-ai-connector), run `pnpm install && pnpm build:libs`, and use `node packages/bridge/dist/bin.js …` and `node packages/node/dist/bin/ultimate-ai-connector-acp.js …` where this page says `npx`.

```ts
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';

const ai = new UltimateAIConnector({ forceEngine: 'acp', agent: { name: 'opencode', pairingCode } });
for await (const chunk of ai.generateStream('Summarise this page')) render(chunk);
```

## The Agent Client Protocol

The [Agent Client Protocol](https://agentclientprotocol.com) (ACP) is an open standard for connecting any client to any AI agent, in the same way LSP connects editors to language servers.

- **License and governance:** Apache-2.0, with no CLA. Zed and JetBrains maintain it together in the [`agentclientprotocol`](https://github.com/agentclientprotocol/agent-client-protocol) organisation ([governance](https://agentclientprotocol.com/community/governance)). It has been proposed to the Agentic AI Foundation.
- **Clients:** Zed started it, and open-source clients include Neovim CodeCompanion, [`vscode-acp`](https://github.com/formulahendry/vscode-acp), [`acp-ui`](https://github.com/formulahendry/acp-ui) and OpenHands.
- **Agents:** the ACP registry lists about 50 agents.
- **Protocol:** version 1 is JSON-RPC 2.0 over the agent's stdin/stdout. The client calls `initialize`, `session/new` and `session/prompt`, and receives `session/update` notifications as the answer streams. `session/cancel` stops a turn. Version 2 is a draft. ultimate-ai-connector uses the official TypeScript SDK (`@agentclientprotocol/sdk`), protocol version 1.

How ACP compares with other agent protocols:

| Protocol | Connects | Why it is not the one used here |
|---|---|---|
| **ACP** (Agent Client Protocol) | a client ↔ one agent | This is the one: it is what local coding agents speak |
| [AG-UI](https://docs.ag-ui.com) (MIT, CopilotKit) | an agent backend ↔ a web front end | Local CLI agents do not speak it; a possible future output format for UIs |
| [A2A](https://en.wikipedia.org/wiki/Agent2Agent) | agent ↔ agent | A different layer (agents delegating to agents) |
| MCP | agent ↔ tools and data | A different layer; agents can be given MCP servers per session |
| IBM's "Agent Communication Protocol" | agent ↔ agent | A different project with the same initials, now converging with A2A |

## Let your web app use the user's own agent

Browsers cannot start programs, so the user runs a small **bridge** once:

```bash
npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://your-app.example
```

```
ultimate-ai-connector bridge on ws://127.0.0.1:7457 for https://your-app.example
Agents: OpenCode (opencode), Claude Code (claude), On-device models (on-device)
Pairing code: K7QM-4TZP
Or open: https://your-app.example/#ultimate-ai-connector-pair=K7QM-4TZP
```

In the page:

```ts
import { UltimateAIConnector, findLocalBridge } from '@ultimate-ai-connector/sdk';

const bridge = await findLocalBridge({ pairingCode });        // never throws
if (bridge.paired) {
  // bridge.agents → [{ name: 'opencode', displayName: 'OpenCode' }, …]: let the user pick one
  const ai = new UltimateAIConnector({ forceEngine: 'acp', agent: { name: 'opencode', pairingCode } });
  const { content } = await ai.generate('Explain this error: …');
}
```

The pairing code can also come from the `#ultimate-ai-connector-pair=` link the bridge prints; ultimate-ai-connector reads it automatically. The playground's engine picker has a ready-made **Your local agent (bridge)** option.

### Agents the bridge finds

| Agent | How it is started | Install |
|---|---|---|
| OpenCode | `opencode acp` | `npm install -g opencode-ai` |
| Claude Code | `claude-agent-acp`, or `npx @agentclientprotocol/claude-agent-acp@<pinned>` when `claude` is installed | Claude Code, signed in |
| Codex | `codex-acp`, or `npx @agentclientprotocol/codex-acp@<pinned>` when `codex` is installed | `npm install -g @openai/codex` |
| Gemini CLI | `gemini --acp` (or `--experimental-acp` on older versions) | `npm install -g @google/gemini-cli` |
| GitHub Copilot CLI | `copilot --acp` | `npm install -g @github/copilot` |
| Pi | `pi-acp`, or `npx pi-acp@<pinned>` when `pi` is installed | pi, plus the community `pi-acp` adapter |
| UltimateAIConnector | `ultimate-ai-connector-acp` from `@ultimate-ai-connector/node` | install `@ultimate-ai-connector/node` |
| Your key (`byok`) | `ultimate-ai-connector-acp --byok …` | set `ULTIMATE_AI_CONNECTOR_BYOK_MODEL` plus `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` / `OPENAI_BASE_URL` |
| Anything else | your command | add it to `~/.config/ultimate-ai-connector/agents.json`: `[{ "name": "goose", "command": "goose", "args": ["acp"] }]` |

Each agent uses its own sign-in and its own model. Prompts sent to it may go to that agent's cloud service. `getResolvedConfig().warnings` says so, and you should tell your users.

Adapters started through `npx` are pinned to reviewed versions. They are only used when the agent's own CLI is installed, which is where the user's sign-in lives.

### Bridge SDK: `@ultimate-ai-connector/bridge-client`

Any web or Node app can use the bridge without the rest of ultimate-ai-connector. The SDK has no inference engines; its only dependency is the ACP SDK.

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge-client
```

```ts
import { findLocalBridge, connectBridge } from '@ultimate-ai-connector/bridge-client';

const bridge = await findLocalBridge({ pairingCode });          // never throws; says why it is not usable
if (bridge.paired) {
  const agent = await connectBridge({ name: bridge.agents[0].name, pairingCode });
  for await (const chunk of agent.promptStream('Explain this error: …')) render(chunk);
  const answer = await agent.prompt('Summarise it in one line');  // or the whole answer at once
  await agent.close();                                            // the bridge stops the agent
}
```

`connectBridge` also takes `onPermissionRequest` (default: refuse), `onUpdate` (tool calls, plans, thoughts), `bridgeUrl`, and `WebSocket` / `socketOptions` for Node. Everything in [Security model](#security-model) applies unchanged: the user starts the bridge, names your site with `--allow-origin`, and gives you the pairing code.

### Security model

The bridge gives one website a narrow path into the user's computer:

- **Loopback only.** It listens on `127.0.0.1`. The `Host` header must be `127.0.0.1` or `localhost`, which blocks DNS-rebinding attacks.
- **Only the sites the user names.** `--allow-origin` is required. Other sites get no CORS headers, so they cannot even detect that the bridge is running. The WebSocket upgrade checks `Origin` itself, because WebSockets are not covered by CORS.
- **Pairing code.** It is printed in the terminal and sent with every connection. After 10 wrong codes, the bridge refuses everything for a minute.
- **A sandbox folder.** Each connection's agent runs in a new, empty temporary folder, deleted afterwards. `session/new`, `session/load` and `session/resume` are rewritten to that folder, whatever the page asks for. `--workspace <dir>` chooses a folder instead.
- **No commands from the page.** MCP servers sent by the page are removed: a stdio MCP server is a program the agent would run. `--allow-mcp-servers` turns this off.
- **Nothing to read or edit.** ultimate-ai-connector tells agents it offers no file system and no terminal. If an agent asks permission to act anyway, the answer is no unless your app passes `agent.onPermissionRequest`. "No" selects the agent's own reject option, so the agent carries on with the turn instead of treating it as cancelled.
- **One process per connection.** The agent stops when the page disconnects. The page only ever sees agent names, never command lines.

### Browsers

Chrome and Edge ask the user once to let a public site reach "apps on this device" (Local Network Access). The user must allow it. Pages served from `localhost` are not asked.

If the bridge is not running, was started for another site, or the browser blocked access, `findLocalBridge` returns a reason that names all three. ultimate-ai-connector cannot tell them apart, because the bridge deliberately stays invisible to other sites.

Firefox and Safari handle pages on `https` reaching `ws://127.0.0.1` differently. Test them before relying on them.

### Bring your own key without putting it in the page

When the user's provider refuses browser requests, or they don't want to paste a key into a web page:

```bash
ULTIMATE_AI_CONNECTOR_BYOK_MODEL=claude-sonnet-4-5 ANTHROPIC_API_KEY=… npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://your-app.example
```

The page then uses `agent: { name: 'byok' }`. The key stays in the user's terminal environment, and calls go from their computer to the provider.

## Node.js: use any ACP agent directly

No bridge is needed in Node. The engine starts the agent itself:

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({ forceEngine: 'acp', agent: { name: 'gemini' } });            // a known agent
const custom = new NodeEngine({ forceEngine: 'acp', agent: { command: 'my-agent', args: ['--acp'] } });
const local = new NodeEngine({ forceEngine: 'acp', agent: { name: 'on-device', args: ['--family', 'qwen'] } });
```

Options:
- `cwd`: the agent's folder (default: a new temporary folder);
- `env`: extra environment variables for the agent;
- `mcpServers`: MCP servers for the agent;
- `keepSession: true`: let the agent keep the conversation itself;
- `onUpdate`: receive tool calls, plans and thoughts as they happen;
- `onPermissionRequest`: decide what the agent may do.

## ultimate-ai-connector as an ACP agent (editors and other clients)

`@ultimate-ai-connector/node` includes `ultimate-ai-connector-acp`, which serves ultimate-ai-connector's on-device models to any ACP client:

```bash
ultimate-ai-connector-acp                                   # the model sized for this computer
ultimate-ai-connector-acp --family qwen                     # one family's lineup
ultimate-ai-connector-acp --model smollm2-360m-instruct     # a specific model
ultimate-ai-connector-acp --byok anthropic --model claude-sonnet-4-5   # the user's key (ANTHROPIC_API_KEY)
ultimate-ai-connector-acp --byok openai --model gpt-5 --effort high --speed fast   # starting effort and speed
```

**Session settings.** Clients that show ACP session settings get, on the device, a model picker (the catalog, or "Automatic"), the task models, **Response length** and **Creativity**. With a key or an account they get the provider's own models, **Reasoning effort** (`auto`, `none` … `max`) and **Speed** (`standard` or `fast`) instead of the device models. Picking a cloud model switches in place, without a new engine.

**Context.** Each session remembers its turns and drops the oldest when the next would not fit the model's context window. After each turn the agent sends ACP `usage_update` with how full the context is, for clients that show a context meter.

**Zed** (`settings.json`):

```json
{ "agent_servers": { "ultimate-ai-connector": { "command": "npx", "args": ["-y", "--package", "@ultimate-ai-connector/node", "ultimate-ai-connector-acp", "--family", "qwen"] } } }
```

JetBrains IDEs, Neovim (CodeCompanion), VS Code (`vscode-acp`) and `acp-ui` take the same command and arguments.

What ultimate-ai-connector accepts in prompts:
- **Text** is answered by the text model.
- **Images** are captioned on the device.
- **Audio** is transcribed on the device.
- **Attached files** (`resource` blocks) and referenced files (`resource_link`) are passed to the model as context.

While a model downloads, progress shows as the agent's "thoughts". Cancelling works. ultimate-ai-connector never edits files or runs commands.

## Limits

- **ACP version:** ACP v1 only. The remote transports of the v2 draft are not used.
- **Sessions:** `session/load` is not offered; sessions live as long as the connection.
- **Text only from agents:** `generate()` returns the agent's text. Tool calls and plans are available through `agent.onUpdate`, but ultimate-ai-connector does not show them.
- **Agent settings:** `ai.getAgentConfigOptions()` and `ai.setAgentConfigOption(id, value)` read and change an agent's own settings (its model, mode and reasoning level, ACP `configOptions`); a choice applies to every new session. `effort` maps to the agent's reasoning-level setting when it has that level. Agents that send `usage_update` report their context fill through `onFinish`.
- **Not tested here:** real third-party agents with paid accounts, Safari and Firefox, and editors. The bridge, the protocol and ultimate-ai-connector's own agent are tested end to end. Claude Code, OpenCode and the others are tested only through the same protocol code.
