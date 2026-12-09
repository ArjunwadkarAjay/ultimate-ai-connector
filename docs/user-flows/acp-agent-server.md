# The library as an ACP agent (editors)

`ultimate-ai-connector-acp` serves the library's on-device models, or the user's key, to any ACP client.

Requirements for this domain: [EARS](../ears/acp-agent-server.md).

## UC-SRV-1: Chat with on-device models from an editor

| | |
|---|---|
| **Primary actor** | Editor user |
| **Scope** | `ultimate-ai-connector-acp` (CLI in @ultimate-ai-connector/node) |
| **Level** | User goal |
| **Preconditions** | `@ultimate-ai-connector/node` is installed; the editor is configured to start `ultimate-ai-connector-acp`. |
| **Minimal guarantees** | The agent never edits files or runs commands. |
| **Success guarantees** | Answers stream into the editor. |
| **Trigger** | The user sends a message in the editor's agent panel. |

**Stakeholders and interests**

- **Editor user:** A private, local assistant in Zed, JetBrains, Neovim or VS Code.
- **App developer / maintainer:** One code path for models whether called from an app or an editor.

**Main success scenario**

1. The editor starts `ultimate-ai-connector-acp` (optionally `--family`, `--model` or `--byok`).
2. The editor sends `initialize` and `session/new`.
3. The editor sends a prompt with text, and possibly images, audio or files.
4. The agent captions images and transcribes audio on the device, adds files as context, and asks the text model.
5. While the model downloads, progress is shown as the agent's thoughts.
6. The agent streams the answer.

**Extensions**

- **1a.** `--byok` with a provider and model: the user's key answers instead of a local model.
- **4a.** The user cancels: the turn stops.
