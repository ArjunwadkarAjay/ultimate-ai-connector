# @web-ai-connector/core

Platform-agnostic core of [web-ai-connector](https://github.com/ArjunwadkarAjay/web-ai-connector). It holds the engine that the platform packages extend (`SmartModeEngine`: text generation plus speech, vision and image tasks), the smart router, the curated model catalog (one model per device tier, with optional family lineups), the performance estimator and a cloud `HttpApiEngine` (OpenAI, Anthropic, Gemini, Grok, any OpenAI-compatible server).

Most apps should install `@web-ai-connector/browser` or `@web-ai-connector/node` instead. Those packages supply the device detector, the inference runtimes and transformers.js.

## Install

```bash
npm install @web-ai-connector/core
```

## Usage

```ts
import { SmartRouter, DEFAULT_MODEL_CATALOG } from '@web-ai-connector/core';

const plan = await SmartRouter.selectBestConfiguration(
  { memoryGB: 8, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } },
  { platform: 'node' },
);
console.log(plan?.catalogModel.id); // e.g. "qwen2.5-7b-instruct"
```

Models are loaded from a curated catalog pinned to Hugging Face commits. Each model has its own licence, which `getResolvedConfig().model.license` reports. See the [documentation](https://arjunwadkarajay.github.io/web-ai-connector/) for configuration, tiers and testing.

## License

MIT. Model weights are licensed separately by their authors.
