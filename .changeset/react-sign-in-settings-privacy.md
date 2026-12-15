---
"@ultimate-ai-connector/core": patch
"@ultimate-ai-connector/browser": patch
"@ultimate-ai-connector/react": minor
---

React: `<AIChat>` (a whole chat in one component), `<SignInPanel>` (a sign-in page: saved accounts, "Continue with…", then the ways without an account), `useAISettings()` and `<AISettingsPanel>` (every engine option, shared by every chat on the engine), `<Loader>`, and `<PrivacyNotice>` with `allowsStorage()` (nothing optional is kept before the user chooses). Built-in texts in 8 languages with `<AIProvider locale>`; styles are teal by default, with accent themes and light/dark.

Sign-in works in Safari: the sign-in window now opens inside the click (`ai.prepareSignIn()`, called by `signIn()`, `addAccount()` and the hooks), instead of after the saved-account lookups. `hasSavedSignIn(provider)` tells synchronously whether a sign-in is saved.

`detectSources()` no longer reports "this device" as unavailable when two checks overlap (two components, React StrictMode).
