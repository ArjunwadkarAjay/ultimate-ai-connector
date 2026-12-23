# ultimate-ai-connector

[![CI](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/actions/workflows/ci.yml/badge.svg)](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/actions/workflows/ci.yml)
[![npm (beta)](https://img.shields.io/npm/v/@ultimate-ai-connector/sdk/beta.svg?label=npm%20beta)](https://www.npmjs.com/package/@ultimate-ai-connector/sdk)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

**Universal AI Connector.** One API for on-device models, your users' own API keys or AI accounts, and the AI agent already on their computer, in the browser and in Node.js. The library profiles the device, picks a model that fits from a curated, licence-checked catalog, and runs it on the best available backend: WebGPU, WASM or llama.cpp.

- ✅ **Private and offline**: inference runs on the user's device or your server
- ✅ **Fits every device**: from 2 GB phones to GPU workstations, and from 512 MB containers to large servers ([tiers](docs/tiers.md))
- ✅ **Deterministic and safe models**: a pinned catalog (commit SHA + sha256) with one model per device tier, not a live search. Pick a family (`family: 'llama'`) or a model per tier (`tierModels`) ([models](docs/models.md))
- ✅ **One engine for every task**: text, speech-to-text, TTS, embeddings, image Q&A, detection, upscaling, image generation, video-to-text. Each task has its own device-routed model ([tasks](docs/tasks.md))
- ✅ **Bring your own key**: Anthropic, OpenAI, Gemini, Grok, or any OpenAI- or Anthropic-compatible server, through the same API
- ✅ **Cloud options, usage and context**: reasoning `effort`, fast `speed`, `jsonSchema` output and any extra field, mapped to each provider; the provider's model list; token usage with cached tokens; conversations that track how full the context is ([cloud options](docs/cloud-options.md))
- ✅ **The user's own AI account**: one-click sign-in with OpenRouter, Puter or their ChatGPT plan, billed to them ([accounts](docs/accounts.md))
- ✅ **Switch at runtime, with consent**: `ai.use(source)` moves between all of the above; `downloadPolicy: 'ask'` asks before any model download; several accounts per provider ([switching and consent](docs/configuration.md#switching-source-at-runtime))
- ✅ **React components**: a complete `<AIChat>` (sign-in page, chat, settings), source picker, API-key form, account switcher, agent pairing, download prompt, privacy notice, loaders, a settings panel for every engine option, and a chat window with model, effort and context controls; texts in 8 languages and themes (`@ultimate-ai-connector/react`, [React](docs/react.md))
- ✅ **The user's own agent**: OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI or Pi on their computer, through the open Agent Client Protocol (`npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge` for web apps) ([agents](docs/agents.md))
- ✅ **Private by default**: models are cached only for your site; opt-in sharing via Cross-Origin Storage ([storage](docs/storage.md))
- ✅ **Bring any model**: a Hugging Face repo, a URL, a local file or a WebLLM id via one `model` option
- ✅ **Tested on every device class**: unit, real-Chromium and real-Docker device matrices, plus per-tier benchmarks with real models ([testing](docs/testing.md), [benchmarks](docs/benchmarks.md))

> **Status:** beta. Install the latest build straight from GitHub (below): every push to `main` updates it, with no npm release in between. The npm releases (`@beta` tag) come less often. To run everything from a clone, see [Working on it](#working-on-it).

## Install

```bash
# web apps: WebGPU + WASM
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
# + React hooks and components
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/react
# servers: llama.cpp (also Bun, Deno)
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/node
# just the router, catalog and cloud APIs (no native deps)
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/core
```

These install the latest build of each package from its `pkg/<package>` branch; `npm update` moves to a newer build, and `#pkg-dev/<package>` gives the build from `dev`. The npm release works too: `npm install @ultimate-ai-connector/sdk@beta …`. Details: [Install from GitHub](docs/getting-started.md#install-from-github).

## Quick start

```typescript
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';

const ai = new UltimateAIConnector();

// No initialize() needed: the first call loads a model that fits this device.
const { content } = await ai.generate('What is a neural network?', { systemPrompt: 'Answer in two sentences.' });
const { text } = await ai.transcribe(audioBlob);   // a speech model, loaded on first use
const sharper = await ai.upscale(photo);           // ×2 / ×4 super-resolution
console.log(content, ai.getResolvedConfig());
```

Serve your page with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` so WASM inference can use multiple threads.

### Choose where AI runs

```typescript
import { BrowserEngine } from '@ultimate-ai-connector/browser';
import { NodeEngine } from '@ultimate-ai-connector/node';

const local = new NodeEngine({ family: 'llama' }); // default: local, hardware-routed model
const provider = new NodeEngine({
  forceEngine: 'http-api',
  apiConfig: { provider: 'anthropic', apiKey: userKey, modelName: 'claude-sonnet-4-5' },
});
const account = new NodeEngine({ forceEngine: 'account', account: { provider: 'openrouter' } });
await account.signIn(); // opens the system browser; billed to the user's account

// Browser equivalents use the same options where the provider supports browsers.
const browserLocal = new BrowserEngine();
const browserKey = new BrowserEngine({ forceEngine: 'http-api', apiConfig: { provider: 'openai', apiKey: userKey, modelName: 'gpt-4.1-mini' } });
const agent = new BrowserEngine({ forceEngine: 'acp', agent: { name: 'opencode', pairingCode } }); // local bridge required
```

Account providers, browser/Node availability, and local-agent setup differ. See [accounts](docs/accounts.md), [BYOK configuration](docs/configuration.md#bring-your-own-key-byok), and [local agents](docs/agents.md).

### Switch at runtime, ask before downloads, several accounts

```typescript
const ai = new UltimateAIConnector({ downloadPolicy: 'ask' });   // 'auto' (default) | 'ask' | 'never'
ai.subscribe(state => render(state));          // status: idle | loading | needs-consent | needs-sign-in | ready | error
await ai.approveDownload();                    // or declineDownload(), when state.status is 'needs-consent'

await ai.use({ kind: 'key', provider: 'openai', apiKey, model: 'gpt-4.1-mini' }); // same object, new source
await ai.use({ kind: 'account', provider: 'openrouter' }); // then ai.signIn() / ai.addAccount() from a click
await ai.switchAccount('account-2');           // several saved accounts per provider: ai.listAccounts()
await ai.use({ kind: 'device' });              // back to the on-device model
const sources = await ai.detectSources();      // what this user can use; nothing is downloaded
```

### React

```tsx
import { AIProvider, ChatWindow, SourcePicker } from '@ultimate-ai-connector/react';
import '@ultimate-ai-connector/react/styles.css';

<AIProvider engine={ai}>
  <SourcePicker />   {/* device · browser AI · API key · accounts · local agent */}
  <ChatWindow />     {/* streams replies; always asks before downloading a model */}
</AIProvider>
```

Hooks for your own UI: `useAIState`, `useChat`, `useTask`, `useAccounts`, `useSources`, `useLocalBridge` ([React](docs/react.md)).

### See what would load, without downloading

```typescript
await ai.initialize({ dryRun: true });
const { tierName, model, engine, warnings } = ai.getResolvedConfig()!;
const speech = await ai.prepare('speech-to-text', { dryRun: true }); // { model, device, downloadMB, … }
```

## How models are chosen

| Device | Tier | Default model | Engine |
|---|:---:|---|---|
| 2 GB phone | 0 | SmolLM2 360M | WASM |
| 4 GB laptop / Safari / Firefox | 1 | Qwen2.5 0.5B | WASM or WebGPU |
| 8 GB, no WebGPU | 2 | Qwen2.5 1.5B | WASM |
| 8 GB + integrated GPU | 3 | Llama 3.2 3B | WebGPU |
| High-end GPU | 4 | Phi-3.5 mini | WebGPU |
| Node, 2 GB container | 1 | Qwen2.5 1.5B | llama.cpp |
| Node, 4 GB container | 2 | Llama 3.2 3B | llama.cpp |
| Node, 8 GB container | 3 | Qwen2.5 7B | llama.cpp |
| Node, 16 GB+ | 4 | Llama 3.1 8B | llama.cpp |

Each tier has **one** default model. If it doesn't fit the device (memory, storage, Save-Data), the next lower tier's model is tried. Each model keeps its own licence (Apache-2.0, MIT, or the Llama Community licence); `getResolvedConfig().model.license` tells you which applies.

## Repository layout

One pnpm workspace; every package is published to npm separately.

| Path | Package | What it is |
|---|---|---|
| `packages/core` | `@ultimate-ai-connector/core` | Engine, router, model catalog, tasks, storage policy, cloud APIs, ACP client |
| `packages/browser` | `@ultimate-ai-connector/browser` | `BrowserEngine`: WebGPU, WASM, built-in browser AI |
| `packages/node` | `@ultimate-ai-connector/node` | `NodeEngine` (llama.cpp, ONNX Runtime) and `ultimate-ai-connector-acp` |
| `packages/bridge` | `@ultimate-ai-connector/bridge` | Lets a web app use the user's local AI agent |
| `packages/bridge-client` | `@ultimate-ai-connector/bridge-client` | SDK for any app to find, pair with and prompt the bridge (no inference engines) |
| `packages/sdk` | `@ultimate-ai-connector/sdk` | Entry package: one import for browser or Node |
| `packages/react` | `@ultimate-ai-connector/react` | React hooks and components: source picker, key form, accounts, agent pairing, download consent, chat |
| `apps/` | not published | Playground, image upscaler, voice to text, Express backend example |
| `docs/` | not published | Documentation site (VitePress) |
| `tests/` | not published | Device matrix, browser e2e, containers, real models, benchmarks |

## Working on it

```bash
corepack enable
pnpm install
pnpm build:libs      # build the packages
pnpm test            # unit tests and the device matrix logic
pnpm catalog:check   # model catalog is valid and generated
pnpm playground      # the feature playground
```

Browser e2e (`pnpm test:e2e`, `pnpm test:e2e:playground`), containers (`pnpm test:container`), real models (`pnpm test:real`) and benchmarks (`pnpm bench`) are described in [docs/testing.md](docs/testing.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](./LICENSE) © Ajay Arjunwadkar. See [NOTICE](./NOTICE). Model weights are licensed separately by their authors.
