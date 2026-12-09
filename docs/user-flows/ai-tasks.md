# AI tasks (speech, vision, embeddings, images, video)

Each task has its own device-routed model, loaded the first time the app uses it.

Requirements for this domain: [EARS](../ears/ai-tasks.md).

## UC-TSK-1: Run a task on the device

| | |
|---|---|
| **Primary actor** | End user (through the developer's app) |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | An engine exists; the task is supported on this device. |
| **Minimal guarantees** | No unsupported task silently degrades; failures name the task and reason. |
| **Success guarantees** | The task result is returned; `getTaskConfig(task)` reports the model, device, precision, size and licence. |
| **Trigger** | The app calls a task method (`transcribe`, `speak`, `embed`, `rank`, `caption`, `ask`, `classify`, `detect`, `upscale`, `generateImage`, `describeVideo`) or `run(task, …)`. |

**Stakeholders and interests**

- **End user:** Transcribe, caption, upscale and so on, privately.
- **App developer:** One method per task, no extra installs, no language model download for tasks that do not need one.

**Main success scenario**

1. The engine looks up the task in the task catalog.
2. The task router picks device (WebGPU or WASM), precision and the tier's default model.
3. The engine downloads and caches the model on first use (transformers.js in browsers, ONNX Runtime in Node).
4. The engine decodes the input (audio, image, video frames).
5. The model runs and the engine returns the result in the task's shape (text, samples with `toWav()`, vectors, boxes, pixels…).

**Extensions**

- **2a.** The app chose a model with the `tasks` option (catalog id, Hugging Face repo, folder URL, local folder or object with details): that model is used.
- **4a.** Audio in a format the platform cannot decode (Node, non-WAV): the call fails and the docs say to convert with ffmpeg.
- **5a.** Large image upscale: the image is processed in tiles; a too-large input fails with the pixel limit and how to raise it.
- **5b.** `text-to-image` on a device below tier 3 or without WebGPU: not supported on-device; a cloud `apiConfig` can be given instead.

**Technology and data variations**

- Browser: transformers.js models in Cache Storage `ultimate-ai-connector/tasks`.
- Node: `~/.cache/ultimate-ai-connector/tasks`.

## UC-TSK-2: Find out what this device can do

| | |
|---|---|
| **Primary actor** | App developer |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | Subfunction |
| **Preconditions** | An engine exists. |
| **Minimal guarantees** | Nothing is downloaded. |
| **Success guarantees** | A per-task table: supported or not, model, device, download size, or the reason it is not supported. |
| **Trigger** | The app calls `getTaskSupport()` or `prepare(task, { dryRun: true })`. |

**Stakeholders and interests**

- **App developer:** Hide or explain features the device cannot run.
- **End user:** No failed downloads.

**Main success scenario**

1. The engine profiles the device once.
2. For each task, the task router evaluates its candidates.
3. The engine returns support, model, device and size, or a reason.
4. The app shows only supported features, or offers `prepare(task, { onProgress })` to download ahead of time.

**Extensions**

- **3a.** A task that no open model can do on-device (video or music generation): `supported: false` with the reason.
