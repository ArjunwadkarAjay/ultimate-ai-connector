# @ultimate-ai-connector/sdk

Run AI models locally, in the browser or in Node.js, with **one engine**: text generation, speech-to-text, text-to-speech, embeddings, image captioning and Q&A, classification, detection, upscaling, image generation and video description. ultimate-ai-connector profiles the device and picks a model for each task that fits it.

Install the entry package plus **one** platform package, so you download only what your platform needs:

```bash
# web apps (WebGPU + WASM)
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
# servers (llama.cpp; also Bun and Deno)
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/node
```

```ts
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';

const ai = new UltimateAIConnector();
console.log((await ai.generate('Hello!')).content);   // loads the text model on first use
console.log((await ai.transcribe(audioBlob)).text);    // loads a speech model on first use
const sharper = await ai.upscale(photo);              // or: ai.run('image-upscale', photo)
```

Each task loads its own model the first time it is used, so an app that only transcribes never downloads a language model.

Edge runtimes (Cloudflare Workers, Vercel Edge) are not supported and fail with a clear error. Use `@ultimate-ai-connector/core` there for the platform-independent parts.

Apache-2.0. Model weights are licensed separately by their authors.
