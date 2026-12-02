---
home: true
heroText: ultimate-ai-connector
tagline: Universal AI Connector. One API for on-device models, your own API key and the AI agent on your computer, in the browser and in Node.js.
actionText: Get Started →
actionLink: /getting-started
features:
  - title: On the device, private
    details: Models run in the browser (WebGPU and WASM) or in Node.js (llama.cpp). Nothing leaves the device, and the models are cached for your site only.
  - title: Fits every device
    details: The router profiles memory, GPU, storage and connection, then picks the model for that device. Five tiers, one model each, with families and your own models per tier.
  - title: Bring your own key
    details: Anthropic, OpenAI, Gemini, Grok or any OpenAI- or Anthropic-compatible server, through the same API.
  - title: The user's own agent
    details: OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI or Pi on the user's computer, through the open Agent Client Protocol. One command for the web app to reach it.
  - title: Every task, one engine
    details: Text, speech to text, text to speech, embeddings, image Q&A, detection, upscaling, image generation and video to text. Each loads its own model on first use.
  - title: Tested on real devices
    details: A device matrix runs as unit tests, in real Chromium and in real Docker containers, plus per-tier benchmarks with real models.
---

## Three ways to answer, one API

- **On the device**: models chosen for the user's hardware (WebGPU, WASM, llama.cpp).
- **The user's own key**: Anthropic, OpenAI or any compatible server ([BYOK](./configuration.md#bring-your-own-key-byok)).
- **The user's own agent**: OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI or Pi on their computer, through the open Agent Client Protocol ([local agents](./agents.md)).

## Quick Example

```typescript
import { BrowserEngine } from '@ultimate-ai-connector/browser';

const ai = new BrowserEngine({
    family: 'llama',            // the Llama lineup: one model per device tier
    tierModels: {
        4: 'https://example.com/my-power-llama.gguf',    // your model on tier-4 devices
    },
});

// One engine for every task; each loads a model sized for this device on first use.
const result = await ai.generate('Explain quantum entanglement.');
const { text } = await ai.transcribe(audioBlob);
const sharper = await ai.upscale(photo);
console.log(result.content, text, sharper.width);
```

## Core Standalone

Use `@ultimate-ai-connector/core` for types, model registry, and the HTTP API engine — without any browser or Node.js dependencies:

```typescript
import { HttpApiEngine } from '@ultimate-ai-connector/core';

const api = new HttpApiEngine();
await api.initialize({
    apiConfig: { provider: 'openai', apiKey: 'sk-...', modelName: 'gpt-4o-mini' }
});

const res = await api.generate('Hello!', { maxTokens: 100 });
console.log(res.content);
```
