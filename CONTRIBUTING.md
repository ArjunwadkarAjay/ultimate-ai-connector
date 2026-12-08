# Contributing to ultimate-ai-connector

Thanks for helping! This guide gets you from clone to a merged pull request.

## Setup

```bash
git clone https://github.com/ArjunwadkarAjay/ultimate-ai-connector.git
cd ultimate-ai-connector
corepack enable           # uses the pnpm version pinned in package.json
pnpm install
pnpm build
pnpm test
```

Requirements: Node.js 20+, pnpm 10. Optional: Docker (container tests) and Chromium (browser tests, installed with `pnpm exec playwright install chromium`).

## Repository layout

One pnpm workspace; each package is published to npm on its own.

| Path | What |
|---|---|
| `packages/core` | The engine with every task, router, catalog, storage policy, cloud APIs and the ACP client (task engines in `src/tasks`) |
| `packages/browser` | `BrowserEngine` (WebGPU, WASM, built-in browser AI) |
| `packages/node` | `NodeEngine` (llama.cpp, ONNX Runtime) and the `ultimate-ai-connector-acp` agent |
| `packages/bridge` | `@ultimate-ai-connector/bridge`: local agents for web apps |
| `packages/bridge-client` | `@ultimate-ai-connector/bridge-client`: SDK for apps that use the bridge |
| `packages/ultimate-ai-connector` | The entry package |
| `apps/` | Playground, image upscaler, voice to text, Express backend example |
| `docs/` | Documentation site |
| `tests/` | `fixtures/` (device matrix, fake browser storage), `e2e/`, `apps/`, `container/`, `real/`, `bench/` |
| `scripts/` | `catalog.mjs`, `build-site.mjs` |

## Making changes

- **Tests are required** for behaviour changes. If you change routing, update `tests/fixtures/device-matrix.ts`: it drives the unit, browser and container suites.
- Run `pnpm test`, and `pnpm test:e2e` and `pnpm test:container` when routing or detection changes.
- Coverage thresholds in `vitest.config.ts` are a ratchet: do not lower them.
- Keep the public API typed and documented (docs live in `docs/`). Add a changeset for every user-visible change: run `pnpm changeset`, pick the packages and the kind of change, and commit the file it creates.

## Adding or changing a model

See [docs/models.md](docs/models.md#adding-a-model). Only models whose licence allows redistribution **and** commercial use are accepted into the default catalog. Run `pnpm catalog:pin` so the entry is pinned to a commit and sha256.

## Commit and PR style

- Small, focused PRs with a clear description of what changed and why.
- Conventional-style commit subjects are appreciated (`fix(node): …`, `feat(core): …`).
- By contributing you agree your work is licensed under the project's [Apache License 2.0](LICENSE).

## Code of Conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). Be kind.

## Releases

Releases are automated with [Changesets](https://github.com/changesets/changesets):

1. Every pull request with a user-visible change includes a changeset (`pnpm changeset`).
2. When pull requests merge to `main`, the release workflow opens a **Version Packages** pull request that bumps the versions and updates the changelogs.
3. Merging that pull request publishes every changed package to npm (after a maintainer approves the `npm-publish` environment). It first runs `pnpm release:check`: the model catalog must be fully pinned, and the build and all tests must pass.

All public packages share one version number. While the project is in beta, releases go to the `beta` npm tag.
