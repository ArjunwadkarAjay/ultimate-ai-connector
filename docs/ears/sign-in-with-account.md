# Sign in with your account: requirements (EARS)

Use cases: [Sign in with your account](../user-flows/sign-in-with-account.md).

| ID | Pattern | Requirement | Use case | Implemented in |
|---|---|---|---|---|
| ACC-01 | Ubiquitous | The account engine shall offer the same `signIn`, `signOut`, `isSignedIn`, `getAccount` and `generate` calls for every provider. | UC-ACC-1 | `AccountEngine.ts`, `SmartModeEngine.ts` |
| ACC-02 | Unwanted behaviour | If `forceEngine` is `'account'` and no remembered sign-in exists, then `initialize()` shall throw `SignInRequiredError` without opening any sign-in window. | UC-ACC-1 step 1 | `AccountEngine.ts`, `AccountEngine.test.ts` |
| ACC-03 | Event-driven | When a remembered sign-in exists, the engine shall restore it on `initialize()`. | UC-ACC-1 ext 1a | `AccountEngine.ts`, `account.test.ts` (browser) |
| ACC-04 | Ubiquitous | OAuth providers shall use PKCE with S256 and a random `state`. | UC-ACC-1 step 5 | `pkce.ts`, `OAuthPkceProvider.ts` |
| ACC-05 | Unwanted behaviour | If the callback's `state` does not match, then the sign-in shall fail and nothing shall be stored. | UC-ACC-1 ext 5a | `OAuthPkceProvider.ts`, `providers.test.ts` |
| ACC-06 | Unwanted behaviour | If the user declines or closes the sign-in window, then the engine shall throw `SignInCancelledError`. | UC-ACC-1 ext 4a | `OAuthPkceProvider.ts`, `AccountBrowserEngine.ts` |
| ACC-07 | Unwanted behaviour | If a provider cannot run on this platform, then sign-in shall fail with `AccountSetupError` stating where it runs. | UC-ACC-1 ext 3b | `AccountEngine.ts` (`placement`) |
| ACC-08 | Event-driven | When ChatGPT returns an ID token, the engine shall verify its signature against OpenAI's JWKS, its issuer, audience, expiry and nonce. | UC-ACC-1 ext 5b | `jwt.ts`, `chatgpt.ts` |
| ACC-09 | Unwanted behaviour | If the ChatGPT grant lacks `chatgpt.tokens.use.direct`, then the engine shall fail with `AccountSetupError` naming the plan needed. | UC-ACC-1 ext 5b | `chatgpt.ts` |
| ACC-10 | State-driven | While running in a browser, the engine shall send ChatGPT sign-in and prompts through the bridge, never holding ChatGPT tokens in the page. | UC-ACC-2 | `AccountBrowserEngine.ts` (`openBridgeAccount`) |
| ACC-11 | Event-driven | When an access token expires within 60 seconds, the engine shall refresh it before the request, one refresh at a time. | UC-ACC-1 ext 7a | `AccountEngine.ts` (`fresh`) |
| ACC-12 | Unwanted behaviour | If a provider answers 401, then the engine shall refresh the token and retry once. | UC-ACC-1 ext 7a | `AccountEngine.ts` |
| ACC-13 | Unwanted behaviour | If the provider refuses a refresh, then the engine shall throw `SignInRequiredError` and keep only the app's registration. | UC-ACC-1 ext 7a | `chatgpt.ts`, `AccountEngine.ts` |
| ACC-14 | Optional feature | Where `remember` is not `false`, the engine shall store the credential in site-only `localStorage` (browser) or a 0600 file (Node). | UC-ACC-1 step 6 | `LocalStorageAccountStore`, `FileAccountStore` |
| ACC-15 | Event-driven | When the user signs out, the engine shall revoke the refresh token where the provider supports it and remove the stored credential. | UC-ACC-3 | `AccountEngine.ts`, `chatgpt.ts` (`signOut`) |
| ACC-16 | State-driven | While the site is cross-origin isolated, the popup sign-in shall still complete, receiving the answer over `BroadcastChannel`. | UC-ACC-1 ext 5c | `AccountBrowserEngine.ts` (`handleSignInCallback`, `waitForCallback`) |
| ACC-17 | Optional feature | Where the bridge runs, it shall offer a `chatgpt` agent that reports sign-in state in `_meta` and handles ACP `authenticate` and `logout`. | UC-ACC-2 | `ConnectorAcpAgent.ts`, `packages/bridge/src/agents.ts` |
| ACC-18 | Event-driven | When the user runs `bridge login <provider>` or `bridge logout <provider>`, the bridge shall sign in or out on this computer. | UC-ACC-2 ext 2a, UC-ACC-3 | `packages/bridge/src/cli.ts` |
