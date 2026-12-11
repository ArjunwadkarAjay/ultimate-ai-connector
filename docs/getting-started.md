# Getting Started

ultimate-ai-connector is a universal inference bridge for Small Language Models (SLMs). It automatically handles device profiling, model selection, and engine orchestration so you can run SLMs anywhere — Browser, Node.js, or via cloud APIs.

## Installation

```bash
# Using npm
npm install @ultimate-ai-connector/sdk

# Or install specific packages
npm install @ultimate-ai-connector/core          # Platform-agnostic (types, SmartRouter, HttpApiEngine)
npm install @ultimate-ai-connector/browser       # Browser engines (WebGPU, WASM)
npm install @ultimate-ai-connector/node          # Node.js engines (llama.cpp, RWKV)
```

## Basic Usage (Browser)

The SDK uses a "Smart Mode" by default which profiles your device and selects the best model. All configuration is done via objects — no environment variables required.

```typescript
import { BrowserEngine } from '@ultimate-ai-connector/browser';

// 1. Create the engine (one engine for text, speech, vision and images)
const ai = new BrowserEngine({
    family: 'llama',                // Optional: the Llama lineup, one model per tier
    prioritizeSpeed: false,         // Optional: true always uses the tier-0 model
    onProgress: info => console.log(`Loading ${info.task ?? 'text model'}: ${Math.round(info.progress * 100)}%`),
});

// 2. Use it: the first call downloads and loads a model that fits this device
const response = await ai.generate('What is a neural network?');
console.log(response.content);

// 3. Other tasks work on the same object, each with its own model
const { text } = await ai.transcribe(audioBlob);
const objects = await ai.detect(photo);

// 4. View exactly what the router chose
const config = ai.getResolvedConfig();
console.log(`Routed to: ${config.model.name} via ${config.engine}`);
console.log(`Estimated Speed: ${config.performance.estimatedTokensPerSec} tok/s`);
```

## Basic Usage (Node.js)

On the server, ultimate-ai-connector profiles total RAM to select the optimal tier while avoiding OOM crashes.

```typescript
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({
    prioritizeSpeed: true, // always the tier-0 model, for the highest throughput
});

await ai.initialize(); // optional: load at startup instead of on the first request

const result = await ai.generate('Write a haiku about servers.');
console.log(result.content);
const ranked = await ai.rank('refund policy', documents); // embeddings, on the CPU
```

## Plan before downloading

```typescript
await ai.initialize({ dryRun: true });                              // text: tier, model, engine
const speech = await ai.prepare('speech-to-text', { dryRun: true }); // a task: model, device, download size
```

## Standalone Core Usage

If you only need types, the model registry, smart routing logic, or the HTTP API engine — use `@ultimate-ai-connector/core` directly. It has zero platform-specific dependencies.

```typescript
import { HttpApiEngine, DEFAULT_MODEL_CATALOG } from '@ultimate-ai-connector/core';

// Use cloud APIs with the same unified interface
const api = new HttpApiEngine();
await api.initialize({
    apiConfig: {
        provider: 'openai',
        apiKey: 'sk-...',
        modelName: 'gpt-4o-mini'
    }
});

const res = await api.generate('Hello!', { maxTokens: 100 });
console.log(res.content);

// Inspect the curated model catalog
DEFAULT_MODEL_CATALOG.models.forEach(model => {
    console.log(`${model.name} (${model.parametersBillion}B, ${model.license})`);
});
```

See the [Core Standalone Guide](./core-standalone.md) for more details.

## Next Steps

- Learn about [Configuration](./configuration.md) and per-tier overrides.
- Explore the [Tier System](./tiers.md) and how devices are profiled.
- See the [API Reference](./api-reference.md) for full method details.
- Use the [Core Standalone](./core-standalone.md) module for any app type.
