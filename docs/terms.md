# Terms

Two tables:

1. **Domain concepts and modules:** the vocabulary of this repository and the code that implements each term.
2. **Cross-repository terms:** words that appear both here and in related repositories, especially the sibling project [ai-agent-session-analyzer](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer) and the upstream projects this library builds on. The table says what each term means here and what it is used for in each repository.

## 1. Domain concepts and modules

| Name | Type | Description | More info (where it lives) |
|---|---|---|---|
| **Engine** | Concept | The object an app calls: `generate`, `generateStream`, and every task method. One engine hides which backend answers. | `packages/core/src/engine.ts` (`AbstractInferenceEngine`, `GenerateOptions`) |
| **Backend** (`forceEngine`) | Concept | Where text generation runs: `webgpu`, `wasm`, `native` (built-in browser model), `node-native` (llama.cpp), `http-api` (the user's key) or `acp` (the user's agent). | `docs/api-reference.md`, `SmartModeEngine.ts` |
| **Device profile** | Concept | What the detector learned about the device: memory, CPU cores, GPU, WebGPU limits, storage, network, battery, mobile, cross-origin isolation. | `AbstractCapabilitiesDetector.ts`, `BrowserCapabilitiesDetector.ts`, `NodeCapabilitiesDetector.ts` |
| **Tier** | Concept | A device class from 0 (low-end phone, 512 MB container) to 4 (high-end GPU, 16 GB+ server). Browser and Node use different rules. | `docs/tiers.md`, `SmartRouter.ts` |
| **Smart router** | Concept | Picks the tier, lists candidate models best-first, checks each for fit and loads the first that fits. | [ADR-0005](./adr/0005-device-tier-smart-router.md), `SmartRouter.ts`, `SmartModeEngine.ts` |
| **Hard / soft limit** | Concept | Hard limits (memory, storage) always apply. Soft limits (speed, download size, Save-Data, battery) are dropped with a warning when nothing else fits. | `docs/tiers.md#signals-the-browser-router-uses` |
| **Performance estimator** | Module | Estimates memory (weights + KV cache + overhead) and tokens/s for a model on a device. | `packages/core/src/utils/PerformanceEstimator.ts` |
| **GPU database** | Module | Known GPUs with memory bandwidth and VRAM, matched against the WebGPU adapter or WebGL renderer name. | `packages/core/src/utils/GpuDatabase.ts` |
| **Model catalog** | Concept / module | The curated list of text models: one default per tier, family lineups, each pinned to a commit SHA and sha256. | [ADR-0004](./adr/0004-pinned-curated-model-catalog.md), `packages/core/catalog/models.json`, `ModelCatalog.ts` |
| **Lineup / family** | Concept | A per-family set of models by tier (`family: 'llama'`); tiers a family leaves out use its nearest lower tier. | `packages/core/src/catalog/Lineup.ts`, `docs/models.md` |
| **Model reference** | Concept | Anything `model:` accepts: a catalog id, a Hugging Face repo (`hf:owner/repo@commit`), a URL, a local path or a WebLLM id. | `packages/core/src/catalog/ModelReference.ts` |
| **Pinning** | Concept | Locking a catalog entry to an immutable commit and a sha256 so downloads are reproducible and verifiable (`pnpm catalog:pin`). | `ModelCatalog.ts` (`requirePinned`, `isCatalogPinned`) |
| **dryRun** | Concept | Make every routing decision without downloading anything; returns the plan in `getResolvedConfig()`. | `docs/tiers.md#plan-without-downloading-dryrun` |
| **Resolved config** | Concept | `getResolvedConfig()`: the chosen tier, model, engine, licence, storage outcome, routing reasons and warnings. | `packages/core/src/engine.ts` |
| **Task** | Concept | A non-chat capability (`speech-to-text`, `text-to-speech`, `embeddings`, `image-to-text`, `image-text-to-text`, `image-classification`, `object-detection`, `image-upscale`, `text-to-image`, `video-to-text`). | [ADR-0006](./adr/0006-one-engine-lazy-task-models.md), `docs/tasks.md` |
| **Task catalog / task router** | Module | One default model per task and tier; the task router picks device (WebGPU or WASM), precision and model. | `TaskCatalog.ts`, `TaskRouter.ts`, `TaskEngine.ts` |
| **Task support** | Concept | `getTaskSupport()`: per task, whether this device can run it, which model and how big, or why not. | `docs/tasks.md#what-can-this-device-do` |
| **BYOK** (bring your own key) | Concept | Using the user's own provider key through `http-api`; keys are never stored. | [ADR-0007](./adr/0007-bring-your-own-key-direct-calls.md), `HttpApiEngine.ts` |
| **Provider** | Concept | `anthropic`, `openai`, `gemini`, `grok`, `openai-compatible` (alias `custom`), `anthropic-compatible`. | `docs/configuration.md#bring-your-own-key-byok` |
| **Account sign-in** | Concept | `forceEngine: 'account'`: the user signs in with their own AI account (OpenRouter, Puter, ChatGPT) and usage is billed to it. | [ADR-0017](./adr/0017-sign-in-with-the-users-account.md), `docs/accounts.md` |
| **Account provider** | Module | One entry in `KNOWN_ACCOUNTS`: how to sign in (`signIn`, `refresh`, `signOut`), where it may run (`runsIn`), the setup it needs and the engine that answers (`createEngine`). | `packages/core/src/account/` |
| **AccountEngine** | Module | The platform-neutral engine for every account provider: restores, refreshes, signs in and out, then delegates prompts. `AccountBrowserEngine` and `AccountNodeEngine` inject the sign-in host and store. | `AccountEngine.ts` |
| **Sign-in host** | Concept | How a platform shows the provider's sign-in page and receives the answer: a popup (browser) or a one-shot listener on 127.0.0.1 (Node). | `PopupSignInHost`, `LoopbackSignInHost` |
| **Account store** | Concept | Where a sign-in is remembered: `localStorage` for the site, or a 0600 file in Node (`~/.config/ultimate-ai-connector/accounts.json`). `remember: false` keeps it in memory. | `LocalStorageAccountStore`, `FileAccountStore` |
| **HttpApiEngine** | Module | Calls provider APIs directly (streaming via SSE) and maps prompts to each provider's format. | `packages/core/src/engines/HttpApiEngine.ts` |
| **ApiRequestError** | Module | The error a failed provider request throws, with `status` and `retryAfterSeconds`. | `HttpApiEngine.ts` |
| **ACP** (Agent Client Protocol) | Concept | Open JSON-RPC protocol between a client and an AI agent; this project uses v1. | [ADR-0008](./adr/0008-agent-client-protocol-for-local-agents.md), `docs/agents.md` |
| **AcpEngine** | Module | Shared ACP client: initialize, sessions, streaming, cancel, permission requests. | `packages/core/src/acp/AcpEngine.ts` |
| **Transport** | Concept | How `AcpEngine` reaches an agent: subprocess stdio (Node) or a WebSocket to the bridge (browser). | `AcpTransport` in `AcpEngine.ts`, `AcpClientEngine.ts`, `bridge-client/src/transport.ts` |
| **Known agent** | Concept | An agent the project can find and start: OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi, plus `on-device` and `byok`. | `packages/core/src/acp/registry.ts` |
| **Bridge** | Module | Local helper (`npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge`) that lets a web page use an agent on the user's computer. | [ADR-0009](./adr/0009-localhost-bridge-security-model.md), `packages/bridge/src/server.ts` |
| **Pairing code** | Concept | Short code printed by the bridge that a page must send with every connection; 10 wrong codes lock it for a minute. | `packages/bridge/src/security.ts` |
| **Pairing link** | Concept | `https://<app>/#ultimate-ai-connector-pair=CODE`; the client reads the code from the URL fragment. | `bridge-client/src/transport.ts` (`pairingCodeFromLocation`) |
| **Allowed origin** | Concept | A site the user named with `--allow-origin`; the only sites the bridge answers. | `security.ts` (`originAllowed`) |
| **Sandbox workspace** | Concept | A new, empty temporary folder per bridge connection; session requests are rewritten to it. | `server.ts` (`enforceSandbox`) |
| **Permission request** | Concept | An agent asking to act (edit, run). Refused unless the app's `onPermissionRequest` approves; a refusal selects the agent's own reject option. | `AcpEngine.ts` (`permissionOutcome`) |
| **Heartbeat** | Concept | The bridge pings each page every `heartbeatMs` (15 s) and drops pages that stop answering, stopping their agents. | `packages/bridge/src/server.ts` |
| **Bridge client SDK** | Module | `findLocalBridge` and `connectBridge`, usable without any inference engine. | [ADR-0014](./adr/0014-rename-and-bridge-client-sdk.md), `packages/bridge-client` |
| **Connector ACP agent** | Module | `ultimate-ai-connector-acp`: this project served as an ACP agent for editors (on-device or `--byok`). | `packages/node/src/acp/ConnectorAcpAgent.ts`, `cli.ts` |
| **Fallback chain** | Concept | `fallback: [...]`: backends tried in order after the requested one, each failure recorded in warnings. | [ADR-0011](./adr/0011-ordered-backend-fallback-chain.md) |
| **Storage sharing** | Concept | `site-only` (default), `shared`, or an origin list, for where cached models may be reused. | [ADR-0010](./adr/0010-site-only-model-storage-by-default.md), `StorageOptions.ts` |
| **Cross-Origin Storage** | Concept | WICG proposal to share large files across sites by SHA-256. Opt-in here. | `packages/core/src/storage/CrossOriginStorage.ts` |
| **ModelStorage / NodeModelStorage** | Module | Report, delete and clear the project's own cached models (browser / Node). | `ModelStorage.ts`, `packages/node/src/utils/NodeModelStorage.ts` |
| **Model downloader** | Module | Node download with `.part` files, size and sha256 checks, atomic rename; refuses plain `http://`. | `packages/node/src/utils/ModelDownloader.ts` |
| **BrowserEngine / NodeEngine** | Module | Platform engines: detector + engine factory + transports for each platform. | `packages/browser/src/BrowserEngine.ts`, `packages/node/src/NodeEngine.ts` |
| **UltimateAIConnector** | Module | Entry-package export that becomes `BrowserEngine` or `NodeEngine` for the platform. | `packages/sdk` |
| **WebGPU / WASM / native engines** | Module | Browser backends: WebLLM in a worker, wllama (GGUF) in a worker, and built-in browser model providers (Chrome, Edge, Firefox, Safari). | `packages/browser/src/engines/` |
| **NodeNativeEngine** | Module | llama.cpp in Node (CPU, CUDA, Metal, Vulkan). | `packages/node/src/engines/NodeNativeEngine.ts` |
| **Device matrix** | Concept | The table of device classes with expected tier, model and engine that every test layer checks. | [ADR-0012](./adr/0012-device-matrix-driven-tests.md), `tests/fixtures/device-matrix.ts` |
| **Cross-origin isolation** | Concept | COOP + COEP headers that unlock `SharedArrayBuffer` for multi-threaded WASM; added by `coi-serviceworker` on GitHub Pages. | `docs/hosting.md` |

## 2. Cross-repository terms

Repositories: **UAC** = this repository (ultimate-ai-connector); **ASA** = [ai-agent-session-analyzer](https://github.com/ArjunwadkarAjay/ai-agent-session-analyzer); upstream projects are named in full.

| Term | Repositories | What it means | Used for |
|---|---|---|---|
| **ACP** (Agent Client Protocol) | UAC, ASA, [agentclientprotocol](https://github.com/agentclientprotocol/agent-client-protocol) | JSON-RPC 2.0 over an agent's stdio: `initialize`, `session/new`, `session/prompt`, `session/update`, `session/cancel`, `session/request_permission`. | UAC: answering `generate()` with the user's agent, and serving itself to editors. ASA: running analysis jobs and the in-app assistant through the user's coding agent. |
| **Bridge** | UAC, ASA | A localhost helper started by the user that connects a web page to local agents over a WebSocket. | UAC: `@ultimate-ai-connector/bridge`, port 7457, forwards raw ACP. ASA: `agent-session-analyzer-bridge`, port 47321, its own message protocol (jobs, chat, session files). |
| **Pairing code / pairing token** | UAC, ASA | A secret the bridge prints that the page must present. | UAC: "pairing code", checked before the WebSocket upgrade, with lockout. ASA: "pairing token", sent in a `hello` message after connecting. |
| **Pairing link** | UAC, ASA | A URL that carries the pairing secret so the app connects in one click. | UAC: `#ultimate-ai-connector-pair=CODE`. ASA: printed by the bridge, opened with `--open` or `o` + Enter. |
| **Allowed origin** | UAC, ASA | Web origins the bridge accepts. | UAC: required `--allow-origin`. ASA: its own app origin and localhost by default, plus `--origin`. |
| **BYOK** (bring your own key) | UAC, ASA | Calling a model provider with the user's own key, without a server in between. | UAC: `HttpApiEngine` (`forceEngine: 'http-api'`) and the bridge's `byok` agent. ASA: `apps/web/src/lib/llm.ts` for judging and summarising sessions. |
| **Provider** | UAC, ASA | The model API behind BYOK. | UAC: Anthropic, OpenAI, Gemini, Grok, OpenAI-/Anthropic-compatible. ASA: Anthropic (SDK), OpenAI, OpenRouter, Gemini (OpenAI-compatible endpoint). |
| **Known agents** (Claude Code, Codex, OpenCode, Gemini CLI, Copilot CLI, Pi) | UAC, ASA | The coding agents both projects detect and start through their ACP adapters. | UAC: `KNOWN_AGENTS` in `acp/registry.ts` (adapters pinned). ASA: `AGENTS` in its bridge (overridable with `ASA_ACP_*` variables). |
| **`claude-agent-acp`, `codex-acp`, `pi-acp`** | UAC, ASA, agentclientprotocol, pi-acp | ACP adapters for agents that do not speak ACP natively. | Both start them through `npx` when the agent's own CLI is installed. |
| **Session** | UAC, ASA, ACP | ACP: one conversation with an agent (`sessionId`). ASA also uses it for a recorded coding-agent transcript it analyses. | UAC: one ACP session per `generate()` unless `keepSession`. ASA: both meanings; its importers read session files from each agent's folders. |
| **Permission request** | UAC, ASA, ACP | An agent asking the client before it acts. | UAC: refused by selecting the agent's reject option unless the app's `onPermissionRequest` approves. ASA: always refused the same way (analysis is read-only); UAC adopted this from ASA. |
| **MCP** (Model Context Protocol) | UAC, ASA, ACP | Tools and data servers given to an agent per session. | UAC: page-supplied MCP servers are stripped by the bridge unless `--allow-mcp-servers`. ASA: sessions start with no MCP servers. |
| **Skills** | ASA | Folders with a `SKILL.md` that agents load (`.claude/skills`, `.agents/skills`, …). | ASA: its analysis skills (`asa-run-job`, …); the bridge reports whether they are visible. Not used in UAC. |
| **Hugging Face (HF) repo / revision** | UAC, Hugging Face Hub | Model repositories and the commit they are pinned to. | UAC: catalog pins, `hf:owner/repo@commit` references, sha256 verification. |
| **GGUF** | UAC, llama.cpp, wllama | Quantized model file format. | UAC: Node (llama.cpp) and browser WASM (wllama) text models. |
| **WebLLM / MLC build** | UAC, [mlc-ai/web-llm](https://github.com/mlc-ai/web-llm) | Compiled models for WebGPU. | UAC: WebGPU text backend (f16 or f32 build depending on `shader-f16`). |
| **transformers.js / ONNX** | UAC, [huggingface/transformers.js](https://github.com/huggingface/transformers.js), ONNX Runtime | Model runtime for speech, vision and embeddings. | UAC: all task models (browser and Node). |
| **Cross-Origin Storage** | UAC, [WICG proposal](https://wicg.github.io/cross-origin-storage/) | Sharing large files across sites by hash. | UAC: optional `storage.sharing`. |
| **coi-serviceworker** | UAC, [gzuidhof/coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) | A service worker that adds COOP/COEP headers. | UAC: cross-origin isolation for the GitHub Pages examples. |
| **Changesets** | UAC, [changesets/changesets](https://github.com/changesets/changesets) | Versioning and changelog tool. | UAC: one fixed version for all packages; release pull request publishes to npm. |
