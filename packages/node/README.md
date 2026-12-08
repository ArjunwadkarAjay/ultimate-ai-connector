# @ultimate-ai-connector/node

Node.js AI for [ultimate-ai-connector](https://github.com/ArjunwadkarAjay/ultimate-ai-connector) in **one engine**. Text generation runs with llama.cpp (`node-llama-cpp`): container-aware hardware detection, verified model downloads and parallel sessions. Speech, vision, embeddings and upscaling run on the CPU with transformers.js.

## Install

```bash
npm install @ultimate-ai-connector/node
```

## Usage

```ts
import { NodeEngine } from '@ultimate-ai-connector/node';

const ai = new NodeEngine();
await ai.initialize(); // reads the container memory limit, downloads and verifies the catalog model
const { content } = await ai.generate('Write a haiku about servers.', { systemPrompt: 'Be poetic.' });

const { text } = await ai.transcribe(wavBuffer);            // Whisper size chosen for the container
const ranked = await ai.rank('refund policy', documents);   // embeddings
```

Each task loads its own model on first use. Choose models with `family: 'llama'`, `tierModels: { 4: '<model>' }` or `tasks: { embeddings: { family: 'e5' } }`.

Models are loaded from a curated catalog pinned to Hugging Face commits. Each model has its own licence, which `getResolvedConfig().model.license` reports. See the [documentation](https://arjunwadkarajay.github.io/ultimate-ai-connector/) for configuration, tiers and testing.

## License

Apache-2.0. Model weights are licensed separately by their authors.

## Use any AI agent, or be one

- `new NodeEngine({ forceEngine: 'acp', agent: { name: 'claude' } })` answers with an Agent Client Protocol agent installed here (OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi, or any `{ command, args }`).
- `ultimate-ai-connector-acp` serves ultimate-ai-connector's models *as* an ACP agent to editors and other clients (`--model`, `--family`, `--byok anthropic --model …`).
