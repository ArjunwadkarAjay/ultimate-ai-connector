# @ultimate-ai-connector/bridge

## 0.1.0-beta.3

### Minor Changes

- [#19](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/pull/19) [`0691ad3`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/0691ad3619733c2a97ea8c9138b9103f327c98b5) Thanks [@ArjunwadkarAjay](https://github.com/ArjunwadkarAjay)! - Sign in with your account: `forceEngine: 'account'` lets users sign in with OpenRouter, Puter or their ChatGPT plan and have usage billed to them.

  - One API for every provider: `signIn()`, `signOut()`, `isSignedIn()`, `getAccount()`, `listAccountModels()`; `initialize()` throws `SignInRequiredError` until the user signs in.
  - Browsers: popup sign-in (works on cross-origin isolated sites), remembered in site-only `localStorage`; `handleSignInCallback()` for custom callback pages.
  - Node: sign-in through the system browser and a one-shot 127.0.0.1 listener, remembered in a 0600 accounts file.
  - ChatGPT in browsers runs through the bridge's new `chatgpt` agent; `bridge login|logout <provider>` and `ultimate-ai-connector-acp --account <provider> --login|--logout`.
  - `HttpApiEngine` gains the `openai-responses` provider (OpenAI Responses API).
  - Add providers with `registerAccountProvider()`, extending `OAuthPkceProvider` or `SdkProvider`.

### Patch Changes

- [#7](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/pull/7) [`fb5ff52`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/fb5ff5242b0e76aea8466c2fa1a46c92e7cc3bb0) Thanks [@ArjunwadkarAjay](https://github.com/ArjunwadkarAjay)! - Sturdier agent and API-key connections:

  - ACP: a refused permission request now selects the agent's own reject option, so the turn continues (`cancelled` only when the agent offers no reject option).
  - ACP (Node): when an agent dies at start-up, the error includes its exit code and last stderr lines (for example "not logged in").
  - Bridge: pings each page every 15 s (`heartbeatMs`) and drops pages that stop answering, which stops their agents after sleep or a network change.
  - BYOK: `ApiRequestError` with `status` and `retryAfterSeconds`, plain hints for 401/403/429, errors sent mid-stream (Anthropic `overloaded_error`, OpenRouter) and Anthropic refusals are raised, Anthropic replies join every text block, and all streams accept `data:` lines without a space.

- [`e395592`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/e395592294d9b33a560c550869b982043be0c551) Thanks [@ArjunwadkarAjay](https://github.com/ArjunwadkarAjay)! - First release under the name ultimate-ai-connector: one API for on-device models, your own API key, and the AI agent already on your computer (via ACP and `npx @ultimate-ai-connector/bridge`).
- Updated dependencies [[`fb5ff52`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/fb5ff5242b0e76aea8466c2fa1a46c92e7cc3bb0), [`e395592`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/e395592294d9b33a560c550869b982043be0c551), [`0691ad3`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/0691ad3619733c2a97ea8c9138b9103f327c98b5)]:
  - @ultimate-ai-connector/core@0.1.0-beta.3
