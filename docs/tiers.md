# Tier System

ultimate-ai-connector sorts every device into a tier from 0 to 4. Each tier has an ordered list of models in the [model catalog](./models.md). The router tries them best-first and loads the first one that fits the device's memory.

Browsers and Node have **different rules**, because a browser tab and a server process have very different memory models.

## Browser tiers

Browsers expose very little hardware information. `navigator.deviceMemory` is rounded and **capped at 8**, and Safari and Firefox do not expose it at all (ultimate-ai-connector assumes 4 GB). Memory alone can therefore only reach tier 2; WebGPU decides tiers 3 and 4.

| Tier | Device | Rule | First choice (fallbacks follow) | Engine |
|:---:|---|---|---|---|
| 0 | Low-end phone | `deviceMemory` ≤ 2 | SmolLM2 360M | WASM / WebGPU |
| 1 | Budget laptop, Safari, Firefox | `deviceMemory` = 4 | Qwen2.5 0.5B | WASM / WebGPU |
| 2 | Desktop without WebGPU | `deviceMemory` = 8, no WebGPU | Qwen2.5 1.5B | WASM |
| 3 | Laptop with integrated GPU | 8 GB + WebGPU | Llama 3.2 3B | WebGPU |
| 4 | Gaming PC, Apple Pro/Max | 8 GB + WebGPU with ≥ 400 GB/s bandwidth or ≥ 8 GB VRAM | Phi-3.5 mini | WebGPU |

If WebGPU is present but cannot fit any model (for example a 64 MB storage-buffer limit), the router treats the device as CPU-only and uses WASM. If a WebGPU model fails to load at runtime, the engine falls back to the same model family's GGUF on WASM, unless you forced `forceEngine: 'webgpu'`.

## Node tiers

Node reads the **container memory limit** (cgroup v1/v2 via `process.constrainedMemory()`), not the host's RAM, and the CPU quota from `docker --cpus`. It plans with 70% of that limit.

| Tier | Memory limit | First choice (fallbacks follow) |
|:---:|---|---|
| 0 | ≤ ~1.4 GB | SmolLM2 360M (SmolLM2 135M at 512 MB) |
| 1 | ≤ ~2.9 GB | Qwen2.5 1.5B |
| 2 | ≤ ~5.7 GB | Llama 3.2 3B |
| 3 | ≤ ~11.4 GB | Qwen2.5 7B (Phi-3.5 mini at 6 GB) |
| 4 | larger | Llama 3.1 8B |

You can override detection with `ULTIMATE_AI_CONNECTOR_MEMORY_GB` and `ULTIMATE_AI_CONNECTOR_CPUS`.

The exact expectations for every device class are in [`tests/fixtures/device-matrix.ts`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/tests/fixtures/device-matrix.ts). Unit, container and browser tests all check against it; see [Testing](./testing.md).

## Signals the browser router uses

| Signal | Source | Effect |
|---|---|---|
| Memory | `navigator.deviceMemory` (hidden in Safari/Firefox: 4GB assumed, `profileOverrides.memoryGB` to correct) | base tier |
| GPU | WebGPU adapter info, else the WebGL renderer, matched against a GPU database (bandwidth, VRAM) | tier 3 vs 4, speed estimate |
| Software adapter | `isFallbackAdapter`, SwiftShader/llvmpipe/WARP names | WebGPU ignored |
| `shader-f16` | WebGPU features | f16 WebLLM build, otherwise the f32 build |
| Phone / tablet | Client Hints `mobile`, user agent, iPadOS touch points | tier capped at 2; tab memory limit 2.5GB (Android) / 1.5GB (iOS) |
| Cross-origin isolation | `crossOriginIsolated` | WASM threads; single-threaded speed estimate without it |
| Free storage | `navigator.storage.estimate()` | models that cannot be cached are skipped (hard limit) |
| Save-Data / slow network | `navigator.connection` | download cap 0.3–1GB (soft) |
| Battery | `navigator.getBattery()` | one tier lower below 20% when not charging |
| Speed | estimated tokens/s | models below `minTokensPerSecond` (default 4) are skipped (soft) |

Hard limits always apply. Soft limits are dropped (with a warning) when nothing else fits. Tune them with `routing: { maxTier, minTokensPerSecond, maxDownloadGB, respectDataSaver, respectBattery }`.

`getResolvedConfig().routing` explains the decision:

```json
{ "reasons": ["6.0GB usable memory → tier 2", "WebGPU (Intel Iris Xe Graphics, ~60GB/s) → tier 3"],
  "candidates": [{ "id": "llama-3.2-3b-instruct", "engine": "webgpu", "accepted": true, "rejectedBecause": [] }, …] }
```

## How a model is chosen

1. **Profile** the device (detector per platform).
2. **Pick a tier** using the rules above (`prioritizeSpeed: true` always uses tier 0).
3. **List candidates**: the tier's one model, then each lower tier's model, then the catalog's smaller models. With `family`, that family's lineup comes first and the default lineup after it. With `tierModels[tier]`, your model is the only candidate.
4. **Check fit**: each candidate is checked with the performance estimator (weights + KV cache + runtime overhead against available memory, WebGPU limits, and the 4 GB tab limit for WASM).
5. **Load** the first candidate that fits. If none fits, the smallest is used and a warning is added to `getResolvedConfig().warnings`.

## Plan without downloading (`dryRun`)

```typescript
const ai = new BrowserEngine();
await ai.initialize({ dryRun: true });
const plan = ai.getResolvedConfig();
console.log(plan.tierName, plan.model.id, plan.engine, plan.warnings);
```

`dryRun` is what the container and browser test suites use to prove routing on each device class.

## Choosing the model per tier

```typescript
const ai = new BrowserEngine({
    tierModels: {
        0: 'smollm2-135m-instruct',                          // a catalog model
        2: 'https://mycdn.example.com/custom-model.gguf',     // a URL (GGUF, loaded via WASM in the browser)
        4: 'bartowski/Qwen2.5-7B-Instruct-GGUF',              // a Hugging Face repo: best GGUF for the device
    },
});
```

The router still profiles the device and picks the tier. On a tier you listed, it loads your model instead of the lineup's (`getResolvedConfig().urlSource` is `'tier-override'`). Other tiers keep the lineup. To use a different family's lineup on every tier, pass `family: 'llama'`. See [Models & Catalog](./models.md#one-model-per-tier-and-families).

## Performance estimates

```typescript
const config = ai.getResolvedConfig();
config.performance.estimatedTokensPerSec;     // bandwidth-based estimate
config.performance.computePath;               // 'webgpu' | 'wasm-cpu' | 'native-cpu'
config.performance.effectiveMemoryRequiredGB; // weights + KV cache + overhead
config.performance.compatibilityPassed;       // false only when the smallest model was forced
```

The estimate is bandwidth ÷ model size × an efficiency factor (WebGPU 0.75, WASM 0.45, native 0.85). GPU bandwidth comes from a lookup of known adapters; unknown GPUs assume 200 GB/s. Treat it as an order-of-magnitude guide, not a benchmark.
