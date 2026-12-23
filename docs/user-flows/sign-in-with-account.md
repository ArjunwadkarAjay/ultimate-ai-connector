# Sign in with your account

The user signs in with their own AI account (OpenRouter, Puter or ChatGPT), and usage is billed to it.

Requirements for this domain: [EARS](../ears/sign-in-with-account.md).

## UC-ACC-1: Sign in and answer a prompt on the user's account

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector (library in the developer's app) |
| **Level** | User goal |
| **Preconditions** | The app created an engine with `forceEngine: 'account'` and `account.provider`. The provider can run on this platform. |
| **Minimal guarantees** | No popup opens without the user's click. Credentials go only to the provider and the configured store. |
| **Success guarantees** | The user is signed in, the sign-in is remembered (unless `remember: false`), and prompts are answered and billed to their account. |
| **Trigger** | The user clicks the app's sign-in button, which calls `signIn()`. |

**Stakeholders and interests**

- **End user:** Sign in once without copying a key; see which account is used; sign out at any time.
- **App developer:** The same three calls for every provider; clear errors with setup steps.
- **Provider:** Its documented sign-in flow, with PKCE, `state` and, for OpenID providers, a verified ID token.

**Main success scenario**

1. The app calls `initialize()`. No sign-in is remembered, so the engine throws `SignInRequiredError` and the app shows a sign-in button.
2. The user clicks it; the app calls `signIn()`.
3. The engine opens the provider's sign-in: a popup in browsers, the system browser with a one-shot 127.0.0.1 listener in Node, or the Puter dialog.
4. The user signs in and approves the app.
5. The provider returns to the callback with a code and `state`. The engine checks `state` and exchanges the code (with the PKCE verifier) for a credential.
6. The engine stores the credential and builds the provider's engine.
7. The app calls `generate()`; the provider answers and bills the user's account.

**Extensions**

- **1a.** A sign-in is remembered: the engine restores it (refreshing it if it is about to expire) and the use case continues at step 7.
- **3a.** The browser blocks the popup: the engine fails with a message asking the user to allow popups.
- **3b.** The provider cannot run here (Puter in Node): `AccountSetupError` explains where it runs.
- **4a.** The user closes the popup or declines: `SignInCancelledError`; nothing is stored.
- **5a.** `state` does not match: the sign-in fails and nothing is stored.
- **5b.** ChatGPT: the ID token fails verification, or plan use was not granted: the sign-in fails; for plan use, `AccountSetupError` names the plan needed.
- **5c.** The site is cross-origin isolated and the popup loses its opener: the answer arrives over `BroadcastChannel`, and the popup closes itself.
- **7a.** The access token has expired: the engine refreshes it and retries once; if the provider refuses the refresh, it throws `SignInRequiredError`.
- **7b.** A usage limit is reached: `ApiRequestError` with `status: 429`.

**Technology and data variations**

- Providers: `openrouter` (a key the user approves), `puter` (Puter.js session), `chatgpt` (OAuth tokens, refreshed).
- Stores: `localStorage` (site-only), a 0600 file in Node, memory, or the app's own `store`.

## UC-ACC-2: Use a ChatGPT plan from a web page

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector (library, bridge and ACP agent) |
| **Level** | User goal |
| **Preconditions** | The user runs `npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge` with the site allowed, and has the pairing code. |
| **Minimal guarantees** | ChatGPT tokens never reach the page; they stay in the accounts file on the user's computer. |
| **Success guarantees** | The page answers prompts on the user's ChatGPT plan. |
| **Trigger** | The app creates an engine with `account: { provider: 'chatgpt', pairingCode }`. |

**Main success scenario**

1. The engine connects to the bridge's `chatgpt` agent.
2. The agent reports in `_meta` whether the user is signed in. They are not, so `initialize()` throws `SignInRequiredError`.
3. The user clicks sign in; the engine sends ACP `authenticate`.
4. The agent opens the system browser at OpenAI's sign-in, listening on `127.0.0.1:1455`.
5. The user signs in; the agent saves the tokens and replies with the account.
6. The page prompts; the agent answers through the Responses API.

**Extensions**

- **2a.** The user already ran `bridge login chatgpt`: the agent reports them signed in, and the use case continues at step 6.
- **3a.** The user signs out in the page: the engine sends ACP `logout`, and the agent revokes and forgets the tokens.

## UC-ACC-3: Sign out

| | |
|---|---|
| **Primary actor** | End user |
| **Scope** | ultimate-ai-connector |
| **Level** | User goal |
| **Trigger** | The app calls `signOut()`, or the user runs `bridge logout <provider>`. |
| **Success guarantees** | The tokens are forgotten (and revoked where the provider supports it); the next `initialize()` throws `SignInRequiredError`. |

**Main success scenario**

1. The engine asks the provider to revoke the refresh token, where it can (ChatGPT).
2. The engine removes the credential, keeping only the app's ChatGPT registration so the next sign-in reuses it.
3. The engine disposes of the provider's engine.
