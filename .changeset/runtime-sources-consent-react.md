---
"@ultimate-ai-connector/core": minor
"@ultimate-ai-connector/browser": minor
"@ultimate-ai-connector/node": minor
"@ultimate-ai-connector/react": minor
"@ultimate-ai-connector/bridge-client": minor
"@ultimate-ai-connector/bridge": minor
"@ultimate-ai-connector/sdk": minor
---

Switch where AI runs at any time with `ai.use(source)` (device, browser AI, key, account, agent) and follow it with `ai.getState()` / `ai.subscribe()`. Ask before model downloads with `downloadPolicy: 'ask'` (or `'never'`), `onDownloadRequest`, `approveDownload()` and `declineDownload()`; models already on the device never ask. Keep several accounts per provider (`addAccount`, `listAccounts`, `switchAccount`, `removeAccount`); sign-ins saved by earlier versions move over automatically. `detectSources()` lists what the user can use without downloading anything. New package `@ultimate-ai-connector/react`: `AIProvider`, `useAIState`, `useChat`, `useTask`, `useAccounts`, `useSources`, `useLocalBridge`, and `SourcePicker`, `ApiKeyForm`, `AccountSwitcher`, `AgentConnect`, `ModelStatus`, `DownloadConsent` and `ChatWindow` (the chat always asks before downloading).
