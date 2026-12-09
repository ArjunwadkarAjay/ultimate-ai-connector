# ADR-0010: Keep downloaded models private to the site by default

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Models are large, so caching matters. Cross-Origin Storage (a WICG proposal) could let sites share one download, but it also lets other sites learn whether a user already has a file.

## Decision

Cache models per site by default (`storage.sharing: 'site-only'`). Sharing through Cross-Origin Storage is opt-in (`'shared'` or an origin allowlist), addresses files by SHA-256, and quietly falls back to site-only where the API is missing. Ask for persistent storage automatically where browsers decide silently. When storage is full or in a private window, load the model without caching instead of failing. `ModelStorage` (browser) and `NodeModelStorage` touch only the project's own stores.

## Consequences

- No cross-site leak unless the app opts in.
- WebLLM models cannot be shared yet (no Cross-Origin Storage support); a warning says so.
- Shared files belong to the browser and cannot be listed or deleted by sites.

## Evidence

- `packages/core/src/storage/StorageOptions.ts`, `CrossOriginStorage.ts`, `ModelStorage.ts`, `docs/storage.md`.
