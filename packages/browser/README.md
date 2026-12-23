# @ultimate-ai-connector/browser

In-browser AI for [ultimate-ai-connector](https://github.com/ArjunwadkarAjay/ultimate-ai-connector), in **one engine**. Text generation runs on WebGPU (WebLLM), WASM (wllama, runs anywhere) or the built-in Chrome/Edge model. Speech, vision, embeddings, upscaling and image generation run through transformers.js. Each task gets a model chosen for the device.

## Install

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
```

## Usage

```ts
import { BrowserEngine } from '@ultimate-ai-connector/browser';

const ai = new BrowserEngine({ onProgress: p => console.log(p.task ?? 'text', p.text) });

const { content } = await ai.generate('Explain WebGPU in one sentence.'); // loads a text model on first use
const { text } = await ai.transcribe(audioBlob);                         // loads a speech model on first use
const photo2x = await ai.upscale(imageFile);
await ai.run('object-detection', imageFile);                              // any task by name
```

Each task downloads its model only when it is first used (or with `ai.prepare(task)`), and transformers.js itself loads as a separate chunk. A page that only chats never fetches it.

Choose models with `family: 'llama'` (one model per tier from that family), `tierModels: { 4: '<model>' }` (your pick for a tier) or `tasks: { 'speech-to-text': { family: 'moonshine' } }`.

Serve your app with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` to enable multi-threaded WASM.

Models are loaded from a curated catalog pinned to Hugging Face commits. Each model has its own licence, which `getResolvedConfig().model.license` reports. See the [documentation](https://arjunwadkarajay.github.io/ultimate-ai-connector/) for configuration, tiers and testing.

## License

Apache-2.0. Model weights are licensed separately by their authors.

## Your user's key, or their own agent

```ts
new BrowserEngine({ forceEngine: 'http-api', apiConfig: { provider: 'anthropic', apiKey: userKey, modelName: 'claude-sonnet-4-5' } });
new BrowserEngine({ forceEngine: 'acp', agent: { name: 'opencode', pairingCode } }); // after `npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin <your site>`
```

`findLocalBridge()` tells you whether the user's bridge is running and which agents it offers. `fallback: ['acp', 'http-api', 'device']` tries backends in order. See [Local agents & BYOK](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/docs/agents.md).
