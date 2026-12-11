# Model Storage & Privacy

Downloaded models are cached so they load instantly next time. **By default every model stays private to your site.** Sharing across sites is opt-in.

## Options

Every engine takes the same `storage` option:

```ts
new BrowserEngine({ storage: { sharing: 'site-only' } }); // default; applies to the text model and every task model
```

| Option | Values | Default | Effect |
|---|---|---|---|
| `sharing` | `'site-only'` | ✅ | Normal per-site browser storage. Nothing is read from or written to Cross-Origin Storage, so other sites can neither reuse your models nor detect them. |
| | `'shared'` | | Also store and look up models in [Cross-Origin Storage](#cross-origin-storage) where the browser supports it, so any site can reuse the same download. |
| | `{ origins: ['https://docs.example.com'] }` | | **Experimental.** Share only with these origins (your own is always added). Passed to the browser as Cross-Origin Storage `origins`. |
| `persist` | `'auto'` / `true` / `false` | `'auto'` | Ask the browser not to evict models when space is low (`navigator.storage.persist()`). `'auto'` asks where browsers decide silently (Chromium, Safari) and skips Firefox, which would show a permission prompt. |
| `cache` | `true` / `false` | `true` | `false` re-downloads on every load and stores nothing (implies site-only). |

`getResolvedConfig().storage` reports what happened, e.g. `{ sharing: 'site-only', persisted: true, crossOriginStorage: 'off' }`. The `crossOriginStorage` value is one of `hit` (reused another site's download), `stored`, `unavailable` (browser lacks the API), `no-hash` (file hash unknown), `unsupported-engine`, `off` or `not-applicable` (Node).

## Where models are kept

| Engine | Browser store | Can be shared? |
|---|---|---|
| WASM chat models (wllama) | Origin Private File System, `/cache` | ✅ with `sharing` (by the file's SHA-256) |
| Speech / vision / embeddings (transformers.js) | Cache Storage `ultimate-ai-connector/tasks` | ✅ with `sharing` (large LFS weight files; small config files stay local) |
| WebGPU chat models (WebLLM) | Cache Storage `webllm/*` | ❌ WebLLM has no Cross-Origin Storage support yet; always site-only, and a warning says so |
| Built-in browser model | Managed by the browser | Shared by the browser itself |
| Node | `~/.cache/ultimate-ai-connector/models` (`ULTIMATE_AI_CONNECTOR_CACHE_DIR`) and `~/.cache/ultimate-ai-connector/tasks` (`ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR`) | n/a |

## Managing stored models

```ts
import { ModelStorage } from '@ultimate-ai-connector/sdk'; // or @ultimate-ai-connector/core

const storage = new ModelStorage();
const report = await storage.report();  // models, bytes, quota, persisted, crossOriginStorageAvailable
await storage.delete('qwen2.5-1.5b-instruct'); // catalog id, repo or URL from report.models
await storage.clear();                  // all ultimate-ai-connector models on this site
await storage.requestPersistence(true);
```

`ModelStorage` only touches ultimate-ai-connector's own stores; your app's other caches and files are left alone. In Node, `NodeModelStorage` from `@ultimate-ai-connector/node` offers `list()`, `delete(id)` and `clear()` for the cache folders.

The playground's **System** tab has a Storage panel with the same functions and a site-only/shared switch.

## Cross-Origin Storage

[Cross-Origin Storage](https://wicg.github.io/cross-origin-storage/) is a WICG proposal, experimental in Chrome since November 2026 (also available through an extension). It stores large files by content hash so different sites can reuse one download. Things to know before enabling `sharing`:

- **Privacy:** other sites can learn whether a user already has a file. That is why the default is `'site-only'`.
- **Integrity:** files are addressed by SHA-256. ultimate-ai-connector uses the catalog's pinned hash, or the hash Hugging Face publishes for LFS files, and re-hashes downloads up to 512MB before sharing them. Mismatches are rejected.
- **Ownership:** shared files belong to the browser. Sites cannot list or delete them (the proposal has no API for that), so `ModelStorage` only reports this site's copies.
- **Allowlists** (`{ origins: [...] }`) follow the proposal's `origins` parameter. Treat them as experimental until browsers document the behaviour.
- **Fallback:** where the API is missing, `'shared'` quietly behaves like `'site-only'`.

## Full storage and private windows

If a model can't be stored, the WASM engine loads it straight into memory instead of failing. This happens when the site's storage is full, or in a private or Incognito window, where Chromium keeps storage in memory and refuses files over about 1 GB. `getResolvedConfig().storage.cached` is then `false`, and a warning says the model will download again next time. The [benchmarks](./benchmarks.md#what-the-benchmarks-changed) found this case.
