# Core Module — Standalone Usage

`@ultimate-ai-connector/core` is the platform-agnostic foundation of ultimate-ai-connector. It contains all shared types, interfaces, the model registry, smart routing logic, and the HTTP API engine — with **zero** platform-specific dependencies.

## When to Use Core Directly

Use `@ultimate-ai-connector/core` when you want to:

- **Build a custom engine** by extending `AbstractInferenceEngine`
- **Use cloud APIs** via the built-in `HttpApiEngine` (OpenAI, Anthropic, Gemini, Grok)
- **Browse the model registry** to display available models in your UI
- **Run smart routing logic** with a custom `DeviceProfile` for non-browser/non-Node environments
- **Import types only** for TypeScript projects that wrap ultimate-ai-connector

## Installation

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/core
```

No other ultimate-ai-connector packages are required.

---

## HttpApiEngine — Cloud APIs

The `HttpApiEngine` gives you a unified interface to call OpenAI, Anthropic, Gemini, and Grok APIs with both standard and streaming generation.

```typescript
import { HttpApiEngine } from '@ultimate-ai-connector/core';

const engine = new HttpApiEngine();

await engine.initialize({
    apiConfig: {
        provider: 'openai',     // 'openai' | 'anthropic' | 'gemini' | 'grok' | 'custom'
        apiKey: 'sk-...',
        modelName: 'gpt-4o-mini',
        // baseUrl: 'https://custom-api.example.com/v1'  // optional
    }
});

// Standard generation
const res = await engine.generate('Explain quantum computing.', {
    maxTokens: 200,
    temperature: 0.7
});
console.log(res.content);
console.log(res.latency);   // ms
console.log(res.engine);    // 'http-api'

// Streaming generation
for await (const token of engine.generateStream('Write a poem.', { maxTokens: 300 })) {
    process.stdout.write(token);
}

// Cleanup
await engine.dispose();
```

---

## Model Catalog

Inspect the curated models and which ones each tier tries (best first):

```typescript
import { DEFAULT_MODEL_CATALOG } from '@ultimate-ai-connector/core';

for (const [tier, ids] of Object.entries(DEFAULT_MODEL_CATALOG.tiers.browser)) {
    console.log(`Browser tier ${tier}: ${ids.join(' → ')}`);
}
DEFAULT_MODEL_CATALOG.models.forEach(model => {
    console.log(`${model.id}: ${model.parametersBillion}B, licence ${model.license}`);
});
```

See [Models & Catalog](./models.md) for hosting your own catalog.

---

## SmartRouter — Custom Routing

Use the `SmartRouter` directly with a custom `DeviceProfile` for non-standard environments (embedded devices, Electron apps, React Native, etc.):

```typescript
import { SmartRouter } from '@ultimate-ai-connector/core';
import type { DeviceProfile } from '@ultimate-ai-connector/core';

// Create a custom device profile
const profile: DeviceProfile = {
    memoryGB: 6,
    logicalCores: 4,
    capabilities: {
        hasWebGPU: false,
        hasWasmSIMD: true,
        hasSharedArrayBuffer: true
    }
};

const config = await SmartRouter.selectBestConfiguration(profile);
if (config) {
    console.log(`Tier: ${config.tier}`);
    console.log(`Model: ${config.model.name}`);
    console.log(`Engine: ${config.engine}`);
    console.log(`Context: ${config.maxContextWindow}`);
}

// Filter by family
const qwenConfig = await SmartRouter.selectBestConfiguration(profile, 'qwen');

// Force speed mode (RWKV)
const speedConfig = await SmartRouter.selectBestConfiguration(profile, undefined, true);
```

---

## Building Custom Engines

Extend `AbstractInferenceEngine` to create your own inference backend:

```typescript
import {
    AbstractInferenceEngine,
    InitializeOptions,
    GenerateOptions,
    GenerateResponse
} from '@ultimate-ai-connector/core';

class MyCustomEngine extends AbstractInferenceEngine {
    async initialize(options?: InitializeOptions): Promise<void> {
        // Load your model here
        this.initialized = true;
    }

    async generate(text: string, options: GenerateOptions): Promise<GenerateResponse> {
        if (!this.initialized) throw new Error('Not initialized');
        // Your inference logic
        return {
            content: 'Generated text...',
            latency: 42,
            engine: 'wasm'
        };
    }

    async *generateStream(text: string, options: GenerateOptions) {
        // Optional: streaming support
        yield 'Token 1';
        yield 'Token 2';
    }

    async dispose(): Promise<void> {
        this.initialized = false;
    }

    async clearCache(): Promise<void> {
        // Clear any cached data
    }
}
```

---

## Type Exports

All core types are exported for use in your TypeScript projects:

```typescript
import type {
    // Engine types
    Engine,
    Environment,
    ApiProvider,
    ApiConfig,

    // Options & Responses
    InitializeOptions,
    InitializeProgress,
    GenerateOptions,
    GenerateResponse,
    ResolvedConfig,

    // Device profiling
    DeviceProfile,
    EngineCapabilities,

    // Model registry
    ModelSpec,

    // Smart routing
    SmartConfig,

    // Abstract base class
    AbstractInferenceEngine,
} from '@ultimate-ai-connector/core';
```
