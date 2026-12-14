# The library as an ACP agent: requirements (EARS)

Use cases: [The library as an ACP agent](../user-flows/acp-agent-server.md).

| ID | Pattern | Requirement | Use case | Implemented in |
|---|---|---|---|---|
| SRV-01 | Ubiquitous | `ultimate-ai-connector-acp` shall answer ACP prompts with the on-device model sized for the computer, or the user's key with `--byok`. | UC-SRV-1 | `packages/node/src/acp/cli.ts`, `ConnectorAcpAgent.ts` |
| SRV-02 | Optional feature | Where `--family` or `--model` is given, the agent shall use that family's lineup or that model. | UC-SRV-1 | `cli.ts` |
| SRV-03 | Event-driven | When a prompt contains images, the agent shall caption them on the device and give the captions to the text model. | UC-SRV-1 | `ConnectorAcpAgent.ts` |
| SRV-04 | Event-driven | When a prompt contains audio, the agent shall transcribe it on the device and give the transcript to the text model. | UC-SRV-1 | `ConnectorAcpAgent.ts` |
| SRV-05 | Event-driven | When a prompt contains `resource` or `resource_link` blocks, the agent shall pass them to the model as context. | UC-SRV-1 | `ConnectorAcpAgent.ts` |
| SRV-06 | State-driven | While a model downloads, the agent shall report progress as agent thoughts. | UC-SRV-1 | `ConnectorAcpAgent.ts` |
| SRV-07 | Event-driven | When the client sends `session/cancel`, the agent shall stop the turn. | UC-SRV-1 ext 4a | `ConnectorAcpAgent.ts` |
| SRV-08 | Ubiquitous | The agent shall not edit files or run commands. | UC-SRV-1 | `docs/agents.md` |
| SRV-09 | Optional feature | The agent shall return ACP session configuration selectors for supported model and generation settings, and apply valid `session/set_config_option` updates to later prompts. | UC-SRV-1 | `ConnectorAcpAgent.ts`, `cli.ts` |
