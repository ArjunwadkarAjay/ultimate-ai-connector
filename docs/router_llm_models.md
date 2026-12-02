# Smart Router Model Families

::: warning Historical design notes
These notes describe the earlier design, which picked models with a live Hugging Face search. The current behaviour is documented in [Tier System](./tiers.md) and [Models & Catalog](./models.md).
:::

ultimate-ai-connector ships with a curated model registry of SLMs that are all **strictly under 1 GB** in memory footprint. These models are automatically selected by the Smart Router based on the device's detected hardware tier.

## Registered Models

### Tier 0 — Ultra-Constrained (Budget: 0.45 GB)
*Linear RNN architectures for extreme memory constraints.*

| Model | Family | Params | Quant | Size | Memory | Context | Format |
|:------|:-------|:------:|:-----:|:----:|:------:|:-------:|:------:|
| Mamba 130M | mamba | 0.13B | Q4 | 0.15 GB | 0.25 GB | 2048 | GGUF |
| Mamba 370M | mamba | 0.37B | Q4 | 0.25 GB | 0.35 GB | 2048 | GGUF |
| RWKV v6 450M | rwkv | 0.45B | Q5 | 0.45 GB | 0.45 GB | 2048 | GGML |

### Tier 1 — Budget (Budget: 0.65 GB)
*Small but capable models for constrained environments.*

| Model | Family | Params | Quant | Size | Memory | Context | Formats |
|:------|:-------|:------:|:-----:|:----:|:------:|:-------:|:-------:|
| SmolLM2 360M | smollm | 0.36B | Q4 | 0.25 GB | 0.50 GB | 4096 | WebGPU, GGUF |
| Qwen 2.5 0.5B | qwen | 0.5B | Q4 | 0.35 GB | 0.55 GB | 4096 | WebGPU, GGUF |
| RWKV v6 1.5B (Q3) | rwkv | 1.5B | Q4 | 0.60 GB | 0.65 GB | 4096 | GGML |

### Tier 2 — Standard (Budget: 0.85 GB)
*Mainstream models with good quality/cost tradeoffs.*

| Model | Family | Params | Quant | Size | Memory | Context | Formats |
|:------|:-------|:------:|:-----:|:----:|:------:|:-------:|:-------:|
| Llama 3.2 1B | llama | 1.0B | Q4 | 0.77 GB | 0.70 GB | 4096 | WebGPU, GGUF |
| Qwen 2.5 1.5B (IQ3) | qwen | 1.5B | IQ3 | 0.80 GB | 0.75 GB | 4096 | WebGPU, GGUF |
| Gemma 2 2B (IQ2) | gemma | 2.0B | IQ2 | 0.90 GB | 0.80 GB | 4096 | WebGPU, GGUF |
| Gemma 4 E2B (IQ2) | gemma4 | 2.0B | IQ2 | 0.90 GB | 0.85 GB | 8192 | WebGPU, GGUF |

### Tier 3 — Capable (Budget: 0.95 GB)
*Larger models pushed to extreme quantization to fit under 1 GB.*

| Model | Family | Params | Quant | Size | Memory | Context | Formats |
|:------|:-------|:------:|:-----:|:----:|:------:|:-------:|:-------:|
| Llama 3.2 3B (IQ2) | llama | 3.0B | IQ2 | 0.98 GB | 0.90 GB | 8192 | WebGPU, GGUF |
| RWKV v6 3B (Q2) | rwkv | 3.0B | IQ2 | 0.99 GB | 0.91 GB | 4096 | GGML |
| Phi-3 Mini (IQ1) | phi | 3.8B | IQ1 | 0.95 GB | 0.92 GB | 4096 | WebGPU, GGUF |
| Gemma 4 E4B (IQ1) | gemma4 | 4.0B | IQ1 | 0.98 GB | 0.94 GB | 16384 | WebGPU, GGUF |

### Tier 4 — Power User (Budget: 1.0 GB)
*Foundation models aggressively quantized to IQ1 for sub-1GB operation.*

| Model | Family | Params | Quant | Size | Memory | Context | Formats |
|:------|:-------|:------:|:-----:|:----:|:------:|:-------:|:-------:|
| Mistral v0.3 7B (IQ1) | mistral | 7.0B | IQ1 | 1.00 GB | 0.97 GB | 8192 | WebGPU, GGUF |
| Llama 3 8B (IQ1) | llama | 8.0B | IQ1 | 1.00 GB | 1.0 GB | 8192 | WebGPU, GGUF |

---

## Model Family Overview

| Family | Architecture | Key Strength |
|--------|:---:|:---|
| **Mamba** | Linear RNN (SSM) | Ultra-low memory, O(1) KV cache |
| **RWKV** | Linear RNN | Fast CPU inference, flat memory scaling |
| **SmolLM** | Transformer | Optimized for edge/embedded devices |
| **Qwen** | Transformer | Best size-to-reasoning ratio |
| **Llama** | Transformer | Strong instruction following |
| **Gemma** | Transformer | Google's dense architecture |
| **Phi** | Transformer | Microsoft's logic-focused model |
| **Mistral** | Transformer | Strong foundation model |

## Smart Router Selection Logic

The Smart Router uses the detected device tier to build a Hugging Face search profile:

1. **Detect RAM** → Assign tier (0–4)
2. **Choose family** → Use the tier's default model, or the caller's `family` lineup (`tierModels` picks a model for a tier directly)
3. **Apply metrics** → Set parameter range, quantization target, maximum file size, and context window from the tier
4. **Search Hub** → Find public repositories for that family and reject gated/private repos
5. **Inspect GGUF files** → Keep files matching the tier limits and device compatibility
6. **Select candidate** → Prefer the closest quantization, preferred GGUF variant, and popular repository
7. **Pin download** → Use the repository's exact revision for the model URL
8. **Load** → Use WASM for browser GGUF models and the native GGUF path in Node

## Tier Search Profile

Each tier provides a compact `ModelSearchSpec`:

```typescript
interface ModelSearchSpec {
    family: string;
    minParametersBillion: number;
    maxParametersBillion: number;
    quantizationBits: number;
    maxModelSizeGB: number;
    contextWindow: number;
}
```
