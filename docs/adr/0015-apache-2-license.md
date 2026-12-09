# ADR-0015: License under Apache-2.0

- **Status:** Accepted
- **Date:** 2026-12-08
- **Commit:** d4d2f34, 59342e7

## Context

The project was first declared MIT in every `package.json` (`d4d2f34`). Apache-2.0 adds an explicit patent grant and matches the licence of the Agent Client Protocol it builds on.

## Decision

Relicense under Apache-2.0: the full canonical text in the root and every package `LICENSE`, a root `NOTICE`, `"license": "Apache-2.0"` in every `package.json`, and matching README and CONTRIBUTING references. Licences of models and third-party components are unchanged.

## Consequences

- Contributions are made under Apache-2.0 (CONTRIBUTING).
- Model weights keep their own licences, reported by `getResolvedConfig().model.license`.

## Evidence

- Commits `d4d2f34`, `59342e7`; `LICENSE`, `NOTICE`, `CONTRIBUTING.md`.
