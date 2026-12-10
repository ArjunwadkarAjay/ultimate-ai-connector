# C4 Level 1: System context

**Note:** ultimate-ai-connector is a library, not a hosted service. It runs inside the developer's app, in the end user's browser or on a Node server. The diagram shows the people who use it and the outside systems it talks to: Hugging Face for model files, provider APIs when the user brings a key or signs in with their account, and the user's local agents when they run the bridge. Nothing flows through a server run by this project.

```mermaid
C4Context
    title System context: ultimate-ai-connector

    Person(dev, "App developer", "Builds a web app or Node service with the library (npm install)")
    Person(user, "End user", "Uses that app; may supply an API key, sign in with an AI account or run a local agent")
    Person(editorUser, "Editor user", "Uses Zed, JetBrains, Neovim or VS Code with an ACP agent")

    System_Ext(hf, "Hugging Face Hub", "Model files, pinned by commit and checked by sha256")
    System(uac, "ultimate-ai-connector", "Library: one API for on-device models, the user's API key and the user's local AI agent, in browsers and Node.js")
    System_Ext(providers, "Model provider APIs", "Anthropic, OpenAI, Gemini, Grok, or any OpenAI-/Anthropic-compatible server")

    System_Ext(accounts, "AI accounts", "OpenRouter, Puter, OpenAI (ChatGPT plan): sign-in and usage billed to the user")
    System_Ext(agents, "Local AI agents", "OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi, or any ACP agent")
    System_Ext(browserAI, "Browser built-in AI", "Built-in language models of Chrome, Edge, Firefox and Safari")
    System_Ext(cos, "Cross-Origin Storage", "Browser store that shares model files across sites (opt-in)")

    Rel(dev, uac, "Embeds in their app")
    Rel(user, uac, "Uses through the app")
    Rel(editorUser, uac, "Talks to it as an ACP agent")
    Rel(uac, hf, "Downloads models", "HTTPS")
    Rel(uac, providers, "Prompts with the user's key", "HTTPS/SSE")
    Rel(uac, accounts, "Signs the user in, then prompts", "OAuth PKCE / SDK, HTTPS")
    Rel(uac, agents, "Prompts", "ACP")
    Rel(uac, browserAI, "Uses when available")
    Rel(uac, cos, "Shares models, opt-in")

    UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

Next level: [Level 2: Containers](./level-2-containers.md).
