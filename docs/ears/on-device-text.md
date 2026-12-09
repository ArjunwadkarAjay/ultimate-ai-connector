# On-device text generation: requirements (EARS)

Use cases: [On-device text generation](../user-flows/on-device-text.md).

| ID | Pattern | Requirement | Use case | Implemented in |
|---|---|---|---|---|
| TXT-01 | Ubiquitous | The engine shall select text models only from the model catalog, unless the app passes `model`, `tierModels` or an opt-in live search source. | UC-TXT-1 | `SmartModeEngine.ts`, `ModelCatalog.ts` |
| TXT-02 | Event-driven | When the app first calls `generate()` or `generateStream()` on an uninitialized engine, the engine shall initialize itself before answering. | UC-TXT-1 | `SmartModeEngine.ts` |
| TXT-03 | Ubiquitous | The router shall assign every device a tier from 0 to 4 using browser rules in browsers and Node rules in Node. | UC-TXT-1 | `SmartRouter.ts`, `tests/fixtures/device-matrix.ts` |
| TXT-04 | State-driven | While running in Node, the capabilities detector shall use the container memory limit instead of host RAM when the limit is lower. | UC-TXT-1 | `NodeCapabilitiesDetector.ts`, `tests/container` |
| TXT-05 | State-driven | While the browser is on a phone or tablet, the router shall cap the tier at 2. | UC-TXT-1 ext 2a | `SmartRouter.ts` (`MOBILE_MAX_TIER`) |
| TXT-06 | Complex | While the battery is below 20% and not charging, when the router picks a tier, it shall pick one tier lower. | UC-TXT-1 ext 2b | `docs/tiers.md`, `SmartRouterSignals.test.ts` |
| TXT-07 | Event-driven | When the router evaluates candidates, it shall accept the first candidate whose estimated memory fits the device's memory and WebGPU limits. | UC-TXT-1 | `PerformanceEstimator.ts`, `SmartRouter.ts` |
| TXT-08 | Unwanted behaviour | If no candidate meets the soft limits, then the router shall drop the soft limits and add a warning to the resolved config. | UC-TXT-1 ext 4a | `SmartRouter.ts` ("No model met every preference") |
| TXT-09 | Unwanted behaviour | If no candidate fits at all, then the engine shall use the smallest candidate and add a warning to the resolved config. | UC-TXT-1 ext 4b | `docs/tiers.md` |
| TXT-10 | Unwanted behaviour | If a WebGPU model fails to load at runtime and `forceEngine` is not `'webgpu'`, then the engine shall load the same family's GGUF model on WASM. | UC-TXT-1 ext 6a | `SmartModeEngine.ts` (`canFallBack`) |
| TXT-11 | Unwanted behaviour | If a model downloaded in Node does not match its expected sha256, then the downloader shall delete the file and fail. | UC-TXT-1 ext 5b | `ModelDownloader.ts`, `ModelDownloader.test.ts` |
| TXT-12 | Unwanted behaviour | If a model URL uses plain `http://` and `allowInsecureHttp` is not set, then the downloader shall refuse the download. | UC-TXT-1 | `ModelDownloader.ts` |
| TXT-13 | Optional feature | Where the app passes `initialize({ dryRun: true })`, the engine shall make the full routing decision without downloading or loading a model. | UC-TXT-2 | `SmartModeEngine.ts`, `docs/tiers.md` |
| TXT-14 | Ubiquitous | The engine shall report the chosen tier, model, licence, engine, warnings and routing reasons through `getResolvedConfig()`. | UC-TXT-1, UC-TXT-2 | `engine.ts` |
| TXT-15 | Optional feature | Where the app passes a `fallback` list, the engine shall try each listed backend in order after the requested one fails, and shall add "Fell back to …" with every failure reason to the warnings. | UC-TXT-3 | `SmartModeEngine.ts` (`initializeWithFallback`) |
| TXT-16 | Unwanted behaviour | If the requested backend and every fallback fail, then the engine shall throw one error that lists each backend's failure. | UC-TXT-3 ext 3a | `SmartModeEngine.ts` |
| TXT-17 | Event-driven | When the app's abort signal fires during generation, the engine shall stop generating. | UC-TXT-1 ext 7a | `GenerateOptions.signal` |
