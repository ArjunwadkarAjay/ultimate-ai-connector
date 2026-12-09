# On-device text generation

The smart router profiles the device, picks a model from the pinned catalog that fits, downloads it and answers prompts locally.

Requirements for this domain: [EARS](../ears/on-device-text.md).

## UC-TXT-1: Answer a prompt with a model that fits the device

| | |
|---|---|
| **Primary actor** | End user (through the developer's app) |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal (sea level) |
| **Preconditions** | The app created an engine (`new UltimateAIConnector()` or a platform engine) with no `forceEngine`. |
| **Minimal guarantees** | Nothing is loaded that fails integrity checks; every model choice and fallback is recorded in `getResolvedConfig()`. |
| **Success guarantees** | The answer is generated on the device; `getResolvedConfig()` reports tier, model, licence, engine and routing reasons. |
| **Trigger** | The app calls `generate()` or `generateStream()` (no `initialize()` needed). |

**Stakeholders and interests**

- **End user:** A useful answer quickly, without sending data off the device.
- **App developer:** No per-device configuration; a predictable model choice they can show.
- **Project maintainers:** Only licence-checked, pinned models are loaded.

**Main success scenario**

1. The engine profiles the device: memory, CPU cores, GPU/WebGPU limits, storage, network, battery, mobile, cross-origin isolation (browser) or the container memory limit and CPU quota (Node).
2. The smart router picks a tier (0–4) using the platform's rules.
3. The router lists candidates: the tier's model, then each lower tier's model, then smaller catalog models.
4. The performance estimator checks each candidate against memory, WebGPU limits and soft limits; the router accepts the first that fits.
5. The engine downloads the model (verifying size and sha256 in Node) and caches it for the site.
6. The engine loads the model on the chosen backend (WebGPU, WASM, built-in browser model, or llama.cpp).
7. The engine streams the answer to the app.
8. The app shows the answer and, optionally, the resolved config.

**Extensions**

- **2a.** Phone or tablet: the tier is capped at 2.
- **2b.** Battery below 20% and not charging: one tier lower.
- **4a.** No candidate passes soft limits: soft limits are dropped and a warning is added.
- **4b.** Nothing fits even then: the smallest model is used and a warning is added.
- **4c.** WebGPU present but unable to fit any model: the device is treated as CPU-only (WASM).
- **5a.** Storage is full or the window is private: the model is loaded into memory without caching; `storage.cached` is `false`.
- **5b.** Downloaded file fails the sha256 check (Node): the file is deleted and initialization fails.
- **6a.** A WebGPU model fails to load at runtime: the same family's GGUF is loaded on WASM, unless `forceEngine: 'webgpu'` was set.
- **7a.** The app aborts (`signal`): generation stops.

**Technology and data variations**

- Browser: WebLLM (WebGPU), wllama (WASM, GGUF), built-in browser model providers.
- Node: llama.cpp (CPU, CUDA, Metal, Vulkan) with GGUF.
- Model choice can be steered with `family`, `tierModels`, `model` or `routing` options.

## UC-TXT-2: See which model would load, without downloading

| | |
|---|---|
| **Primary actor** | App developer |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | Subfunction |
| **Preconditions** | An engine exists. |
| **Minimal guarantees** | No model bytes are downloaded. |
| **Success guarantees** | `getResolvedConfig()` holds the tier, model, engine, warnings and routing candidates. |
| **Trigger** | The developer calls `initialize({ dryRun: true })`. |

**Stakeholders and interests**

- **App developer:** Know download size and model before spending the user's bandwidth.
- **End user:** No surprise downloads.

**Main success scenario**

1. The engine profiles the device.
2. The router picks the tier and evaluates candidates exactly as in UC-TXT-1.
3. The engine stores the decision without downloading or loading.
4. The developer reads `getResolvedConfig()` and decides whether to proceed.

**Extensions**

- **3a.** The developer passed `profileOverrides`: the decision uses the overridden values (used by the test suites).

## UC-TXT-3: Fall back to another backend when the preferred one cannot start

| | |
|---|---|
| **Primary actor** | App developer |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | Subfunction |
| **Preconditions** | The engine was created with `forceEngine` and a `fallback` list (e.g. `['http-api', 'device']`). |
| **Minimal guarantees** | Every failed backend is recorded with its reason. |
| **Success guarantees** | One backend is initialized and `warnings` starts with "Fell back to …". |
| **Trigger** | The first prompt or `initialize()` call. |

**Stakeholders and interests**

- **App developer:** The app keeps working when the agent or key is unavailable.
- **End user:** Gets an answer and can see where it came from.

**Main success scenario**

1. The engine tries the requested backend.
2. It fails (for example, the bridge is not running).
3. The engine tries the next backend in the list.
4. That backend starts; the engine records the fallback in `warnings`.
5. The prompt is answered by that backend.

**Extensions**

- **3a.** Every backend fails: the engine throws "No backend could be started" listing each failure.
