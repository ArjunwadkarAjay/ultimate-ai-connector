# Bring your own key (BYOK)

The user's own provider key answers through the same API, called directly from their browser or process.

Requirements for this domain: [EARS](../ears/bring-your-own-key.md).

## UC-KEY-1: Answer a prompt with the user's API key

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | The app created an engine with `forceEngine: 'http-api'` and `apiConfig` (`provider`, `apiKey`, `modelName`, and `baseUrl` for compatible servers). |
| **Minimal guarantees** | The key is only sent to the configured provider URL; nothing is persisted by the library. |
| **Success guarantees** | The provider's answer is returned or streamed through `generate`/`generateStream`. |
| **Trigger** | The app calls `generate()` or `generateStream()`. |

**Stakeholders and interests**

- **End user:** Use their own provider account; the key is not stored or sent anywhere else.
- **App developer:** Same API as on-device; clear errors.
- **Provider:** Requests in its documented format.

**Main success scenario**

1. The engine validates `apiConfig` (model name always; key for providers' own APIs; base URL for compatible servers).
2. The engine maps the system prompt and history to the provider's format (OpenAI messages, Anthropic `system`, Gemini `systemInstruction`).
3. The engine sends the request, adding Anthropic's browser opt-in header when running in a browser.
4. The engine streams text deltas from the provider's SSE response.
5. The app shows the answer.

**Extensions**

- **1a.** A required field is missing: initialization fails naming it.
- **3a.** The request never reaches the provider: "Could not reach `<host>`"; in a browser the message explains CORS and suggests the bridge's `byok` agent or a server.
- **4a.** The provider returns an HTTP error: an `ApiRequestError` carries the provider name, body, `status` and `retryAfterSeconds`; 401, 403 and 429 add a plain hint for the user.
- **4b.** The app aborts: the request is cancelled.
- **4c.** The provider reports an error after the stream started (Anthropic `overloaded_error`, an OpenRouter error chunk): the engine throws instead of ending the reply early.
- **4d.** Anthropic refuses (`stop_reason: "refusal"`): the engine throws instead of returning an empty reply.

**Technology and data variations**

- Providers: anthropic, openai, gemini, grok, openai-compatible (`custom`), anthropic-compatible.
- Compatible servers include OpenRouter, Groq, Together, vLLM, Ollama, LM Studio, llama.cpp server; local ones need no key.

## UC-KEY-2: Keep the key out of the web page

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | The user has `@ultimate-ai-connector/bridge` and `@ultimate-ai-connector/node` available. |
| **Minimal guarantees** | The key stays in the user's terminal environment. |
| **Success guarantees** | The page answers prompts with the user's key via the `byok` agent. |
| **Trigger** | The user starts the bridge with `ULTIMATE_AI_CONNECTOR_BYOK_MODEL` and `ANTHROPIC_API_KEY` (or `OPENAI_API_KEY` / `OPENAI_BASE_URL`). |

**Stakeholders and interests**

- **End user:** Use a provider that refuses browser requests, or avoid pasting a key into a page.
- **App developer:** Support BYOK without handling keys.

**Main success scenario**

1. The bridge discovers the `byok` agent (`ultimate-ai-connector-acp --byok …`).
2. The user pairs the page with the bridge (see UC-AGT-1).
3. The page uses `agent: { name: 'byok' }`.
4. The agent calls the provider from the user's computer and streams the answer back.

**Extensions**

- **1a.** No model variable or key is set: no `byok` agent is offered.
