# Getting started

Choose where inference should run, then create the matching platform engine. The API is shared across browser and Node; supported connections and task availability vary by platform.

## Install

Install the entry package and one platform package:

```bash
npm install @ultimate-ai-connector/sdk@beta @ultimate-ai-connector/browser@beta  # browser: WebGPU and WASM
npm install @ultimate-ai-connector/sdk@beta @ultimate-ai-connector/node@beta     # Node: llama.cpp and ONNX Runtime
```

These install commands apply after the beta packages are published. They are not on npm yet; to run this checkout, follow the [workspace setup](https://github.com/ArjunwadkarAjay/ultimate-ai-connector#working-on-it). For a provider API without local inference runtimes, use `@ultimate-ai-connector/core` directly.

## Pick a connection

### On-device model

This is the default for `BrowserEngine` and `NodeEngine`. The router chooses a model that fits the device. It downloads on first use and is cached according to the platform's storage policy.

```ts
import { BrowserEngine } from '@ultimate-ai-connector/sdk';

const ai = new BrowserEngine();
await ai.initialize({ dryRun: true }); // inspect without downloading
console.log(ai.getResolvedConfig()?.model);
await ai.initialize({ onProgress: info => console.log(info.text) });
const { content } = await ai.generate('Explain this error in one paragraph.');
```

The same API in Node:

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({ family: 'llama' });
await ai.initialize();
const { content } = await ai.generate('Summarise this ticket.');
```

### Provider API key

Pass the provider and model name through `apiConfig`. Compatible endpoints can also set `baseUrl`; see [BYOK configuration](./configuration.md#bring-your-own-key-byok) for supported providers and browser CORS guidance.

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({
  forceEngine: 'http-api',
  apiConfig: {
    provider: 'openai',
    apiKey: process.env.OPENAI_API_KEY,
    modelName: 'gpt-4.1-mini',
  },
});
const { content } = await ai.generate('Summarise this ticket.');
```

Pick the provider's model with `ai.listModels()`, and set `effort`, `speed` or a `jsonSchema` per request; every reply reports `usage` and `stopReason`. See [Cloud options, usage and context](./cloud-options.md).

### Sign in to an AI account

Account support depends on the provider and platform. For example, OpenRouter works in browser and Node, while browser ChatGPT sign-in uses the local bridge. See [account support and setup](./accounts.md).

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({ forceEngine: 'account', account: { provider: 'openrouter' } });
await ai.signIn(); // opens the system browser; stored for this user
const { content } = await ai.generate('Hello');
```

### Use an assistant already on the computer

Node launches an ACP agent directly. Browser apps connect through the local bridge. See [local agents](./agents.md).

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({ forceEngine: 'acp', agent: { name: 'opencode' } });
const { content } = await ai.generate('Explain this error.');
```

## Choose models and tasks

For on-device text generation, use `family`, `tierModels`, or `model`. For non-text tasks, set per-task choices with `tasks`. Each task loads its own model only when used.

```ts
const ai = new NodeEngine({
  family: 'llama',
  tasks: {
    'speech-to-text': { family: 'moonshine' },
    embeddings: { family: 'e5' },
  },
});

const support = await ai.getTaskSupport(); // platform-specific task availability
const plan = await ai.prepare('speech-to-text', { dryRun: true }); // no download
console.log(plan.model.name, plan.downloadMB);
```

See [tasks](./tasks.md) for the browser/Node support matrix and [configuration](./configuration.md) for all model and routing options.

## Storage and privacy

Browser models are stored site-only by default. Persistence requests and possible eviction are reported in the resolved config; the playground's System page shows storage usage and lets you manage cached models. Node text models are cached under `~/.cache/ultimate-ai-connector/models` by default; task models use `~/.cache/ultimate-ai-connector/tasks`. See [model storage](./storage.md).

## Next steps

- [Configuration](./configuration.md)
- [Accounts](./accounts.md)
- [Local agents](./agents.md)
- [API reference](./api-reference.md)
- [Example apps](./examples.md)
