# ADR-0017: Sign in with the user's AI account

- **Status:** Proposed
- **Date:** 2026-12-10
- **Commit:** 8bb8ae3, 5dbdafc, fb20598

## Context

Users without a GPU, an API key or a local agent had no way to connect except pasting a key. Several providers now let an app sign the user in and bill their account:

- OpenRouter's OAuth PKCE issues a key the user approves, and the user's credits pay.
- Puter.js charges the signed-in user ("user pays").
- Sign in with ChatGPT lets open-source and local apps use the user's Plus or Pro plan. It requires a loopback redirect (`http://127.0.0.1:<port>/auth/callback`) and forbids tokens in browser JavaScript. Hosted apps need OpenAI's approval.

Anthropic forbids third-party use of Claude subscriptions. No sign-in flow was found for Gemini.

Each provider differs: where sign-in may run, how the answer comes back, what is stored and which API answers. Apps should not have to know any of that.

## Decision

Add a fourth engine, `forceEngine: 'account'`, built the way ACP is:

| ACP | Accounts |
|---|---|
| `InitializeOptions.agent` | `InitializeOptions.account` (`AccountConfig`) |
| `KNOWN_AGENTS` | `KNOWN_ACCOUNTS`, `registerAccountProvider()` |
| `AcpEngine` (core, platform-neutral) | `AccountEngine` (core, platform-neutral) |
| Injected transport | Injected `AccountPlatform`: a `SignInHost`, a default `AccountStore`, and `openRemote` for providers that must run on the user's computer |
| `AcpBridgeEngine`, `AcpClientEngine` | `AccountBrowserEngine` (popup + `localStorage`), `AccountNodeEngine` (one-shot 127.0.0.1 listener + 0600 file) |
| Bridge `byok` agent | Bridge `chatgpt` agent (`ultimate-ai-connector-acp --account chatgpt`), with ACP `authenticate` / `logout` |

- **One provider contract (Strategy).** Each provider says where it runs (`anywhere`, `browser` or `local`) and what setup it needs, and implements `signIn`, `refresh?`, `signOut?`, `listModels?` and `createEngine`. Template base classes keep providers small: `OAuthPkceProvider` (PKCE S256, `state`, callback, errors) and `SdkProvider` (load a script, use its SDK).
- **Reuse the existing engines for answers.** OpenRouter answers through `HttpApiEngine` (`openai-compatible`). ChatGPT answers through a new `openai-responses` path in `HttpApiEngine` (Responses API, `store: false`). Puter answers through a small `PuterChatEngine`.
- **ChatGPT never runs in a page.** In browsers, `AccountBrowserEngine` hands `local` providers to the bridge. The bridge reports sign-in state in `_meta['ultimate-ai-connector/account']` and signs in through ACP `authenticate`. `bridge login <provider>` does the same from a terminal.
- **No popup without a click.** `initialize()` restores a remembered sign-in or throws `SignInRequiredError`. `signIn()` must be called from a user action.
- **Remember on this device by default.** Browsers use `localStorage` (site-only). Node uses a 0600 file. `remember: false` keeps it in memory; `store` replaces the store. `signOut()` forgets the tokens (and revokes them where the provider allows) but keeps the app's ChatGPT registration.
- **Verify before trusting.** ChatGPT ID tokens are checked against OpenAI's JWKS (issuer, audience, expiry, nonce), and the granted scopes must include plan use.

## Consequences

- Apps get one-click sign-in with three lines of code, and new providers are one class plus `registerAccountProvider()`.
- Usage is billed to the user, who controls limits at the provider.
- A browser app using ChatGPT needs the bridge on the user's computer, the same as for local agents.
- A remembered browser sign-in is readable by any script on the site, like any `localStorage` value. Apps that worry about this pass `remember: false`.
- Provider flows change. The ChatGPT flow follows OpenAI's documentation of 2026-12-10, and the e2e tests mock every endpoint, so real sign-ins need a manual check.

## Evidence

- `packages/core/src/account/`, `packages/browser/src/engines/AccountBrowserEngine.ts`, `packages/node/src/engines/AccountNodeEngine.ts`, `packages/node/src/acp/ConnectorAcpAgent.ts`, `packages/bridge/src/agents.ts`, `packages/bridge/src/cli.ts`.
- Tests: `packages/core/tests/account/`, `packages/browser/tests/account.test.ts`, `packages/node/tests/acp/account.test.ts`, `packages/bridge/tests/`, `tests/e2e/playground/accounts.spec.ts`.
- [Sign in with your account](../accounts.md).
