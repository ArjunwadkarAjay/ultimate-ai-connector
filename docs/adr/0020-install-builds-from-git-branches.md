# ADR-0020: Install builds from git branches

- **Status:** Proposed
- **Date:** 2026-12-23
- **Commit:** see the pull request from `dev`

## Context

Every npm release is staged by CI and approved by the maintainer on npmjs.com, with 2FA, package by package. That is right for releases, but too slow for trying a fix on a phone or sharing the latest bridge. The apps in `apps/` already use the workspace packages. Everything shown to users still pointed at npm: the install lines in the docs and the `npx @ultimate-ai-connector/bridge` command in the playground, `<AgentConnect>`, the bridge's help and the error hints.

npm can install a package from a git repository, but only from the repository's root. This is a monorepo with no built files committed.

## Decision

- **One branch per package, built by CI.** The `Git builds` workflow runs on every push to `main` and `dev` that touches the packages. It builds, runs the tests, and runs `scripts/git-builds.mjs`, which commits what `pnpm pack` would publish to `pkg/<package>` (from `main`) or `pkg-dev/<package>` (from `dev`). Install with `npm i github:ArjunwadkarAjay/ultimate-ai-connector#pkg/core`.
- **Dependencies between the packages point at the sibling branches** of the same channel, so one install brings matching builds. Scripts and devDependencies are removed, so npm does not try to build a git dependency.
- **Builds are new commits, never rewritten.** A lockfile pins a commit, and that commit stays reachable. A package that did not change gets no new commit. The source commit is in the commit message, not in `package.json`.
- **One constant for the bridge command:** `BRIDGE_COMMAND` (`npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge`, from `@ultimate-ai-connector/bridge-client` and re-exported by `core`). It is used by the playground, `<AgentConnect>`, the bridge's help and the error hints, so moving back to npm is a one-line change.
- **The docs install from GitHub.** The npm release stays available, and the getting-started guide shows both.

## Consequences

- A fix reaches users on the next push to `main`, or `dev` for testing, with no npm approval.
- `npm install` keeps the build in the lockfile; `npm update` moves to the newest. Installing from GitHub needs `git` on the machine.
- Git builds keep the version of the last release in `package.json`, so the version alone does not tell builds apart: the commit does.
- The repository gains 14 branches, plus one small commit per changed package per push.
- The repository must stay public for installs without a token.
