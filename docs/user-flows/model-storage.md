# Model storage and privacy

Downloaded models are cached per site by default, can be shared across sites when opted in, and can be inspected and removed.

Requirements for this domain: [EARS](../ears/model-storage.md).

## UC-STO-1: Load a model again without downloading it

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | Subfunction |
| **Preconditions** | The model was downloaded before on this site (or, with sharing, by another site). |
| **Minimal guarantees** | Other sites learn nothing about cached models unless sharing is enabled. |
| **Success guarantees** | The model loads from cache; `getResolvedConfig().storage` reports what happened. |
| **Trigger** | The engine loads a model. |

**Stakeholders and interests**

- **End user:** Fast second load; no tracking across sites.
- **App developer:** Sensible defaults.

**Main success scenario**

1. The engine looks for the model in its own store (OPFS for wllama, Cache Storage for tasks and WebLLM, `~/.cache/ultimate-ai-connector` in Node).
2. It finds the model and loads it.
3. The engine asks for persistent storage where the browser decides silently (`persist: 'auto'`).
4. The engine reports `storage` in the resolved config.

**Extensions**

- **1a.** `sharing: 'shared'` or an origin list, and the browser supports Cross-Origin Storage: the engine looks up the file by SHA-256; a hit reuses another site's download.
- **1b.** Sharing requested but unsupported, or the engine is WebLLM: behaves as site-only, with a warning for WebLLM.
- **2a.** Not cached: download as in UC-TXT-1, then store (and share when enabled).
- **2b.** `cache: false`: download every time, store nothing.

## UC-STO-2: Inspect and remove stored models

| | |
|---|---|
| **Primary actor** | App developer |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | Models were cached by the library. |
| **Minimal guarantees** | Only the library's own stores are touched. |
| **Success guarantees** | Models are listed, deleted or cleared as requested. |
| **Trigger** | The app calls `ModelStorage.report()`, `delete(id)`, `clear()` or `requestPersistence()` (or `NodeModelStorage` in Node). |

**Stakeholders and interests**

- **App developer:** Give users control over disk use.
- **End user:** Free space; see what is stored.

**Main success scenario**

1. The app creates `ModelStorage`.
2. It calls `report()` to get models, bytes, quota, persistence and Cross-Origin Storage availability.
3. The user picks a model to remove.
4. The app calls `delete(id)` or `clear()`.

**Extensions**

- **4a.** A file shared through Cross-Origin Storage: it belongs to the browser and cannot be listed or deleted by the site.
