# AI tasks: requirements (EARS)

Use cases: [AI tasks](../user-flows/ai-tasks.md).

| ID | Pattern | Requirement | Use case | Implemented in |
|---|---|---|---|---|
| TSK-01 | Ubiquitous | The engine shall provide every task through the same engine as text generation, both as a named method and through `run(task, …)`. | UC-TSK-1 | `TaskEngine.ts`, `docs/tasks.md` |
| TSK-02 | Event-driven | When the app first calls a task, the engine shall choose, download and load that task's model, independently of the text model. | UC-TSK-1 | `TaskEngine.ts`, `TaskRouter.ts` |
| TSK-03 | Ubiquitous | The task router shall choose the device (WebGPU or WASM), precision and model for each task from the task catalog's lineup for the device's tier. | UC-TSK-1 | `TaskRouter.ts`, `TaskCatalog.ts` |
| TSK-04 | Optional feature | Where the app sets a model for a task in the `tasks` option, the engine shall use that model for that task. | UC-TSK-1 ext 2a | `TaskCatalog.ts` (`CustomTaskModel`) |
| TSK-05 | Ubiquitous | The task router shall put only models with commercially usable licences in the default lineups. | UC-TSK-1 | `TaskRouter.test.ts` |
| TSK-06 | Event-driven | When the app calls `getTaskSupport()`, the engine shall report for each task whether it is supported, and its model, device and download size, or the reason it is not. | UC-TSK-2 | `docs/tasks.md` |
| TSK-07 | Optional feature | Where the app calls `prepare(task, { dryRun: true })`, the engine shall return the task decision without downloading. | UC-TSK-2 | `TaskEngine.ts` |
| TSK-08 | Unwanted behaviour | If an image to upscale exceeds the maximum input pixels, then the upscaler shall fail with the size, the limit and the option that raises it. | UC-TSK-1 ext 5a | `ImageUpscaler.ts` |
| TSK-09 | State-driven | While upscaling, the upscaler shall process the image in tiles so large photos fit in memory. | UC-TSK-1 ext 5a | `ImageUpscaler.ts` |
| TSK-10 | Unwanted behaviour | If a task cannot run on the device (for example image generation below tier 3 or without WebGPU), then the engine shall report it as unsupported with a reason. | UC-TSK-1 ext 5b, UC-TSK-2 | `TaskRouter.ts` |
| TSK-11 | Ubiquitous | The engine shall report each task's model, device, precision, size and licence through `getTaskConfig(task)`. | UC-TSK-1 | `TaskEngine.ts` |
