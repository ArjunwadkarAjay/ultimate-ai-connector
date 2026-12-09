# ADR-0012: Drive every test layer from one device matrix

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

The core promise is "a model that fits every device class". Unit tests alone cannot prove that real browsers and real containers report the signals the router expects.

## Decision

One table, `tests/fixtures/device-matrix.ts`, lists each device class with its expected tier, model and engine. Unit tests, real-Chromium tests (spoofed `deviceMemory` and WebGPU adapters) and real-Docker tests (`--memory`/`--cpus` on Node 20/22/24) all check against it. Benchmarks with real models run against budgets, and real inference runs nightly. Coverage thresholds are ratcheted per file.

## Consequences

- Adding a device class is one row; all layers pick it up.
- CI runs unit, browser, container and package-smoke jobs on every pull request; real models run nightly.

## Evidence

- `tests/fixtures/device-matrix.ts`, `.github/workflows/ci.yml`, `.github/workflows/nightly.yml`, `docs/testing.md`.
