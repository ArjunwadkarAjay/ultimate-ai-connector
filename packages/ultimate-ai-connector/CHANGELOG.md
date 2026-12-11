# ultimate-ai-connector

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

- [`e395592`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/e395592294d9b33a560c550869b982043be0c551) Thanks [@ArjunwadkarAjay](https://github.com/ArjunwadkarAjay)! - First release under the name ultimate-ai-connector: one API for on-device models, your own API key, and the AI agent already on your computer (via ACP and `npx @ultimate-ai-connector/bridge`).
- Updated dependencies [[`fb5ff52`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/fb5ff5242b0e76aea8466c2fa1a46c92e7cc3bb0), [`e395592`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/e395592294d9b33a560c550869b982043be0c551), [`0691ad3`](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/commit/0691ad3619733c2a97ea8c9138b9103f327c98b5)]:
  - @ultimate-ai-connector/core@0.1.0-beta.3
  - @ultimate-ai-connector/node@0.1.0-beta.3
  - @ultimate-ai-connector/browser@0.1.0-beta.3
