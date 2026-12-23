# Sign in with your account

The fourth way to connect, next to on-device models, [bring your own key](./configuration.md#bring-your-own-key-byok) and [local agents](./agents.md): the user **signs in with their own AI account**, and usage is billed to that account. The user has no key to copy, your page holds no key of yours, and every provider works the same way:

```typescript
import { BrowserEngine, SignInRequiredError } from '@ultimate-ai-connector/sdk';   // or the browser + core packages

const ai = new BrowserEngine({
  forceEngine: 'account',
  account: { provider: 'openrouter', model: 'openai/gpt-4o-mini', appName: 'My app' },
});

try {
  await ai.initialize();                 // restores a remembered sign-in
} catch (error) {
  if (!(error instanceof SignInRequiredError)) throw error;
  showSignInButton(() => ai.signIn());   // must run on a click: browsers block other popups
}

const { content } = await ai.generate('Hello!');   // billed to the signed-in account
ai.getAccount();                                   // { id, name, email, plan } when the provider says
await ai.signOut();
```

`provider` is the only change between providers: `'openrouter'`, `'puter'` or `'chatgpt'`.

## Providers

| `provider` | Signs in with | Runs in | Billed to |
|---|---|---|---|
| `openrouter` | OAuth with PKCE: the user approves a key for your app | Browsers and Node | The user's OpenRouter credits |
| `puter` | Puter.js sign-in dialog | Browsers only | The user's Puter account ("user pays") |
| `chatgpt` | Sign in with ChatGPT (OAuth with PKCE, OpenID Connect) | Node, or browsers through the [bridge](./agents.md) | The user's ChatGPT Plus or Pro plan |

Anthropic (Claude) subscriptions are not offered: Anthropic's terms forbid third-party apps from using them. Use [bring your own key](./configuration.md#bring-your-own-key-byok) or the user's [Claude Code agent](./agents.md) instead.

## Setup steps

### OpenRouter

- **You (the app):** nothing to register. Set `appName`, which labels the key in the user's OpenRouter settings and requests. Serve hosted apps over `https://`; localhost works on any port for development.
- **The user:** an OpenRouter account with credits. They can set a spending limit and an expiry on the key they approve.
- **Models:** any OpenRouter model id in `model`; the default is `openrouter/auto`.

### Puter

- **You:** nothing to register. Puter.js is loaded from `https://js.puter.com/v2/` the first time someone signs in; allow that script in your Content-Security-Policy.
- **The user:** a Puter account. Puter gives a free allowance, then the user pays Puter.
- **Where:** browsers only. In Node, `signIn()` fails with `AccountSetupError`.

### ChatGPT

- **You:** for open-source and local apps, nothing to register: the first sign-in registers your app with OpenAI under `appName`, and later sign-ins reuse that registration. A hosted or paid web app must apply through OpenAI's interest form and needs its own server; OpenAI does not allow ChatGPT tokens in browser JavaScript.
- **The user:** a ChatGPT Plus or Pro plan. They review and limit what each app uses in ChatGPT Settings → Usage. Usage limits come back as rate-limit errors (`ApiRequestError` with `status: 429`).
- **Node:** `signIn()` opens the user's browser at OpenAI's sign-in and waits for the answer on `http://127.0.0.1:1455/auth/callback` (another free port if 1455 is taken). OpenAI requires that address.
- **Browsers:** the page signs in through the bridge on the user's computer, so the tokens never reach the page:

  ```bash
  npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://your.app
  ```

  ```bash
  npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge login chatgpt
  ```

  ```typescript
  new BrowserEngine({ forceEngine: 'account', account: { provider: 'chatgpt', pairingCode } });
  ```

  `ai.signIn()` asks the bridge to start the sign-in on the computer instead of running the `login` command first.
- **Models:** the ones the user's plan offers (`await ai.listAccountModels()`); the default is the first one. Temperature and output-length settings are ignored, because the plan's API does not accept them.

## Remembering a sign-in

| Where | Stored in | Cleared by |
|---|---|---|
| Browser | `localStorage` for your site only (`uac:account:…`) | `signOut()` or the user clearing site data |
| Node | `~/.config/ultimate-ai-connector/accounts.json` (mode 0600), or `$ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE` | `signOut()` or `npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge logout <provider>` |

`remember: false` keeps the sign-in in memory only. Pass `store` to keep it somewhere else (anything with `get`, `set` and `remove`). Expired ChatGPT tokens are refreshed before a request and after a 401; when the refresh is refused, the engine throws `SignInRequiredError` again. Signing out of ChatGPT also revokes the refresh token.

## Several accounts

Users can keep more than one account per provider (a personal and a work OpenRouter account, say) and switch without signing in again:

```typescript
await ai.signIn();                    // first account
await ai.addAccount();                // another one (from a click); the first stays saved
const accounts = await ai.listAccounts();   // [{ id, provider, account: { email }, active, signedIn }, …]
await ai.switchAccount('account-1');  // no window opens
await ai.removeAccount('account-2');  // signs that account out with the provider and forgets it here
new UltimateAIConnector({ forceEngine: 'account', account: { provider: 'openrouter', accountId: 'account-1' } });
```

A sign-in whose identity (account id or e-mail) matches a saved account updates it instead of adding a duplicate. `signOut()` keeps the account listed as signed out, so it can be signed in again. Each account is stored as `credential:<provider>:<id>`, with an index in `accounts:<provider>`. A sign-in saved by an earlier version (`credential:<provider>`) is moved over the first time it is read. ChatGPT through the bridge keeps one account, on the user's computer. In React, `<AccountSwitcher />` does all of this ([React](./react.md)).

## The sign-in popup

`BrowserEngine` finishes the popup's sign-in for you when its page loads with the provider's answer. If the popup lands on a page that does not create a `BrowserEngine`, call `handleSignInCallback()` there first:

```typescript
import { handleSignInCallback } from '@ultimate-ai-connector/sdk';
if (!handleSignInCallback()) renderApp();
```

**Safari and Firefox** allow the window only when it opens inside the click itself, before anything is awaited. `signIn()` and `addAccount()` open it first, synchronously, and the sign-in then runs in it. If your click handler awaits something else before signing in, call `ai.prepareSignIn(provider)` first and call the function it returns if you end up not signing in:

```typescript
button.onclick = async () => {
  const cancel = ai.prepareSignIn('openrouter');   // opens the window now, inside the click
  if (!(await userAgreedToTerms())) return cancel();
  await ai.signIn();                               // uses the window opened above
};
```

`hasSavedSignIn(provider)` (from `@ultimate-ai-connector/browser`) says, without awaiting, whether a sign-in is saved on this device, so a page can show "Continue" instead of opening a window.

By default the provider returns to the page that started the sign-in. Set `account.callbackUrl` to use a dedicated page. Cross-origin isolated sites (`Cross-Origin-Opener-Policy: same-origin`) work: the answer reaches the opener over a `BroadcastChannel`.

## Errors

| Error | When | What to do |
|---|---|---|
| `SignInRequiredError` | No remembered sign-in, or it expired for good | Show a sign-in button that calls `signIn()` |
| `SignInCancelledError` | The user closed the popup or declined | Nothing; let them try again |
| `AccountSetupError` | The provider cannot run here, or the plan does not allow this use | Show `error.message`, which includes the setup step |
| `ApiRequestError` | The provider refused a request (401, 402, 429…) | As for [bring your own key](./configuration.md#bring-your-own-key-byok) |

## In Node and in editors

```typescript
import { NodeEngine } from '@ultimate-ai-connector/node';
const ai = new NodeEngine({ forceEngine: 'account', account: { provider: 'chatgpt', appName: 'My CLI' } });
await ai.signIn();   // opens the browser once; remembered in the accounts file
```

The ACP agent can serve a signed-in account to editors and to the bridge:

```bash
npx ultimate-ai-connector-acp --account chatgpt --login
```

## Adding a provider

Every provider implements `AccountProvider`. Most extend `OAuthPkceProvider`, which handles PKCE, `state`, the callback and errors; you supply the authorize URL, the code exchange and the engine that answers. Providers with their own browser SDK extend `SdkProvider`. Register yours at start-up:

```typescript
import { registerAccountProvider } from '@ultimate-ai-connector/core';
registerAccountProvider(new MyProvider());
new BrowserEngine({ forceEngine: 'account', account: { provider: 'my-provider' } });
```

See [ADR-0017](./adr/0017-sign-in-with-the-users-account.md) for the design.
