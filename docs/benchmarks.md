# Benchmarks

The benchmark suite loads **real models** in a **real browser** and runs them, for every device tier × task category. For each tier it measures the model the router picks by default, on the compute that tier stands for: CPU/WASM for tiers 0–2, WebGPU for tiers 3–4. It checks three things: that the model loads, that the answer is right, and that it is fast enough.

The suite lives in `tests/bench` and `apps/playground/src/bench`, and runs through the playground's **Bench** tab. CI, your own machine and a phone all run the same code.

## What is measured

Each case is one (category, model, device) pair. The case list is built from the catalog's per-tier lineup (`apps/playground/src/bench/cases.ts`), so it follows the catalog automatically.

| Category | Input | Headline metric | Correctness check |
|---|---|---|---|
| Text generation | "Write a short paragraph about the ocean." (64 tokens, temperature 0, after a 4-token warm-up) | tokens/s, time to first token, and the router's estimate next to it | non-empty answer |
| Speech-to-text | 11 s speech clip (`jfk.wav`) | × real time (seconds of audio per second of compute) | transcript contains "country" |
| Text-to-speech | two short sentences | × real time | more than 1.5 s of audio |
| Embeddings | 64 sentences in one batch | texts/s | the cat sentence ranks first for a cat query |
| Image caption | two-cats photo (`cats.jpg`, 640×480) | ms per image (mean of 3) | mentions "cat" |
| Ask about an image | same photo, one question | ms per answer | mentions "cat" |
| Image classification | same photo, top 3 | ms per image (mean of 5) | a cat label |
| Object detection | same photo | ms per image (mean of 3) | a box labelled "cat" |
| Image upscaling | same photo | ms per image | output is at least 2× larger |
| Video-to-text | 4 frames | ms per frame | mentions "cat" |
| Image generation | "A red apple on a wooden table" | ms per image | an image is produced |

Every case also records:

- **Cold load**: download plus initialisation, in a fresh browser profile.
- **Cached load**: a second load from the browser's cache (OPFS / Cache Storage), with no network.
- **Peak memory**: from `performance.measureUserAgentSpecificMemory()`, which needs cross-origin isolation (the playground has it). It includes reserved WASM memory and excludes GPU memory.

Inputs are public files in `Xenova/transformers.js-docs` on Hugging Face. Set `ULTIMATE_AI_CONNECTOR_BENCH_INPUTS` to serve them yourself.

### Budgets

A case fails if the model does not load, the answer is wrong, or a budget is missed. Budgets live in `cases.ts` and are deliberately modest starting points:

| Category | CPU (tiers 0–2) | WebGPU (tiers 3–4) |
|---|---|---|
| Text generation | ≥ 3 tokens/s; first token ≤ 5 s (≤ 6 s at tier 2) | ≥ 6 tokens/s; first token ≤ 5 s |
| Speech-to-text | ≥ 0.5× real time | ≥ 1.5× real time |
| Text-to-speech | ≥ 0.5× real time | ≥ 1× real time |
| Embeddings | ≥ 10 texts/s | ≥ 20 texts/s |
| Image caption | ≤ 8 s | ≤ 4 s |
| Ask about an image | ≤ 60 s | ≤ 15 s |
| Image classification | ≤ 3 s | ≤ 1.5 s |
| Object detection | ≤ 5 s | ≤ 3 s |
| Image upscaling | ≤ 60 s | ≤ 10 s |
| Video-to-text | ≤ 10 s per frame | ≤ 5 s per frame |
| Image generation | — | ≤ 180 s |

Runs with CPU throttling (phone emulation) are reported but never failed.

### How a run works

1. Playwright starts the playground and opens it in Chromium. Each case gets a **fresh, normal on-disk browser profile**, as a real visitor's browser has. Playwright's default contexts behave like private windows, with in-memory storage that refuses files over about 1 GB, so they would hide or invent storage problems.
2. The page detects the machine (tier, WebGPU, CPU, memory). It skips cases it cannot run (no hardware WebGPU, or a tier above the machine's) and records why.
3. For each case it loads the model twice (cold, then cached), warms up, measures, and checks the output.
4. Results are written to `bench-results/`:
   - `report.md`: a table, also added to the GitHub job summary;
   - `results.json` / `results.jsonl`: every metric;
   - `machine.json`: the machine the run was on.

## Running it

From the repository root:

```bash
pnpm bench                                             # this machine, headless Chromium
pnpm bench:phone                                       # 4× CPU throttling ≈ a mid-range phone (reported, never failed)
pnpm bench:gpu                                         # your installed Chrome, headed, with its real GPU (tiers 3–4)
ULTIMATE_AI_CONNECTOR_BENCH_ONLY=text,speech-to-text pnpm bench     # a subset: category, model id or case id
ULTIMATE_AI_CONNECTOR_BENCH_INPUTS=https://my-cdn/inputs/ pnpm bench  # self-hosted jfk.wav and cats.jpg
```

The first run downloads every model (several GB). It needs `huggingface.co`, its download host (`us.aws.cdn.hf.co`) and `cdn.jsdelivr.net`, which serves the wllama WASM binaries.

**On a phone or any other device:** open the playground, go to **Bench**, press **Run all**, then **Copy results JSON**.

## Where it runs

| Where | Covers | How |
|---|---|---|
| GitHub nightly (`.github/workflows/benchmarks.yml`, job `cpu`) | tiers 0–2, every CPU category | Hosted runners have no GPU, so WebGPU cases are skipped |
| GitHub nightly (job `cpu`, profile `phone`) | the same, with the CPU throttled 4× | Approximates phones; never fails on budgets |
| Self-hosted GPU runner (job `gpu`) | tiers 3–4: WebGPU text, Whisper small, SmolVLM 500M, Swin2SR ×4, image generation | Label a runner `gpu`, install Chrome, set the repository variable `GPU_RUNNER=true` |
| Your laptop or desktop | whatever its hardware supports | `pnpm bench:gpu` |
| Real phones | everything the phone supports | the playground's Bench tab, or a device cloud such as BrowserStack driving the same page |

Headless Chromium only has a software WebGPU adapter (SwiftShader). The router rightly refuses it, so GPU numbers always come from real hardware.

## Latest results

Run on 2026-11-28. Machine: cloud VM, 4 CPU cores, 16 GB, headless Chromium 153, no GPU (tier 2). All CPU/WASM cases ran with real models downloaded from Hugging Face.

| Tiers | Category | Model | Result | Speed | Cold / cached load | Output |
|---|---|---|---|---|---|---|
| 0 | Text | SmolLM2 360M | ✅ | 18.4 tok/s, first token 0.7 s (estimate 35) | 22 s / 1.2 s | "The ocean is a vast and mysterious world…" |
| 1 | Text | Qwen2.5 0.5B | ✅ | 8.4 tok/s, first token 1.4 s (estimate 27.5) | 26 s / 1.7 s | ✓ |
| 2 | Text | Qwen2.5 1.5B | ✅ | 4.0 tok/s, first token 3.1 s (estimate 12.1) | 56 s / 3.4 s | ✓ |
| 0 | Speech-to-text | Whisper tiny | ✅ | 6.8× real time | 4.6 s / 0.8 s | "…ask not what your country can do…" |
| 1–2 | Speech-to-text | Whisper base | ✅ | 2.9× real time | 7.6 s / 1.2 s | ✓ |
| 0–4 | Text-to-speech | SpeechT5 | ✅ | 0.95× real time | 28 s / 1.9 s | 5 s of audio |
| 0–1 | Embeddings | all-MiniLM-L6-v2 | ✅ | 128 texts/s | 3.9 s / 0.2 s | ✓ |
| 2–4 | Embeddings | BGE small v1.5 | ✅ | 68 texts/s | 4.6 s / 0.3 s | ✓ |
| 0–4 | Image caption | ViT-GPT2 | ✅ | 1.6 s per image | 13 s / 2.0 s | "two cats laying on a bed with a remote" |
| 0–2 | Ask about an image | SmolVLM 256M | ❌ slow | 66 s per answer (budget 60 s) | 21 s / 1.2 s | "Cats." (correct) |
| 0–4 | Image classification | ViT base | ✅ | 0.5 s per image | 7.9 s / 0.6 s | "Egyptian cat, tabby…" |
| 0–4 | Object detection | DETR ResNet-50 | ❌ slow | 5.4 s per image (budget 5 s) | 7.8 s / 1.0 s | "remote, remote, couch, cat, cat" (correct) |
| 0–2 | Image upscaling | Swin2SR lightweight ×2 | ✅ | 54 s per 640×480 photo | 14 s / 9.0 s | 1280×960 |
| 0–2 | Video-to-text | ViT-GPT2 over frames | ✅ | 2.0 s per frame | 18 s / 3.2 s | ✓ |
| 3–4 | Everything on WebGPU | | ⏭ skipped | needs real GPU hardware | | |

**12 passed, 2 slower than budget (both with correct answers), 10 skipped (WebGPU).** The two slow ones are SmolVLM image Q&A on CPU, and DETR. DETR is within run-to-run noise of its budget: the first run measured 4.2 s.

### What the benchmarks changed

The first full run found real problems. All of them are fixed and covered by tests:

| Finding | Fix |
|---|---|
| Text-to-speech failed in every browser ("Missing the following inputs: speaker_embeddings…"). transformers.js 4.x no longer loads SpeechT5's processor in its pipeline, and drops its 1-D waveform. | SpeechT5 is driven directly with its HiFi-GAN vocoder. |
| Models over ~1 GB failed in private windows. Chromium keeps private-window storage in memory and refuses large files, with a "quota" error. | The WASM engine loads such a model without caching it, and `getResolvedConfig()` warns that it will download again next time. |
| YOLOS tiny took 10.5 s per image on CPU; DETR took 4.2 s. | DETR is the default detector on every tier (`yolos` remains a family). |
| Swin2SR classical ×2 took 240 s per photo on CPU. | Tier 2 in browsers uses the lightweight model (54 s). Node's native CPU runtime is 3–4× faster (16 / 56 / 67 s per photo for lightweight / classical / real-world ×4), so Node keeps its lineup. |
| SmolVLM 256M took 66 s per video frame on CPU. | Tier 2 in browsers uses the captioner for video (2 s per frame). |

### Known gaps

- **The speed estimator is about 2–3× too optimistic for WASM text** on this machine: it estimated 35 / 27.5 / 12.1 tok/s, and the measurements were 18.4 / 8.4 / 4.0. One machine is not enough to recalibrate it. Collect runs from real laptops and phones first.
- **Peak memory for text models reads 3.7–7.6 GB.** That includes WASM memory wllama reserves, not only what it uses, but it needs checking on real 4–8 GB devices before tier 2 is trusted there.
- **No GPU numbers yet.** Tiers 3–4, WebGPU text, Whisper small, SmolVLM 500M, Swin2SR ×4 and image generation need a run on real hardware (`pnpm bench:gpu`, or the self-hosted `gpu` job).
- **Chromium only.** Firefox and Safari have not been benchmarked.
- **Image Q&A on CPU is slow** (about 1 minute per answer with SmolVLM 256M). It works, but apps should show progress or prefer WebGPU devices.
