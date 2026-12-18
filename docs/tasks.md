# Speech, Vision, Search & Image Generation

The same engine that generates text also runs speech, vision, embeddings, upscaling and image generation. There is nothing extra to install: `@ultimate-ai-connector/browser` and `@ultimate-ai-connector/node` include transformers.js, and they load it only when a task is first used.

```ts
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk'; // BrowserEngine in browsers, NodeEngine in Node

const ai = new UltimateAIConnector();
const { text } = await ai.transcribe(audioBlob);
const answer = await ai.ask(photo, 'What is in this picture?');
const sharper = await ai.upscale(photo);
await ai.run('object-detection', photo);   // any task by name, same arguments as the method
```

Each task has its own model, chosen for the device from the task catalog and loaded the first time you call it. Text and task models load independently, so an app that only transcribes never downloads a language model.

## What can this device do?

```ts
const support = await ai.getTaskSupport();
// { 'speech-to-text': { supported: true, modelName: 'Whisper Base', device: 'wasm', downloadMB: 80 },
//   'text-to-image': { supported: false, reason: 'image generation needs WebGPU and at least a tier-3 device …' },
//   'text-to-video': { supported: false, reason: 'No open video-generation model is small enough …' }, … }

const plan = await ai.prepare('speech-to-text', { dryRun: true }); // the model it would use; nothing downloaded
await ai.prepare('speech-to-text', { onProgress });                // or download and load it now
ai.getTaskConfig('speech-to-text');                               // model, device, precision, size, licence, candidates
```

The playground's **Studio** tab shows this table live, with a working panel for every task.

## Tasks

| Task | Method | Browser default (tier 0 → 4) | Node default |
|---|---|---|---|
| Text generation | `generate(prompt)`, `generateStream(prompt)` | SmolLM2 360M → Phi-3.5 mini ([tiers](./tiers.md)) | SmolLM2 360M → Llama 3.1 8B |
| Speech → text | `transcribe(audio, { language, translate, timestamps })` | Whisper tiny → base → small (WebGPU) | Whisper tiny → base → small |
| Text → speech | `speak(text) → { samples, toWav(), toBlob() }` | SpeechT5 | SpeechT5 |
| Embeddings | `embed(texts)`, `rank(query, docs)` | MiniLM → BGE small | same |
| Image caption | `caption(image)` | ViT-GPT2 | same |
| Ask about an image | `ask(images, question)` | SmolVLM 256M → 500M | same |
| Classify image | `classify(image)` | ViT base | same |
| Detect objects | `detect(image)` | YOLOS tiny → DETR | same |
| Upscale image | `upscale(image, { tileSize, onProgress }) → { width, height, data, toBlob() }` | Swin2SR lightweight ×2 → classical ×2 → real-world ×4 (WebGPU) | same |
| Generate image | `generateImage(prompt)` | Janus-Pro 1B on WebGPU (tier 3+, experimental) | cloud only (`apiConfig`) |
| Video → text | `describeVideo(video, { frames })` | captioner → SmolVLM over sampled frames | pass frames extracted with ffmpeg |
| Video / music generation | — | not possible on-device | not possible on-device |

`run(task, ...args)` accepts every name in the first column's catalog form: `'text-generation'`, `'speech-to-text'`, `'text-to-speech'`, `'embeddings'`, `'image-to-text'`, `'image-text-to-text'`, `'image-classification'`, `'object-detection'`, `'image-upscale'`, `'text-to-image'`, `'video-to-text'`.

Audio input: Float32Array (16kHz mono), `{ samples, sampleRate }`, WAV bytes, a Blob/File, or a URL. Browsers also decode MP3/OGG/WebM. In Node, convert other formats to WAV with ffmpeg.

Image input: a URL, a file path (Node), a Blob/File, a canvas, an `<img>`, or ImageData.

## Choosing models

Each task has **one default model per device tier**. Choose differently per task with the `tasks` option:

```ts
const ai = new UltimateAIConnector({
    tasks: {
        'speech-to-text': { family: 'moonshine' },                                    // a family lineup from the catalog
        embeddings: { tierModels: { 0: 'all-minilm-l6-v2', 4: 'multilingual-e5-small' } }, // your pick per tier
        'image-text-to-text': { model: 'hf:HuggingFaceTB/SmolVLM2-2.2B-Instruct@<commit>' }, // one model everywhere
        'image-upscale': { model: 'swin2sr-realworld-x4', device: 'webgpu', dtype: 'fp16' },
    },
});
```

| Task | Families |
|---|---|
| Speech → text | `whisper` (default), `moonshine` (English, fast) |
| Embeddings | `minilm`, `bge`, `e5` (multilingual) |
| Detect objects | `yolos`, `detr` |

- `model` takes a catalog id (`'whisper-small'`) or **any Hugging Face repo with transformers.js ONNX weights** (`'onnx-community/whisper-large-v3-turbo'`, or `'hf:owner/repo@<commit>'` to pin it). A model you choose is always honoured. If it may not fit, `getTaskConfig(task).warnings` says why.
- `tierModels` chooses per tier, with the same kinds of values. Tiers you leave out keep the lineup's choice.
- `family` uses that family's lineup. If the family has no model that fits the device, the default lineup is used and a warning says so.

## Bring your own model

As with text models, the model can live anywhere, and you can describe it so routing and loading are exact. Pass an object with a `source` and any details you know:

```ts
const ai = new UltimateAIConnector({
    tasks: {
        // A folder on any static host or CDN, laid out like a Hugging Face repo (config.json, onnx/…)
        'speech-to-text': {
            model: {
                source: 'https://cdn.example.com/models/whisper-hindi/',
                name: 'Whisper Hindi (fine-tuned)',
                sizeMB: 150,           // download at the CPU precision: used for the memory and storage check
                gpuSizeMB: 300,        // at the WebGPU precision (default: sizeMB × 2)
                license: 'mit',        // shown in getTaskConfig().model.license
                languages: 'multilingual',
                dtypes: { wasm: 'q4', webgpu: 'fp16', webgpuNoF16: 'fp32', cpu: 'q8' },
                preferGpu: true,
            },
        },
        // A local folder: a path in Node, or a same-origin path in the browser ('/models/my-embedder')
        embeddings: { model: { source: './models/my-embedder', pipelineTask: 'feature-extraction', defaults: { queryPrefix: 'query: ' } } },
        // A catalog model with your own settings: the details override the catalog entry
        'object-detection': { model: { source: 'detr-resnet-50', dtypes: { wasm: 'q4' } } },
        // A different source per tier
        'image-text-to-text': { tierModels: { 0: 'smolvlm-256m', 4: { source: 'hf:HuggingFaceTB/SmolVLM2-2.2B-Instruct@<commit>', sizeMB: 2200 } } },
    },
});
```

| Field | Meaning |
|---|---|
| `source` | **Required.** A catalog id, a Hugging Face repo (`owner/name`, `hf:owner/name@rev`, or a pasted Hub link), a folder URL, or a local folder. Point at the folder, not at a single `.onnx` file. |
| `name`, `id` | Display name and id in `getTaskConfig()`. |
| `sizeMB`, `gpuSizeMB` | Download size per precision, for the fit check (default 200 MB for unknown models). |
| `license`, `languages` | Reported back, so your app can show them. |
| `dtypes` | Precision per device: `webgpu`, `webgpuNoF16`, `wasm`, `cpu`. A string, or one per file (`{ encoder_model: 'fp32', decoder_model_merged: 'q4' }`). |
| `pipelineTask`, `runtime` | How to run it: a transformers.js pipeline name, or `'vlm'` / `'janus'`. Guessed from the task when left out. |
| `preferGpu`, `requiresWebGPU` | Device choice in browsers. |
| `defaults` | Model options: `pooling`, `queryPrefix`, `documentPrefix` (embeddings), `speakerEmbeddings` (TTS, a URL or Float32Array), `scale` (upscaling: `2` or `4`; set it for your own upscaler). |

Models you bring are loaded exactly from where you say: `mirrorOrg` only rewrites catalog models. Hosting options can be set for the whole engine or per task: `mirrorOrg` (your Hugging Face org), `hubBaseUrl` (a self-hosted Hub mirror), `localModelPath` with `allowRemoteModels: false` (fully offline), `storage` (see [Storage](./storage.md)), and `cacheDir` (Node; engine-wide `taskCacheDir`).

A hosted catalog (`catalogUrl`) can also carry a `tasks` section with your own task models, tiers and families. If it has none, or it is invalid, the bundled task catalog is used.

## Speed on a CPU

Measured in Chromium on a 4-core CPU without a GPU (see [Benchmarks](./benchmarks.md#latest-results)):

- Whisper tiny transcribes 6.8× faster than real time, and Whisper base 2.9×.
- Captions take 1.6 s per image, classification 0.5 s, and detection about 5 s.
- Embeddings run at 70–130 sentences/s. SpeechT5 speaks at about real time.
- Upscaling a 640×480 photo ×2 takes about 54 s.
- Asking SmolVLM about an image takes about a minute per answer, so show progress, or prefer WebGPU devices for it.

## How the device and precision are chosen

- **Browser**: heavy models (Whisper small, SmolVLM, Janus) use WebGPU when it is available. Light ones (embeddings, detection) stay on WASM, which starts faster. GPUs without `shader-f16` get fp32 / q4 builds.
- **Phones**: these models run on the CPU (WASM) even when the phone has WebGPU, because ONNX Runtime's WebGPU backend is not reliable on phone GPUs yet (kernels fail to build, the GPU is lost when the tab goes to the background). Pass `device: 'webgpu'` in the task's options to try the GPU anyway. Image generation still needs WebGPU.
- **WebGPU fails**: when a model fails on WebGPU, while loading or while running, the engine loads it on the CPU and runs it again; `getTaskConfig(task).warnings` says so. If the CPU run fails too, the error gives both reasons. ONNX Runtime is shared by every model in a page or worker, so after such a failure a fresh worker (or page) starts it clean: the example apps start their worker again and retry on the CPU by themselves.
- **Node**: CPU (`onnxruntime-node`) at q8.
- A task model may use 60% of usable memory by default (`memoryShare`), leaving room for your app and an LLM. Free browser storage and the per-tab memory limit are checked too.
- If the tier's model doesn't fit, the next lower tier's model is tried, then the task's smaller models.

## Image upscaling

`ai.upscale(image)` runs Swin2SR super-resolution. Large images are split into overlapping tiles and stitched back without seams, so memory use stays flat whatever the image size. Inputs over `maxInputPixels` (4 MP by default) are rejected, so size large photos down first. The [image upscaler example](./examples.md) shows a per-device budget.

```ts
const result = await ai.upscale(file, { onProgress: (done, total) => console.log(`${done}/${total} tiles`) });
img.src = URL.createObjectURL(await result.toBlob());
```

## Image generation

On-device generation uses Janus-Pro 1B on WebGPU (about a 1.5GB download, tier 3+). It is experimental: expect tens of seconds per 384×384 image on a mid-range GPU. Elsewhere, configure an OpenAI-compatible Images API, or use `prefer: 'cloud'`:

```ts
const ai = new UltimateAIConnector({
    tasks: { 'text-to-image': { apiConfig: { provider: 'openai', apiKey, modelName: 'gpt-image-1' } } },
});
const image = await ai.generateImage('a lighthouse at dawn, watercolour');
```

With the cloud fallback, prompts leave the device. `getTaskConfig('text-to-image').warnings` says so.

## Advanced: the task engines themselves

`ai.task('speech-to-text')` returns the underlying engine (created but not loaded), for example to call `initialize()` and `dispose()` on one task's model only. `createTaskEngine(task, options)` from `@ultimate-ai-connector/core` builds one without the main engine. You then pass `transformers: () => import('@huggingface/transformers')` yourself.

## Licences

Default picks are MIT, Apache-2.0, or the DeepSeek model licence (Janus; commercial use allowed with use restrictions). Supertonic TTS is selectable with `model: 'supertonic-tts'` but is not in any lineup until you have reviewed its licence.
