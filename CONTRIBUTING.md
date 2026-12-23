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
| `packages/sdk` | The entry package |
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
**Between releases:** every push to `main` (and `dev`) that touches `packages/` runs the **Git builds** workflow. After the tests pass, it commits each package's build to `pkg/<package>` (`pkg-dev/<package>` for `dev`), which apps install with `npm i github:ArjunwadkarAjay/ultimate-ai-connector#pkg/<package>`. No approval is needed ([ADR-0020](docs/adr/0020-install-builds-from-git-branches.md)). Run it locally with `pnpm build:libs && node scripts/git-builds.mjs --channel main` (it only packs without `--push`).

**How a release goes out now:** set the versions in `packages/*/package.json` (by hand, or with `pnpm version-packages` from pending changesets). Then run **Actions → Stage on npm** with the dry run unticked. It runs `pnpm release:check` and stages every package with `npm stage publish`. Then approve each staged version on npmjs.com, in this order: `bridge-client`, `core`, `browser`, `node`, `bridge`, `sdk`. The token can only stage, so nothing is public before you approve. The `Release` workflow below is no longer automatic: run it by hand only if you want a Version Packages pull request.

2. When you run the `Release` workflow by hand, its `version` job opens or updates a **Version Packages** pull request that bumps the versions and updates the changelogs. It also starts CI on that pull request: GitHub runs no workflows for pull requests opened by `GITHUB_TOKEN`, and `main` requires the CI checks.
3. Merging that pull request starts the `publish` job. It runs only when no changesets are pending and the version is not on npm yet, and waits for a maintainer to approve the `npm-publish` environment. It then runs `pnpm release:check` (the model catalog must be fully pinned, and the build and all tests must pass), stages every package on npm with `npm stage publish` (`scripts/stage-publish.mjs`).
4. **Approve the staged versions on npmjs.com** (Account settings → **Staged Packages**, or `npm stage list` then `npm stage approve <stage-id>`), in dependency order: `bridge-client`, `core`, `browser`, `node`, `bridge`, then `sdk`. Approving asks for your 2FA and makes the version public. The npm token can only stage, so nothing is public before you approve. Tag the release and create the GitHub release once everything is approved.

All public packages share one version number. While the project is in beta, releases go to the `beta` npm tag:

```bash
npm i github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
```

### One-time setup (repository owner)

- **Settings → Actions → General:** allow GitHub Actions to create and approve pull requests.
- **Settings → Environments → `npm-publish`:** add yourself as a required reviewer, and limit deployment branches to `main`.
- **npm:** create the `ultimate-ai-connector` organization (it owns `@ultimate-ai-connector/*`). Create a granular token with staging-only access to its packages (every package is in the `@ultimate-ai-connector` scope), and save it as the `NPM_TOKEN` repository secret (the `Stage on npm` workflow) and, if you use the `Release` workflow, as the `NPM_TOKEN` secret of the `npm-publish` environment. Every release is then staged by CI and approved by you on npmjs.com.
