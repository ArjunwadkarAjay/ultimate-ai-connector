# Model storage and privacy: requirements (EARS)

Use cases: [Model storage and privacy](../user-flows/model-storage.md).

| ID | Pattern | Requirement | Use case | Implemented in |
|---|---|---|---|---|
| STO-01 | Ubiquitous | The engine shall cache models for the current site only, unless the app sets `storage.sharing`. | UC-STO-1 | `StorageOptions.ts` |
| STO-02 | Optional feature | Where `storage.sharing` is `'shared'` or an origin list and the browser supports Cross-Origin Storage, the engine shall look up and store model files by SHA-256. | UC-STO-1 ext 1a | `CrossOriginStorage.ts` |
| STO-03 | Unwanted behaviour | If sharing is requested but Cross-Origin Storage is unavailable, then the engine shall behave as site-only. | UC-STO-1 ext 1b | `StorageOptions.ts`, `docs/storage.md` |
| STO-04 | Unwanted behaviour | If a file to share does not match its expected SHA-256, then the engine shall reject it. | UC-STO-1 ext 1a | `docs/storage.md#cross-origin-storage` |
| STO-05 | State-driven | While the engine is WebLLM, the engine shall keep models site-only and add a warning when sharing was requested. | UC-STO-1 ext 1b | `SmartModeEngine.ts`, `docs/storage.md` |
| STO-06 | Optional feature | Where `persist` is `'auto'`, the engine shall request persistent storage only in browsers that decide without prompting. | UC-STO-1 | `ModelStorage.ts` (`requestPersistence`) |
| STO-07 | Optional feature | Where `cache` is `false`, the engine shall store nothing and download on every load. | UC-STO-1 ext 2b | `StorageOptions.ts` |
| STO-08 | Unwanted behaviour | If a WASM model cannot be stored (storage full or a private window), then the engine shall load it into memory, set `storage.cached` to `false` and add a warning. | UC-TXT-1 ext 5a | `docs/storage.md#full-storage-and-private-windows` |
| STO-09 | Ubiquitous | `ModelStorage` and `NodeModelStorage` shall touch only the library's own stores. | UC-STO-2 | `ModelStorage.ts`, `NodeModelStorage.ts` |
| STO-10 | Event-driven | When the app calls `ModelStorage.report()`, it shall return the stored models, bytes, quota, persistence state and Cross-Origin Storage availability. | UC-STO-2 | `ModelStorage.ts` |
| STO-11 | Ubiquitous | The engine shall report the storage outcome (`sharing`, `persisted`, `crossOriginStorage`, `cached`) through `getResolvedConfig().storage`. | UC-STO-1 | `engine.ts` |
