---
"@ultimate-ai-connector/core": minor
"@ultimate-ai-connector/browser": minor
"@ultimate-ai-connector/node": minor
"@ultimate-ai-connector/bridge": minor
"@ultimate-ai-connector/sdk": minor
---

Sign in with your account: `forceEngine: 'account'` lets users sign in with OpenRouter, Puter or their ChatGPT plan and have usage billed to them.

- One API for every provider: `signIn()`, `signOut()`, `isSignedIn()`, `getAccount()`, `listAccountModels()`; `initialize()` throws `SignInRequiredError` until the user signs in.
- Browsers: popup sign-in (works on cross-origin isolated sites), remembered in site-only `localStorage`; `handleSignInCallback()` for custom callback pages.
- Node: sign-in through the system browser and a one-shot 127.0.0.1 listener, remembered in a 0600 accounts file.
- ChatGPT in browsers runs through the bridge's new `chatgpt` agent; `bridge login|logout <provider>` and `ultimate-ai-connector-acp --account <provider> --login|--logout`.
- `HttpApiEngine` gains the `openai-responses` provider (OpenAI Responses API).
- Add providers with `registerAccountProvider()`, extending `OAuthPkceProvider` or `SdkProvider`.
