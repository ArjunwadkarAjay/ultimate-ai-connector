# Example apps

The `apps/` folder of the [repository](https://github.com/ArjunwadkarAjay/ultimate-ai-connector) has runnable apps that use only the browser. They need no server and no cloud.

**Try them:** [arjunwadkarajay.github.io/ultimate-ai-connector/examples](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/)

| App | What it shows | Live |
|---|---|---|
| **Image upscaler** | 2× or 4× super-resolution of photos on the device: Swin2SR in a worker, input sized to the device, before/after slider, in 8 languages | [open](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/image-upscaler/) |
| **Voice to text** | Record or upload audio and transcribe it locally with Whisper or Moonshine, with translation and `.srt` subtitles, in 8 languages | [open](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/voice-to-text/) |
| **Playground** | Every feature: chat with saved chats and history, a sign-in page per connection, model, effort and context controls under the input, every engine, cloud and KV cache option in the sidebar, Studio (speech, vision, embeddings, image generation, upscaling), benchmarks, models on this device, themes, light and dark, 8 languages | [open](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/playground/) |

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

## Privacy in the apps

The apps keep nothing optional in the browser until the user agrees: a privacy notice asks once (the playground uses `<PrivacyNotice>` from `@ultimate-ai-connector/react`; the image upscaler and voice to text use the same notice from `apps/shared/prefs.ts`), and preferences and saved chats are written only after that (`allowsStorage('preferences')`, `allowsStorage('history')`). Models and sign-ins, which the apps need to work, are kept on the device and never sent anywhere. Chat history lives in IndexedDB and can be cleared from the History panel.

## Hosting your own copy

The links above work once GitHub Pages is enabled on the examples repository. [docs/hosting.md](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/blob/main/docs/hosting.md) in that repository covers:

- enabling Pages;
- the token the workflow needs while the library repos are private;
- how cross-origin isolation works on Pages;
- Netlify, Cloudflare and Vercel.
