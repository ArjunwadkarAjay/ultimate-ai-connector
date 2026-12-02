# Models & Catalog

ultimate-ai-connector loads models from a **curated catalog** ([`packages/core/catalog/models.json`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/packages/core/catalog/models.json)), not from a live search. That gives you:

- **Deterministic**: the same device gets the same model for a given release.
- **Supply-chain safety**: every GGUF is pinned to a Hugging Face commit and its sha256. The Node downloader rejects files that do not match, and interrupted downloads are never cached.
- **Licence clarity**: every entry records its licence, and a test fails if a non-commercial licence is added.

## Bundled models

| Model | Params | Licence | GGUF (CPU) | WebLLM (WebGPU) |
|---|---:|---|---|---|
| SmolLM2 135M Instruct | 0.14B | Apache-2.0 | Q8_0, ~145 MB | ✓ |
| SmolLM2 360M Instruct | 0.36B | Apache-2.0 | Q8_0, ~386 MB | ✓ |
| Qwen2.5 0.5B Instruct | 0.5B | Apache-2.0 | Q4_K_M, ~491 MB | ✓ |
| Llama 3.2 1B Instruct | 1.2B | Llama 3.2 Community | Q4_K_M, ~808 MB | ✓ |
| SmolLM2 1.7B Instruct | 1.7B | Apache-2.0 | Q4_K_M, ~1.06 GB | ✓ |
| Qwen2.5 1.5B Instruct | 1.5B | Apache-2.0 | Q4_K_M, ~1.12 GB | ✓ |
| Llama 3.2 3B Instruct | 3.2B | Llama 3.2 Community | Q4_K_M, ~2.0 GB | ✓ |
| Phi-3.5 mini Instruct | 3.8B | MIT | Q4_K_M, ~2.4 GB | ✓ |
| Qwen2.5 7B Instruct | 7.6B | Apache-2.0 | Q4_K_M, ~4.7 GB | ✓ |
| Llama 3.1 8B Instruct | 8.0B | Llama 3.1 Community | Q4_K_M, ~4.9 GB | ✓ |

Qwen2.5 **3B** is deliberately excluded: it uses the Qwen Research licence, which does not allow commercial use.

**Your users are bound by each model's licence.** Llama models require "Built with Llama" attribution and have an acceptable-use policy. Apache-2.0 and MIT models only require keeping the licence notice. Show `getResolvedConfig().model.license` in your app's about or credits page.

## One model per tier, and families

`models.json` gives every device tier **one** default model per platform:

```json
"tiers": {
  "browser": { "0": "smollm2-360m-instruct", "1": "qwen2.5-0.5b-instruct", "2": "qwen2.5-1.5b-instruct", "3": "llama-3.2-3b-instruct", "4": "phi-3.5-mini-instruct" },
  "node":    { "0": "smollm2-360m-instruct", "1": "qwen2.5-1.5b-instruct", "2": "llama-3.2-3b-instruct", "3": "qwen2.5-7b-instruct",   "4": "llama-3.1-8b-instruct" }
},
"families": {
  "browser": {
    "smollm": { "0": "smollm2-360m-instruct", "2": "smollm2-1.7b-instruct" },
    "qwen":   { "0": "qwen2.5-0.5b-instruct", "2": "qwen2.5-1.5b-instruct" },
    "llama":  { "1": "llama-3.2-1b-instruct", "3": "llama-3.2-3b-instruct" },
    "phi":    { "4": "phi-3.5-mini-instruct" }
  },
  "node": { … }
}
```

- **Default**: the device's tier model. If it doesn't fit (memory, free storage, Save-Data), the next lower tier's model is tried, then the catalog's smaller models.
- **A family**: `family: 'llama'` uses that family's lineup. A tier left out of a family uses the family's nearest lower tier. When the family has nothing at or below the device's tier (for example `phi` on a phone), the default lineup is used and `getResolvedConfig().warnings` explains it.
- **Your own model per tier**: `tierModels` maps tiers to anything `model` accepts. Tiers you leave out keep the lineup:

```typescript
new BrowserEngine({ family: 'qwen' });
new BrowserEngine({ tierModels: { 0: 'smollm2-135m-instruct', 4: 'bartowski/Qwen2.5-7B-Instruct-GGUF' } });
new NodeEngine({ family: 'llama', tierModels: { 4: 'hf:owner/repo@<commit>:model-Q5_K_M.gguf' } }); // tierModels wins on its tier
```

Speech, vision and image tasks have the same shape under `tasks.tiers` and `tasks.families` (for example `whisper` / `moonshine`). See [Speech, Vision & Image Generation](./tasks.md#choosing-models).

## Pinning (required before a release)

```bash
pnpm catalog:pin        # resolve each GGUF to its current commit SHA + sha256 + exact size (needs network)
pnpm catalog:check      # verify the generated TypeScript matches models.json
pnpm release:check      # fails if anything is still unpinned
```

The release workflow runs `release:check`, so an unpinned catalog can never be published.

## Hosting the models in your own Hugging Face org

To make sure downloads only ever come from accounts you control:

1. **Mirror** each repository into your org, keeping the same repository name: for example `Qwen/Qwen2.5-0.5B-Instruct-GGUF` becomes `<your-org>/Qwen2.5-0.5B-Instruct-GGUF`. Keep the original `LICENSE` and model card (required by the Llama licence, and good practice for the others).
2. **Pin against your mirror**: `MIRROR_ORG=<your-org> pnpm catalog:pin`
3. **Point the engines at it**:

```typescript
const ai = new BrowserEngine({ mirrorOrg: '<your-org>' });
```

4. **Optionally host the catalog itself**, so you can update model choices without an npm release. Upload `models.json` to a repo in your org and set:

```typescript
const ai = new NodeEngine({
    catalogUrl: 'https://huggingface.co/<your-org>/catalog/resolve/main/models.json',
    mirrorOrg: '<your-org>',
});
```

A remote catalog is validated before use. If it is unreachable or invalid, the engine falls back to the bundled catalog and adds a warning.

The WebGPU path loads WebLLM's prebuilt MLC builds (published by `mlc-ai`). To serve those from your org as well, pass a full `webllmModel` record whose `model` and `model_lib` URLs point at your mirror.

## Adding a model

1. Add an entry to `packages/core/catalog/models.json` (GGUF is required; MLC is optional). Make it a tier's default (`tiers`) or add it to a family lineup (`families`): one model id per tier.
2. `pnpm catalog:pin && pnpm catalog:generate`
3. Update the expectations in `tests/fixtures/device-matrix.ts` if routing changes, then run `pnpm test`.

## Using your own model

The `model` option accepts any model, and is always honoured (with a warning if it may not fit):

```typescript
new BrowserEngine({ model: 'bartowski/Llama-3.2-3B-Instruct-GGUF' });           // repo: the best GGUF for this device is picked
new NodeEngine({ model: 'hf:Qwen/Qwen2.5-7B-Instruct-GGUF@<commit>:qwen2.5-7b-instruct-q5_k_m.gguf' }); // exact file at a commit
new NodeEngine({ model: 'Qwen/Qwen2.5-7B-Instruct-GGUF@<commit>' });              // same without the hf: prefix
new BrowserEngine({ model: 'https://huggingface.co/owner/repo/blob/main/m.gguf' }); // pasted Hub links work
new NodeEngine({ model: './models/my-finetune.gguf' });                          // local file
new BrowserEngine({ model: 'https://cdn.example.com/model.gguf' });              // any URL
new BrowserEngine({ model: 'Llama-3.2-1B-Instruct-q4f16_1-MLC' });               // WebLLM build (WebGPU)
new BrowserEngine({ model: 'qwen2.5-0.5b-instruct' });                           // a catalog entry, regardless of tier
```

For a repo without a file, ultimate-ai-connector lists the repo's GGUF files, pins the URL to the current commit, skips split shards and vision projectors, and picks Q4_K_M (or the nearest quantisation) that fits the device. Private and gated repos are refused; download those yourself and pass a local path. In Node, add `modelSha256` to verify a URL download.

The older options still work: `modelUrl`, `modelUrls` (now `tierModels`), `preferredFamily` (now `family`) and `webllmModelId` / `webllmModel`.

Speech, vision and other task models take the same kind of `model` option. They also accept folder URLs, local folders and an object with the model's details (size, licence, precision, pipeline). See [Bring your own model](./tasks.md#bring-your-own-model).

## Supported formats

| Format | Where | Engine |
|---|---|---|
| GGUF (llama.cpp) | Browser (WASM) and Node | wllama / node-llama-cpp |
| MLC (WebLLM) | Browser (WebGPU) | @mlc-ai/web-llm |
| Built-in browser model | Chrome/Edge with on-device AI | `forceEngine: 'native'` |
| Cloud APIs (your key) | Anywhere | `forceEngine: 'http-api'` |
| ACP agents (OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi…) | Node directly; browsers via the bridge | `forceEngine: 'acp'` ([agents](./agents.md)) |

Raw safetensors and PyTorch checkpoints cannot run in a browser directly. Convert them to GGUF (llama.cpp's `convert_hf_to_gguf.py`) or MLC first. Vision, speech and embedding models run as ONNX through transformers.js ([tasks](./tasks.md)).
