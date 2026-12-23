# @ultimate-ai-connector/bridge

Let a web app use the AI agent on your computer: OpenCode, Claude Code, Codex, Gemini CLI, GitHub Copilot CLI, Pi, on-device models, or your own API key. It works through the open [Agent Client Protocol](https://agentclientprotocol.com).

```bash
npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://your-app.example
```

The bridge prints the agents it found and a pairing code. Enter the code in the web app, or open the link it prints. Your browser may then ask whether the site may reach apps on your device; allow it.

**Safe by default:**
- It listens on 127.0.0.1 only, and accepts only the sites you name.
- Every connection needs the pairing code; after repeated wrong codes it locks for a minute.
- Agents work in an empty temporary folder, which is deleted afterwards. Use `--workspace <dir>` to choose a folder instead.
- Pages cannot hand agents MCP servers (commands). Use `--allow-mcp-servers` to allow it.

Options: `--port`, `--agents opencode,claude`, `--pairing-code`, `--help`. To add your own agents, list them in `~/.config/ultimate-ai-connector/agents.json`. To offer your own API key as the `byok` agent, set `ULTIMATE_AI_CONNECTOR_BYOK_MODEL` plus `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY` / `OPENAI_BASE_URL`. The key stays in your terminal.

Docs: [Local agents (ACP) and bring your own key](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/docs/agents.md). Apache-2.0.
