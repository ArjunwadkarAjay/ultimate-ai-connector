# ADR-0006: One engine for every task, each with its own lazily loaded model

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

Apps need more than chat: speech-to-text, text-to-speech, embeddings, vision, upscaling, image and video tasks. Loading every model up front would waste bandwidth and memory.

## Decision

Expose every task on the same engine (`transcribe`, `speak`, `embed`, `rank`, `caption`, `ask`, `classify`, `detect`, `upscale`, `generateImage`, `describeVideo`, and `run(task, …)`). Each task has its own catalog (`TaskCatalog`) with one default model per tier and is loaded on first use through transformers.js (browser) or ONNX Runtime (Node). `getTaskSupport()` and `prepare(task, { dryRun })` report what a device can do without downloading.

## Consequences

- An app that only transcribes never downloads a language model.
- Tasks that cannot run on a device say why (`supported: false, reason`).
- Each task model is chosen, cached and reported independently of the text model.

## Evidence

- `packages/core/src/tasks/TaskEngine.ts`, `packages/core/src/utils/TaskRouter.ts`, `packages/core/src/catalog/TaskCatalog.ts`, `docs/tasks.md`.
