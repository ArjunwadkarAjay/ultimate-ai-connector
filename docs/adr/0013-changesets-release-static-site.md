# ADR-0013: Release with Changesets; host docs and examples as a static site

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Six packages need coordinated versions and changelogs, and the docs and example apps need hosting without a server. Multi-threaded WASM needs cross-origin isolation headers, which GitHub Pages cannot send.

## Decision

Use Changesets: the release workflow opens a "Version Packages" pull request, and merging it publishes to npm behind a protected `npm-publish` environment. Build the VuePress docs and the example apps into one static `site/` and deploy it to GitHub Pages; add `coi-serviceworker` to production pages so they become cross-origin isolated after one reload.

## Consequences

- Every user-facing change ships with a changeset.
- The release workflow needs "Allow GitHub Actions to create and approve pull requests"; Pages must be enabled with source "GitHub Actions".
- Without isolation (e.g. service workers blocked), the apps still work single-threaded.

## Evidence

- `.github/workflows/release.yml`, `.github/workflows/pages.yml`, `.changeset/`, `docs/hosting.md`.
