# @ultimate-ai-connector/bridge-client

## 0.1.0-beta.3

### Minor Changes

- 4284959: Switch where AI runs at any time with `ai.use(source)` (device, browser AI, key, account, agent) and follow it with `ai.getState()` / `ai.subscribe()`. Ask before model downloads with `downloadPolicy: 'ask'` (or `'never'`), `onDownloadRequest`, `approveDownload()` and `declineDownload()`; models already on the device never ask. Keep several accounts per provider (`addAccount`, `listAccounts`, `switchAccount`, `removeAccount`); sign-ins saved by earlier versions move over automatically. `detectSources()` lists what the user can use without downloading anything. New package `@ultimate-ai-connector/react`: `AIProvider`, `useAIState`, `useChat`, `useTask`, `useAccounts`, `useSources`, `useLocalBridge`, and `SourcePicker`, `ApiKeyForm`, `AccountSwitcher`, `AgentConnect`, `ModelStatus`, `DownloadConsent` and `ChatWindow` (the chat always asks before downloading).

### Patch Changes

- e395592: First release under the name ultimate-ai-connector: one API for on-device models, your own API key, and the AI agent already on your computer (via ACP and `npx @ultimate-ai-connector/bridge`).
