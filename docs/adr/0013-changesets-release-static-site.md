# ADR-0013: Release with Changesets; host docs and examples as a static site

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Six packages need coordinated versions and changelogs, and the docs and example apps need hosting without a server. Multi-threaded WASM needs cross-origin isolation headers, which GitHub Pages cannot send.

## Decision

Use Changesets: the release workflow opens a "Version Packages" pull request, and merging it publishes to npm behind a protected `npm-publish` environment. Build the docs (VitePress since 2026-12-10) and the example apps into one static `site/` and deploy it to GitHub Pages; add `coi-serviceworker` to production pages so they become cross-origin isolated after one reload.

## Consequences

- Every user-facing change ships with a changeset.
- The release workflow needs "Allow GitHub Actions to create and approve pull requests"; Pages must be enabled with source "GitHub Actions".
- Follow-up (2026-12-10): the release workflow is split into a `version` job (opens the Version Packages pull request and starts CI on it, because pull requests opened by `GITHUB_TOKEN` run no workflows and `main` requires CI) and a `publish` job. Only `publish` uses the `npm-publish` environment, and it runs only when a version is not on npm yet. See [CONTRIBUTING](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/CONTRIBUTING.md#releases).
- Follow-up (2026-12-11): publishing is staged. The npm token can only stage, so the `publish` job runs `npm stage publish` for each package (`scripts/stage-publish.mjs`, packed with `pnpm pack` so `workspace:` ranges are resolved), and a maintainer approves each version on npmjs.com with 2FA. The job no longer runs `changeset publish`, so it doesn't create tags or GitHub releases; the maintainer adds those after approving.
- Follow-up (2026-12-11): the `Release` workflow no longer runs on every push to `main`. Releases are staged with the manual **Stage on npm** workflow (`stage-npm.yml`: `release:check`, then `scripts/stage-publish.mjs`, with the repository `NPM_TOKEN`). The `Release` workflow remains for opening a Version Packages pull request by hand.
- Without isolation (e.g. service workers blocked), the apps still work single-threaded.

## Evidence

- `.github/workflows/release.yml`, `.github/workflows/pages.yml`, `.changeset/`, `docs/hosting.md`.
