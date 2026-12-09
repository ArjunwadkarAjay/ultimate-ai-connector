# ADR-0004: A pinned, curated model catalog instead of live search

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Picking models by searching Hugging Face at runtime gives different results over time, can load files that changed upstream, and can pick models whose licence forbids commercial use.

## Decision

Ship a curated catalog (`packages/core/catalog/models.json`, generated into `defaultCatalog.ts`) with **one default model per device tier** and optional per-family lineups. Every GGUF is pinned to a 40-character commit SHA plus sha256; `pnpm catalog:pin` writes the pins and `pnpm catalog:check` validates them in CI. Only models whose licence allows redistribution and commercial use go into the default tiers, and a test enforces it. Live search (`modelSource: 'hugging-face-search'`) stays opt-in and is documented as not for production.

## Consequences

- The same device gets the same model in every release; downloads are verifiable.
- Users can still choose a family (`family`), a model per tier (`tierModels`), or any model reference (`model`).
- Adding a model requires running the pin script and a licence review.

## Evidence

- `packages/core/catalog/models.json`, `packages/core/src/catalog/ModelCatalog.ts` (`requirePinned`, `isCatalogPinned`), `docs/models.md`, `SECURITY.md`, `CONTRIBUTING.md`.
