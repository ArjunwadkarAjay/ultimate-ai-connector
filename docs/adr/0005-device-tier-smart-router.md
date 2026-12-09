# ADR-0005: Route by device tier, with separate browser and Node rules

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Devices range from 2 GB phones to GPU workstations and from 512 MB containers to large servers. Browsers expose little hardware data (`deviceMemory` is capped at 8 and missing in Safari and Firefox), while Node in a container must respect the cgroup limit, not host RAM.

## Decision

Sort every device into tier 0–4 with platform-specific rules. Browsers use memory, WebGPU adapter data (a GPU database for bandwidth and VRAM), mobile signals, storage, Save-Data and battery. Node uses the container memory limit (planning with 70% of it) and the CPU quota. The router lists candidates best-first, checks each with the performance estimator (weights + KV cache + overhead against memory and WebGPU limits), and loads the first that fits. Hard limits always apply; soft limits are dropped with a warning when nothing else fits. `dryRun` returns the decision without downloading.

## Consequences

- `getResolvedConfig().routing` explains every choice, which also makes routing testable.
- Browser tiers 3–4 depend on WebGPU, so a high-memory machine without a GPU stays at tier 2.
- Overrides exist for the cases detection cannot see (`profileOverrides`, `ULTIMATE_AI_CONNECTOR_MEMORY_GB`).

## Evidence

- `packages/core/src/utils/SmartRouter.ts`, `PerformanceEstimator.ts`, `GpuDatabase.ts`, `packages/node/src/utils/NodeCapabilitiesDetector.ts`, `docs/tiers.md`.
