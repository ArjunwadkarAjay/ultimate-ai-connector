# Example apps

The `apps/` folder of the [repository](https://github.com/ArjunwadkarAjay/ultimate-ai-connector) has runnable apps that use only the browser. They need no server and no cloud.

**Try them:** [arjunwadkarajay.github.io/ultimate-ai-connector/examples](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/)

| App | What it shows | Live |
|---|---|---|
| **Image upscaler** | 2× or 4× super-resolution of photos on the device: Swin2SR in a worker, input sized to the device, before/after slider | [open](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/image-upscaler/) |
| **Voice to text** | Record or upload audio and transcribe it locally with Whisper or Moonshine, with translation and `.srt` subtitles | [open](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/voice-to-text/) |
| **Playground** | Every feature: chat with routing details, Studio (speech, vision, embeddings, image generation, upscaling), benchmarks, model storage | [open](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/playground/) |

## The core of each app

```ts
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
const ai = new UltimateAIConnector({ onProgress });   // one engine; each task loads its own model on first use

// image-upscaler/src/worker.ts
const { width, height, data } = await ai.upscale(imageData, { onProgress: (done, total) => … }); // Swin2SR sized for the device

// voice-to-text/src/worker.ts
const { text, chunks } = await ai.transcribe(samples, { timestamps: true, language: 'hindi' });
```

To see what a device would load without downloading anything, call `ai.prepare(task, { dryRun: true })`. Both apps use this to show "This device: …" before the first run. Neither app ever downloads a language model, because only the task it uses is loaded.

## Hosting your own copy

The links above work once GitHub Pages is enabled on the examples repository. [docs/hosting.md](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/docs/hosting.md) in that repository covers:

- enabling Pages;
- the token the workflow needs while the library repos are private;
- how cross-origin isolation works on Pages;
- Netlify, Cloudflare and Vercel.
