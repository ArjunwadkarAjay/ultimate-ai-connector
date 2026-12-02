# Testing

ultimate-ai-connector promises to pick a model that fits on every device class it supports. That promise is tested at three layers, all driven by one table: [`tests/fixtures/device-matrix.ts`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/tests/fixtures/device-matrix.ts).

Everything runs from this one repository: unit tests per package, browser e2e and benchmarks under `tests/e2e` and `tests/bench`, container and real-model tests under `tests/container` and `tests/real`.

| Layer | Command | What it proves | Needs |
|---|---|---|---|
| Unit + device matrix | `pnpm test` | Routing, catalog, downloader, engines (mocked native code), backend HTTP API | nothing |
| Coverage | `pnpm test:coverage` | Ratcheted per-file thresholds (see `vitest.config.ts`) | nothing |
| Browser e2e | `pnpm test:e2e` | Real Chromium with spoofed `deviceMemory` / WebGPU adapters picks the expected tier, model and engine; the page is cross-origin isolated; WASM SIMD is detected | `pnpm build`, Chromium |
| Containers | `pnpm test:container` | Real `docker run --memory/--cpus` limits from 512 MB to 16 GB on Node 20/22/24: UltimateAIConnector reads the **cgroup limit, not host RAM**, and routes correctly | `pnpm build`, Docker |
| Benchmarks | `pnpm bench` | Real speed, load time, memory and output correctness for every tier × category, against budgets (see [Benchmarks](./benchmarks.md)) | network; GPU for tiers 3–4 |
| Real inference | `pnpm test:inference` | Downloads a real model, then generates text in a 2 GB container (example backend) and in Chromium (WASM) | Docker, Chromium, network |

CI runs the first four on every pull request and real inference nightly (`.github/workflows`).

## Running everything locally

```bash
pnpm install
pnpm test:all          # build + unit/coverage + browser e2e + containers
pnpm test:inference    # optional, downloads ~150 MB
```

If your Playwright version differs from the installed browsers, set `PW_CHROMIUM_PATH` to a Chromium binary.

## Adding a device class

Add a row to `BROWSER_DEVICES` or `NODE_DEVICES` in `tests/fixtures/device-matrix.ts` with the expected tier, model and engine. All three layers pick it up automatically. Container cases larger than the host's memory are reported as skipped, not silently dropped.
