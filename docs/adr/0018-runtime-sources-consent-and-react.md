# ADR-0018: Switch source at runtime, ask before downloads, several accounts, React components

- **Status:** Proposed
- **Date:** 2026-12-14
- **Commit:** see the pull request from `dev`

## Context

Every way to reach a model worked, but apps had to build the same things around them:

- **Switching:** once `initialize()` succeeded, the engine kept its backend. Changing from the device model to a key, an account or an agent meant `dispose()` and a new engine, and wiring the UI to the new object.
- **State:** progress came through one constructor callback, sign-in through an exception and errors through rejected promises. Every UI rebuilt its own status model (the playground had about 1,200 lines of it).
- **Consent:** the first `generate()` downloaded 0.2–4 GB without asking. Chat apps in particular need to ask first.
- **Accounts:** sign-ins were saved as `credential:<provider>`, one account per provider.
- **React:** no hooks or components (TODO item 7).

## Decision

- **`ai.use(source)`** switches text generation between `device`, `browser`, `key`, `account` and `agent` on the same object. It maps the source onto the existing options (`forceEngine`, `apiConfig`, `account`, `agent`) layered over the constructor's, releases the old text backend and keeps task models. An explicit choice turns the fallback chain off unless `use(source, { fallback })` asks for one. `forceEngine` keeps working.
- **One observable state.** `getState()` / `subscribe()` report `idle | loading | needs-consent | needs-sign-in | ready | error`, plus progress, the pending download, the account and per-task state. `useSyncExternalStore` reads it directly.
- **Download policy.** `downloadPolicy: 'auto' | 'ask' | 'never'` (default `'auto'`, so existing apps behave the same). `'ask'` uses `onDownloadRequest` when given, otherwise it enters `needs-consent` and waits for `approveDownload()` / `declineDownload()`. It never asks for a model already on the device (browser model stores, Node model folder) or a local file. A declined download is final: the fallback chain does not quietly download or send prompts elsewhere instead. `setDownloadPolicy()` lets one screen (a chat) ask without changing the engine's options.
- **Several accounts per provider.** `AccountManager` keeps an index (`accounts:<provider>`), one credential per account (`credential:<provider>:<id>`) and the app registration (`registration:<provider>`). A sign-in with the same identity updates that account; `addAccount` adds another. The single sign-in saved by earlier versions is moved into the index the first time it is read.
- **`detectSources()`** reports, without downloading, the device model and its size, the browser's built-in AI, the bridge or installed agents, saved accounts and the providers that work here.
- **`@ultimate-ai-connector/react`**, a new package in the fixed version group: `AIProvider` and hooks over the engine state, and components for each choice. `useChat` / `ChatWindow` default to `'ask'`.

## Consequences

- Apps can offer every source from one engine and one UI, and switch without losing task models.
- Download consent is a library feature, not app code. Worker-based apps pass `onDownloadRequest` (see `apps/shared/consent.ts`).
- Saved sign-ins migrate once and can no longer be read by older versions. Downgrading means signing in again.
- One more package to release; `pack:smoke` and `stage-publish` include it.
- `'ask'` with nobody to answer (no callback, no subscriber within 500 ms) fails with an explanatory error instead of waiting forever.
