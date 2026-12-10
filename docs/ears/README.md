# Requirements (EARS)

Each file lists one domain's requirements in the Easy Approach to Requirements Syntax (EARS). Patterns:

| Pattern | Template |
|---|---|
| Ubiquitous | The `<system>` shall `<response>`. |
| Event-driven | When `<trigger>`, the `<system>` shall `<response>`. |
| State-driven | While `<state>`, the `<system>` shall `<response>`. |
| Unwanted behaviour | If `<condition>`, then the `<system>` shall `<response>`. |
| Optional feature | Where `<feature is included>`, the `<system>` shall `<response>`. |
| Complex | A combination, e.g. While `<state>`, when `<trigger>`, the `<system>` shall `<response>`. |

Every requirement traces to a use case in [user flows](../user-flows/README.md) and to the code or test that implements it. Requirements describe the behaviour on `main`.

| Domain | File | Requirements |
|---|---|---|
| On-device text generation | [on-device-text.md](./on-device-text.md) | TXT-01–TXT-17 (17) |
| AI tasks | [ai-tasks.md](./ai-tasks.md) | TSK-01–TSK-11 (11) |
| Bring your own key (BYOK) | [bring-your-own-key.md](./bring-your-own-key.md) | KEY-01–KEY-15 (16) |
| Sign in with your account | [sign-in-with-account.md](./sign-in-with-account.md) | ACC-01–ACC-18 (18) |
| Local agents and the bridge | [local-agents-bridge.md](./local-agents-bridge.md) | AGT-01–AGT-24 (24) |
| The library as an ACP agent | [acp-agent-server.md](./acp-agent-server.md) | SRV-01–SRV-08 (8) |
| Model storage and privacy | [model-storage.md](./model-storage.md) | STO-01–STO-11 (11) |
