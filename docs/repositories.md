# Repository layout and packages

ultimate-ai-connector lives in **one repository**: [ArjunwadkarAjay/ultimate-ai-connector](https://github.com/ArjunwadkarAjay/ultimate-ai-connector). It is a pnpm workspace, and each package is published to npm on its own.

| Path | npm package | What it holds |
|---|---|---|
| `packages/core` | `@ultimate-ai-connector/core` | The engine with every task, router, model catalog, storage policy, cloud APIs, and the ACP client |
| `packages/browser` | `@ultimate-ai-connector/browser` | `BrowserEngine`: WebGPU, WASM and built-in browser AI for text, transformers.js for tasks |
| `packages/node` | `@ultimate-ai-connector/node` | `NodeEngine`: llama.cpp for text, ONNX Runtime for tasks; `ultimate-ai-connector-acp` (this project as an ACP agent) |
| `packages/bridge` | `@ultimate-ai-connector/bridge` | Lets a web app use the AI agent on the user's computer |
| `packages/bridge-client` | `@ultimate-ai-connector/bridge-client` | SDK: find, pair with and prompt the bridge from any app |
| `packages/sdk` | `@ultimate-ai-connector/sdk` | The entry package: one import that picks the browser or Node engine |
| `packages/react` | `@ultimate-ai-connector/react` | React hooks and components: source picker, key form, accounts, agent pairing, download consent, chat |
| `apps/` | (not published) | Example apps (playground, image upscaler, voice to text) and the Express backend example |
| `docs/` | (not published) | This documentation site |
| `tests/` | (not published) | Device-matrix fixtures, browser e2e, container tests, real-model tests, benchmarks |

## Installing

```bash
# web apps
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
# servers (also Bun, Deno)
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/node
```

Each app installs only its own platform's package.

## Working on it

```bash
git clone https://github.com/ArjunwadkarAjay/ultimate-ai-connector
cd ultimate-ai-connector
pnpm install
pnpm build:libs   # build the packages
pnpm test         # unit tests for every package
```

See `CONTRIBUTING.md` in the repository for the checks, the release process and how to add a model.
