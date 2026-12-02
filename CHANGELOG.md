# Changelog

All notable changes to this project are documented here. Each published package also has its own `CHANGELOG.md`, generated from the changesets when it is released.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] — first release (0.1.0-beta)

One repository, five npm packages: `@ultimate-ai-connector/core`, `@ultimate-ai-connector/browser`, `@ultimate-ai-connector/node`, `@ultimate-ai-connector/bridge` and the entry package `ultimate-ai-connector`.

### Runs AI on the device, with your key, or with your agent
- **On-device text:** WebGPU (WebLLM), WASM (wllama) and the built-in browser model in browsers; llama.cpp in Node (CPU, CUDA, Metal, Vulkan), container-aware.
- **Smart router:** profiles memory, GPU, storage, connection, battery and mobile, then picks the model. One model per tier, with per-family lineups (`family`) and your own model per tier (`tierModels`). A pinned catalog (commit SHA + sha256), verified downloads, and a `dryRun` that shows the choice without downloading.
- **One engine for every task:** `transcribe`, `speak`, `embed`, `rank`, `caption`, `ask`, `classify`, `detect`, `upscale`, `generateImage`, `describeVideo`, and `run(task, …)`. Each task loads its own model on first use. Bring your own task model from a Hugging Face repo, a folder URL, a local folder, or an object with its details.
- **Bring your own key:** Anthropic, OpenAI, Gemini, Grok, and any OpenAI- or Anthropic-compatible server, through the same API, with clear errors when a provider blocks browser requests.
- **The user's own agent:** OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi or any [Agent Client Protocol](https://agentclientprotocol.com) agent, directly in Node or through `npx @ultimate-ai-connector/bridge` from a web app (loopback only, origin allowlist, pairing code, sandbox folder). `ultimate-ai-connector-acp` serves this project as an ACP agent to editors.
- **Fallbacks:** `fallback: ['acp', 'http-api', 'device']` tries backends in order and says why it moved on.

### Storage and privacy
- Models are cached for the site only by default. Optional sharing across sites with Cross-Origin Storage, persistence requests, a storage manager, and a graceful load without caching when storage is full or in a private window.

### Image upscaling
- `image-upscale` task: ×2 / ×4 super-resolution (Swin2SR), tiled so large photos fit in memory.

### Tests and benchmarks
- A device matrix drives unit tests, real-Chromium tests and real-Docker tests. Per-tier benchmarks run real models in a real browser against budgets. See `docs/benchmarks.md` for the first results.

### Fixed along the way
- SpeechT5 text-to-speech failed with transformers.js 4.x; it is now driven directly with its vocoder.
- SmolLM2 135M (the smallest fallback model) could not download because its repository did not exist; every catalog URL is now verified.
- Browsers reporting more than 8 GB of memory were placed in tier 4 without a GPU.
- CPU-only tiers use models measured to be fast enough on a CPU (object detection, upscaling, video).
