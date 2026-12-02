# Smart Router Logic & SLM Resource Management

::: warning Historical design notes
These notes describe the earlier design, which picked models with a live Hugging Face search. The current behaviour is documented in [Tier System](./tiers.md) and [Models & Catalog](./models.md).
:::

This document outlines the architectural logic for the Smart Router that dynamically selects Small Language Models (SLMs) and provides technical guidelines on resource allocation to prevent system crashes or UI hangs.

---

## Part 1: Smart Router Logic Based on Hardware Specs

The Smart Router dynamically assesses available hardware resources before loading a model into memory. This prevents Out-Of-Memory (OOM) exceptions and system lockups.

### 1. The Profiling Mechanism

Before initializing an inference engine, the router performs a hardware check:

- **Total RAM**: Physical memory via `navigator.deviceMemory` (Browser) or `os.totalmem()` (Node.js)
- **Usable memory**: A platform-specific budget (75% in Browser, 60% in Node) used by the common tier selector
- **Logical Cores**: CPU core count via `navigator.hardwareConcurrency` or `os.cpus().length`
- **WebGPU Support**: Whether the GPU acceleration API is available
- **WASM SIMD**: Whether vectorized WASM operations are supported
- **SharedArrayBuffer**: Whether multi-threaded WASM is possible
- **GPU Memory Bandwidth**: Estimated from WebGPU `adapter.info.description` via a built-in lookup table (NVIDIA, AMD, Apple, Intel)
- **System RAM Bandwidth**: Heuristic estimate based on total memory (LPDDR4 ~15 GB/s, DDR4 ~30 GB/s, DDR5 ~50 GB/s)
- **WebGPU Buffer Limits**: `maxStorageBufferBindingSize` and adapter features; WebGPU does not expose total VRAM directly

### 2. Shared Tier Search Bounds

Both platforms use one tier table after their detectors normalize usable memory. Each tier supplies one default model (from the catalog), a context limit and memory bounds. `family` swaps in another family's lineup, and `tierModels` names a model for a tier, without changing those bounds.

| Tier | Max Usable Memory | Default Family | Parameter Range | Quantization | Max GGUF | Context |
|:---:|:---:|:---|:---:|:---:|:---:|:---:|
| 0 | 3 GB | Mamba | 0.1–0.5B | Q4 | 0.45 GB | 2048 |
| 1 | 4.5 GB | Qwen | 0.3–1.5B | Q4 | 0.65 GB | 4096 |
| 2 | 6 GB | Qwen | 0.5–2B | Q4 | 0.85 GB | 4096 |
| 3 | 12 GB | Llama | 2–4.5B | Q2 | 0.95 GB | 8192 |
| 4 | >12 GB | Llama | 4–8B | Q1 | 1 GB | 8192 |

Browser smart routing prefers a compatible prebuilt WebLLM/MLC record on WebGPU, passing the Hugging Face model URL and matching model library to WebLLM. If none fits, it falls back to GGUF through Wllama/WASM. Node uses the same tier profile, resolves GGUF, and loads it through `node-llama-cpp` as `node-native`.

---

## Part 2: Browser Performance Estimation (BrowserPerformanceEstimator)

After tier assignment, the browser checks the WebLLM MLC catalog and estimates compatibility for WebGPU. If no MLC record fits, Hugging Face GGUF discovery is used and compatibility is estimated for WASM. Node uses the same GGUF discovery and native CPU estimate.

### 1. Compatibility Formula ("Can it run?")

Browsers face stricter sandboxing limits than native apps. The estimator checks whether a model will OOM the browser tab.

#### With GPU (WebGPU)

```
VRAM Required ≈ [ (Params × quantBits / 8) + (Context × KV_Cache_per_Token) ] × 1.2 Safety
```

Where:
- `Params` = model parameter count (e.g., 1B = 1,000,000,000)
- `quantBits` = quantization bits (from `ModelSpec.quantizationBits`: 4, 3, 2, or 1)
- `KV_Cache_per_Token` = 512 bytes per billion params per token (simplified heuristic)
- `1.2` = safety overhead to prevent GPU memory pressure

**Three checks are performed:**
1. `VRAM Required ≤ available VRAM` (or total RAM for unified memory)
2. `VRAM Required ≤ browser tab memory limit` (4 GB WASM 32-bit cap)
3. `Model file size ≤ maxStorageBufferBindingSize` (WebGPU shader buffer limit)

#### Without GPU (WASM / CPU)

```
RAM Required ≈ Model Size (GB) + Browser/OS Overhead (2.5 GB)
```

**Two checks are performed:**
1. `RAM Required ≤ total system RAM`
2. `Model file size ≤ browser tab memory limit` (4 GB)

### 2. Speed Formula ("How fast?")

#### With GPU (WebGPU)

```
Tokens/Sec ≈ (GPU Memory Bandwidth GB/s) / Model Size (GB) × 0.75
```

The `0.75` efficiency factor reflects WebGPU's command-translation overhead vs native apps (LM Studio). WebGPU translates web-page GPU calls through an extra API layer.

#### Without GPU (WASM / CPU)

```
Tokens/Sec ≈ (RAM Bandwidth GB/s) / Model Size (GB) × 0.45
```

The `0.45` efficiency factor reflects that WebAssembly is roughly half the speed of native C++ (`llama.cpp`). Typical result: **3–8 tokens/sec** for a 7B model on CPU.

### 3. Efficiency Comparison

| Feature | With GPU (WebGPU) | Without GPU (CPU/Wasm) |
|---|---|---|
| **Limiter** | VRAM Bandwidth | System RAM Bandwidth |
| **Efficiency** | ~75% of native speed | ~45% of native speed |
| **Top Barrier** | Browser tab memory limits | High CPU/Thread usage |

### 4. GPU Bandwidth Lookup

The estimator ships with a built-in lookup table mapping known GPU names to their memory bandwidth:

| GPU Family | Example | Bandwidth (GB/s) |
|---|---|---:|
| NVIDIA RTX 40 | RTX 4090 | 1008 |
| NVIDIA RTX 30 | RTX 3080 | 760 |
| AMD RX 7000 | RX 7900 XTX | 960 |
| Apple M4 | M4 Max | 546 |
| Apple M2 | M2 Pro | 200 |
| Intel | Iris Xe | 50 |
| **Default** | Unknown GPU | **200** |

### 5. Selection Pipeline

The full selection pipeline with performance estimation:

1. **Assign Tier** → Based on detected device memory
2. **Choose Family** → Use the tier's default model, or an explicit `family` lineup / `tierModels` entry
3. **Build Search Bounds** → Set parameter range, quantization target, max GGUF size, and context from the tier
4. **Discover on Hugging Face** → Search public repositories for compatible GGUF artifacts
5. **Check Compatibility** → Estimate the discovered file against the selected device profile
6. **Select Artifact** → Prefer quantization closeness, GGUF variant quality, and repository popularity
7. **Pin Revision** → Download from a revision-specific Hub URL

---

## Part 3: Technical Limits for Websites & Web SLMs

When running SLMs directly on a website (via WebAssembly/WASM or WebGPU), you are subject to the browser's strict memory sandbox.

### 1. Browser Memory Limits

Browsers do not give web pages unlimited access to RAM.

- **WebAssembly (WASM) 32-bit Limit:** WASM memory is hard-capped at **2 GB** (sometimes **4 GB**), depending on the browser.
- **Practical Safe Limit:** Maximum resource for an SLM should be **~1 GB total**, including:
    - Model weights (e.g., ~900 MB for IQ1 7B)
    - WASM runtime overhead (~100 MB)
    - KV Cache (grows with prompt size)
- **Rule of Thumb:** If a model's total footprint exceeds 1 GB, do not run it in the browser on mobile devices.

### 2. The Main Thread and the "Hang" Effect

Why does the website UI freeze when generating text?

- **The Cause:** JavaScript is single-threaded. If model inference runs on the main UI thread, the browser cannot paint frames or register clicks.
- **The Solution:** The SLM engine **must** be isolated in a **Web Worker**. ultimate-ai-connector's browser engines do this automatically via the `WorkerMessenger` system.
- **WebGPU:** GPU-accelerated inference offloads matrix math to the GPU, but the CPU still coordinates. Heavy GPU usage can cause OS-level compositing lag.

### 3. KV Cache and Context Management

As conversations grow longer, the KV Cache grows:

- Standard Transformers: KV Cache grows linearly with context length, attention memory grows quadratically.
- **RWKV/Mamba:** KV Cache is O(1) — constant memory regardless of context length. This is why they are preferred for Tier 0.
- **Prevention:** ultimate-ai-connector clamps context windows per tier to prevent KV Cache explosion:
    1. Tier 0: 2048 tokens max
    2. Tier 1–2: 4096 tokens max
    3. Tier 3–4: 8192 tokens max

### Summary of Best Practices for Web SLMs

1. **Strict Size Cap:** All models in the registry are ≤ 1 GB
2. **Web Workers:** Never run inference on the UI thread
3. **Context Clamping:** Hard limit prompt length per tier
4. **WebGPU over WASM:** WebGPU is exponentially faster and handles memory better
5. **Linear RNNs for Constrained Envs:** Mamba/RWKV for flat memory profiles
6. **Performance Estimation:** Use `BrowserPerformanceEstimator.assess()` to pre-check compatibility and expected speed before loading a model
