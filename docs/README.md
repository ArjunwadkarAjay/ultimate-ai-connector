---
layout: home
title: ultimate-ai-connector
titleTemplate: One API for every AI

hero:
  name: ultimate-ai-connector
  text: One API for every AI
  tagline: On-device models, the user's own API key or AI account, and the agent already on their computer. In the browser and in Node.js.
  image:
    src: /logo.svg
    alt: ultimate-ai-connector
  actions:
    - theme: brand
      text: Get started
      link: /getting-started
    - theme: alt
      text: Try the playground
      link: https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/playground/
    - theme: alt
      text: GitHub
      link: https://github.com/ArjunwadkarAjay/ultimate-ai-connector

features:
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/></svg>'
    title: On the device, private
    details: Models run in the browser (WebGPU and WASM) or in Node.js (llama.cpp). Nothing leaves the device, and models are cached for your site only.
    link: /storage
    linkText: Storage & privacy
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l8-8"/><path d="M16 7l2 2"/><path d="M14 9l2 2"/></svg>'
    title: The user's own key
    details: Anthropic, OpenAI, Gemini, Grok or any OpenAI- or Anthropic-compatible server, through the same API.
    link: /configuration#bring-your-own-key-byok
    linkText: Bring your own key
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>'
    title: The user's own AI account
    details: One-click sign-in with OpenRouter, Puter or a ChatGPT plan. Usage is billed to the user, not to you.
    link: /accounts
    linkText: Sign in with your account
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 10l3 2-3 2"/><path d="M13 15h4"/></svg>'
    title: The user's own agent
    details: OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI or Pi on their computer, through the open Agent Client Protocol.
    link: /agents
    linkText: Local agents
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="13" height="10" rx="1.5"/><path d="M6 19h5"/><path d="M8.5 15v4"/><rect x="17" y="8" width="5" height="11" rx="1"/></svg>'
    title: Fits every device
    details: The router profiles memory, GPU, storage and connection, then picks a model that fits. Five tiers, one model each, or your own per tier.
    link: /tiers
    linkText: Device tiers
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>'
    title: Every task, one engine
    details: Text, speech to text, text to speech, embeddings, image Q&A, detection, upscaling, image generation and video to text.
    link: /tasks
    linkText: Tasks
---

## Four ways to answer, one API

| Way | Who pays | Set up |
|---|---|---|
| **On the device** | Nobody: the user's hardware | Nothing; the model downloads once |
| **The user's own key** | The user's provider account | `forceEngine: 'http-api'` + `apiConfig` |
| **The user's own AI account** | The user's OpenRouter, Puter or ChatGPT plan | `forceEngine: 'account'` + a sign-in click |
| **The user's own agent** | The user's agent subscription | `forceEngine: 'acp'` + the local bridge |

## Quick start

::: code-group

```typescript [Browser]
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';

const ai = new UltimateAIConnector();          // picks a model for this device
const { content } = await ai.generate('Explain quantum entanglement.');

// One engine for every task; each loads a model sized for this device on first use.
const { text } = await ai.transcribe(audioBlob);
const sharper = await ai.upscale(photo);
```

```typescript [Node.js]
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({ family: 'llama' });  // llama.cpp, sized for this server
const { content } = await ai.generate('Summarise this ticket.');
```

```typescript [Sign in with your account]
import { BrowserEngine } from '@ultimate-ai-connector/sdk';

const ai = new BrowserEngine({ forceEngine: 'account', account: { provider: 'openrouter' } });
button.onclick = () => ai.signIn();             // a popup; remembered on this device
const { content } = await ai.generate('Hi');    // billed to the user's account
```

```typescript [Core only]
import { HttpApiEngine } from '@ultimate-ai-connector/core';

const api = new HttpApiEngine();               // no browser or Node.js dependencies
await api.initialize({ apiConfig: { provider: 'openai', apiKey: 'sk-...', modelName: 'gpt-4o-mini' } });
const res = await api.generate('Hello!', { maxTokens: 100 });
```

:::

## Install

These install the latest build straight from GitHub, with no npm release in between. `npm update` moves to a newer build; [Install from GitHub](./getting-started.md#install-from-github) covers the `dev` builds, pinning one build, and the npm release.

::: code-group

```bash [Web apps]
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
```

```bash [Node.js]
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/node
```

```bash [Core only]
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/core
```

:::

Continue with [Getting started](./getting-started.md), or open the [playground](https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/playground/) to try every feature in your browser.

### Node.js connections

`NodeEngine` supports the same connection categories where the provider supports Node: on-device inference by default, a provider key (`forceEngine: 'http-api'`), supported account sign-in (`forceEngine: 'account'`), or a local ACP assistant (`forceEngine: 'acp'`). The platform and task support matrix is in [Getting started](./getting-started.md) and [Tasks](./tasks.md).

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({
  forceEngine: 'http-api',
  apiConfig: { provider: 'openai', apiKey: process.env.OPENAI_API_KEY, modelName: 'gpt-4.1-mini' },
});
const { content } = await ai.generate('Summarise this ticket.');
```

See [account setup in Node](./accounts.md#in-node-and-in-editors) and [local ACP agents in Node](./agents.md#nodejs-use-any-acp-agent-directly).
