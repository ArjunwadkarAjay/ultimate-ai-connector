# ADR-0003: Platform-neutral core with browser and Node packages

- **Status:** Accepted
- **Date:** 2026-12-02
- **Commit:** e395592

## Context

The same API must run in browsers (WebGPU, WASM, built-in browser models) and in Node (llama.cpp, ONNX Runtime). Native Node modules cannot be bundled into web apps, and browser workers cannot run in Node.

## Decision

Put everything that does not touch a platform API into `@ultimate-ai-connector/core`: the smart router, the model and task catalogs, storage policy, the HTTP (BYOK) engine and the ACP client. `@ultimate-ai-connector/browser` (`BrowserEngine`) and `@ultimate-ai-connector/node` (`NodeEngine`) supply a capabilities detector, an engine factory and transports. The entry package `ultimate-ai-connector` exports `UltimateAIConnector`, which resolves to the right engine for the platform.

## Consequences

- Core has no native dependencies and can be used on its own (`docs/core-standalone.md`).
- Platform code is reached only through small interfaces (`AbstractCapabilitiesDetector`, `engineFactory`, `AcpTransportFactory`), which also makes it easy to fake in tests.
- Node-only helpers in core (agent detection) must import Node built-ins lazily so browser bundles stay clean.

## Evidence

- `packages/core/src/utils/SmartModeEngine.ts`, `packages/browser/src/BrowserEngine.ts`, `packages/node/src/NodeEngine.ts`, `packages/core/src/acp/registry.ts` (`nodeDetectionHost`).
