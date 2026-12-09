# ADR-0002: One pnpm monorepo, packages published separately

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

The library has a platform-neutral core, a browser engine, a Node engine, a local bridge, a bridge SDK and an entry package. They change together (the router, the catalog and the engines share types), but apps should install only what their platform needs.

## Decision

Keep everything in one pnpm workspace (`packages/*`, `apps/*`, `docs`, `tests`) and publish each package to npm on its own. Versions are released together through Changesets with a `fixed` group, so all six packages always share one version number.

## Consequences

- One pull request can change the router, both engines and the tests at once.
- Apps install `ultimate-ai-connector` plus one platform package; the other platform's native dependencies are never installed.
- Every release bumps all packages, even ones that did not change.

## Evidence

- `pnpm-workspace.yaml`, `.changeset/config.json` (`fixed`), `docs/repositories.md`.
