# Repository layout and packages

web-ai-connector lives in **one repository**: [ArjunwadkarAjay/web-ai-connector](https://github.com/ArjunwadkarAjay/web-ai-connector). It is a pnpm workspace, and each package is published to npm on its own.

| Path | npm package | What it holds |
|---|---|---|
| `packages/core` | `@web-ai-connector/core` | The engine with every task, router, model catalog, storage policy, cloud APIs, and the ACP client |
| `packages/browser` | `@web-ai-connector/browser` | `BrowserEngine`: WebGPU, WASM and built-in browser AI for text, transformers.js for tasks |
| `packages/node` | `@web-ai-connector/node` | `NodeEngine`: llama.cpp for text, ONNX Runtime for tasks; `web-ai-connector-acp` (this project as an ACP agent) |
| `packages/bridge` | `@web-ai-connector/bridge` | Lets a web app use the AI agent on the user's computer |
| `packages/web-ai-connector` | `web-ai-connector` | The entry package: one import that picks the browser or Node engine |
| `apps/` | (not published) | Example apps (playground, image upscaler, voice to text) and the Express backend example |
| `docs/` | (not published) | This documentation site |
| `tests/` | (not published) | Device-matrix fixtures, browser e2e, container tests, real-model tests, benchmarks |

## Installing

```bash
npm install web-ai-connector @web-ai-connector/browser   # web apps
npm install web-ai-connector @web-ai-connector/node      # servers (also Bun, Deno)
```

Each app installs only its own platform's package.

## Working on it

```bash
git clone https://github.com/ArjunwadkarAjay/web-ai-connector
cd web-ai-connector
pnpm install
pnpm build:libs   # build the packages
pnpm test         # unit tests for every package
```

See `CONTRIBUTING.md` in the repository for the checks, the release process and how to add a model.
