# @ultimate-ai-connector/node

Use the same Node API with an on-device model, a provider API key, a supported signed-in account, or a local ACP assistant. The default is on-device: text generation uses llama.cpp (`node-llama-cpp`), selected for the container or host. Speech, vision, embeddings and upscaling use transformers.js on CPU.

## Install

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/node
```

The beta packages are not on npm yet. To try this checkout, follow the [workspace setup](https://github.com/ArjunwadkarAjay/ultimate-ai-connector#working-on-it).

## Usage

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine(); // on-device by default; selects a model for this machine
await ai.initialize(); // downloads and verifies the selected model
const { content } = await ai.generate('Write a haiku about servers.', { systemPrompt: 'Be poetic.' });

const { text } = await ai.transcribe(wavBuffer);            // Whisper size chosen for the container
const ranked = await ai.rank('refund policy', documents);   // embeddings
```

Each task loads its own model on first use. Choose models with `family: 'llama'`, `tierModels: { 4: '<model>' }` or `tasks: { embeddings: { family: 'e5' } }`. Call `prepare(task, { dryRun: true })` to see the model and estimated download before loading it.

## Choose another connection

Use the user's key with a provider API. The key is supplied by your application at runtime; avoid hard-coding it:

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine({
  forceEngine: 'http-api',
  apiConfig: {
    provider: 'anthropic',
    apiKey: process.env.ANTHROPIC_API_KEY,
    modelName: 'claude-sonnet-4-5',
  },
});
const { content } = await ai.generate('Summarise this incident.');
```

For a supported user account, or an ACP agent installed on the same computer:

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const account = new NodeEngine({ forceEngine: 'account', account: { provider: 'openrouter' } });
await account.signIn(); // opens the browser; credentials are stored for this user
const answer = await account.generate('Hello');

const agent = new NodeEngine({ forceEngine: 'acp', agent: { name: 'opencode' } });
const result = await agent.generate('Explain this error');
```

Supported account providers and platform requirements are listed in [Sign in with your account](https://arjunwadkarajay.github.io/ultimate-ai-connector/accounts). Connection settings are fixed for an initialized engine; create a new `NodeEngine` when switching providers or models. See [Configuration](https://arjunwadkarajay.github.io/ultimate-ai-connector/configuration) for API-compatible endpoints, fallbacks, and model overrides.

## Task support in Node

Node supports text, speech-to-text, text-to-speech, embeddings, image captioning and Q&A, image classification, object detection, upscaling, and video description from extracted frames. Task availability depends on its catalog and runtime; text-to-image has no on-device Node model and requires a configured cloud image API. Check `getTaskSupport()` and `prepare(task, { dryRun: true })` before showing a task in an app. See the [task support matrix](https://arjunwadkarajay.github.io/ultimate-ai-connector/tasks).

Models are loaded from a curated catalog pinned to Hugging Face commits. Each model has its own licence, which `getResolvedConfig().model.license` reports. See the [documentation](https://arjunwadkarajay.github.io/ultimate-ai-connector/) for configuration, tiers and testing.

## License

Apache-2.0. Model weights are licensed separately by their authors.

## Use any AI agent, or be one

- `new NodeEngine({ forceEngine: 'acp', agent: { name: 'claude' } })` answers with an Agent Client Protocol agent installed here (OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi, or any `{ command, args }`).
- `ultimate-ai-connector-acp` serves ultimate-ai-connector's models *as* an ACP agent to editors and other clients (`--model`, `--family`, `--byok anthropic --model …`). ACP clients that support session configuration show model and task-model selectors, response length, and creativity controls. A true reasoning-effort control is not available in the current generation API.
