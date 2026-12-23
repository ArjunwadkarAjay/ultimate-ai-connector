# @ultimate-ai-connector/core

Platform-agnostic core of [ultimate-ai-connector](https://github.com/ArjunwadkarAjay/ultimate-ai-connector). It holds the engine that the platform packages extend (`SmartModeEngine`: text generation plus speech, vision and image tasks), the smart router, the curated model catalog (one model per device tier, with optional family lineups), the performance estimator and a cloud `HttpApiEngine` (OpenAI, Anthropic, Gemini, Grok, any OpenAI-compatible server).

Most apps should install `@ultimate-ai-connector/browser` or `@ultimate-ai-connector/node` instead. Those packages supply the device detector, the inference runtimes and transformers.js.

## Install

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/core
```

## Usage

```ts
import { SmartRouter, DEFAULT_MODEL_CATALOG } from '@ultimate-ai-connector/core';

const plan = await SmartRouter.selectBestConfiguration(
  { memoryGB: 8, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } },
  { platform: 'node' },
);
console.log(plan?.catalogModel.id); // e.g. "qwen2.5-7b-instruct"
```

Models are loaded from a curated catalog pinned to Hugging Face commits. Each model has its own licence, which `getResolvedConfig().model.license` reports. See the [documentation](https://arjunwadkarajay.github.io/ultimate-ai-connector/) for configuration, tiers and testing.

## License

Apache-2.0. Model weights are licensed separately by their authors.
