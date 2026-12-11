# C4 Level 2: Containers

**Note:** each container here is an npm package or a process the user starts. `@ultimate-ai-connector/sdk` (the entry package) picks the browser or Node engine; both are built on `core`, which holds the router, catalogs, the BYOK engine and the ACP client. A web page reaches a local agent only through the **bridge**, a process the user starts on their own computer (loopback only, allowed origins, pairing code, sandbox folder). In Node, the engine starts agents directly as subprocesses. `ultimate-ai-connector-acp` is the same library served as an ACP agent to editors; the bridge can also offer it to pages as the `on-device`, `byok` and `chatgpt` agents (dashed lines). Account sign-in runs in the page (popup or Puter.js) or in Node (a one-shot listener on 127.0.0.1); providers that only allow sign-in on the user's computer (ChatGPT) go through the bridge. Example apps are shown as clients; they are not published. The diagram uses C4 shapes and colours (person, container, external system) in a Mermaid flowchart, because Mermaid's experimental `C4Container` layout becomes unreadable at this size.

```mermaid
%% C4 Level 2 (containers), drawn as a flowchart: Mermaid's C4Container layout tangles at this size.
flowchart TB
    user["<b>End user</b><br/>[Person]"]:::person
    editorUser["<b>Editor user</b><br/>[Person]"]:::person

    subgraph uac["ultimate-ai-connector [Software System]"]
        direction TB
        apps["<b>Example apps</b><br/>[Container: Vite web apps, Express]<br/>Playground, upscaler, voice to text, Node backend"]:::container
        entry["<b>ultimate-ai-connector</b><br/>[Container: npm package]<br/>UltimateAIConnector picks BrowserEngine or NodeEngine"]:::container
        browser["<b>@ultimate-ai-connector/browser</b><br/>[Container: npm package, Web Workers]<br/>WebGPU (WebLLM), WASM (wllama), built-in browser AI, transformers.js tasks"]:::container
        node["<b>@ultimate-ai-connector/node</b><br/>[Container: npm package, Node.js]<br/>llama.cpp, ONNX Runtime tasks, model downloader, agent subprocesses"]:::container
        core["<b>@ultimate-ai-connector/core</b><br/>[Container: npm package, no native deps]<br/>Smart router, catalogs, storage policy, HttpApiEngine (BYOK), AccountEngine (sign in with your account), AcpEngine (ACP client), fallback chain"]:::container
        bridgeClient["<b>@ultimate-ai-connector/bridge-client</b><br/>[Container: npm package]<br/>findLocalBridge, connectBridge"]:::container
        bridge["<b>@ultimate-ai-connector/bridge</b><br/>[Container: CLI on the user's computer, 127.0.0.1:7457]<br/>Allowed origins, pairing code, sandbox folder"]:::container
        acpAgent["<b>ultimate-ai-connector-acp</b><br/>[Container: CLI in the node package]<br/>On-device models or the user's key, as an ACP agent"]:::container
    end

    hf["<b>Hugging Face Hub</b><br/>[External system]<br/>Model files"]:::external
    providers["<b>Model provider APIs</b><br/>[External system]<br/>The user's key"]:::external
    accounts["<b>AI accounts</b><br/>[External system]<br/>OpenRouter, Puter, OpenAI (ChatGPT plan)"]:::external
    agents["<b>Local AI agents</b><br/>[External system]<br/>OpenCode, Claude Code, Codex, …"]:::external
    editors["<b>ACP clients</b><br/>[External system]<br/>Zed, JetBrains, Neovim, VS Code"]:::external

    user -->|Uses| apps
    apps -->|Imports| entry
    entry -->|In browsers| browser
    entry -->|In Node, Bun, Deno| node
    browser -->|Builds on| core
    node -->|Builds on| core
    core -->|Re-exports| bridgeClient
    bridgeClient -->|"Pairs, sends ACP<br/>[WebSocket + pairing code]"| bridge
    bridge -->|"Starts one per connection<br/>[stdio]"| agents
    bridge -.->|"Offers as on-device / byok"| acpAgent
    node -->|"Starts directly<br/>[stdio]"| agents
    core -->|"BYOK requests<br/>[HTTPS/SSE]"| providers
    browser -->|"Sign-in popup, Puter.js<br/>[OAuth PKCE / SDK]"| accounts
    node -->|"Sign-in on 127.0.0.1, token file<br/>[OAuth PKCE]"| accounts
    bridge -.->|"Offers as chatgpt"| acpAgent
    browser -->|"Downloads models<br/>[HTTPS]"| hf
    node -->|"Downloads, verifies sha256<br/>[HTTPS]"| hf
    editorUser -->|Uses| editors
    editors -->|"Starts<br/>[ACP over stdio]"| acpAgent
    acpAgent -->|Runs models with| node

    classDef person fill:#08427b,stroke:#052e56,color:#fff
    classDef container fill:#438dd5,stroke:#2e6295,color:#fff
    classDef external fill:#999999,stroke:#6b6b6b,color:#fff
    style uac fill:none,stroke:#444,stroke-dasharray:5 5
```

Previous level: [Level 1: System context](./level-1-system-context.md).
