# @ultimate-ai-connector/react

React hooks and ready-made components for [ultimate-ai-connector](https://github.com/ArjunwadkarAjay/ultimate-ai-connector). With them users can choose where the AI runs (a model on their device, the browser's built-in AI, their own API key, their AI account or the agent on their computer), approve model downloads, switch between several accounts, and chat.

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/react github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
```

## Five lines to a chat

```tsx
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import { AIProvider, ChatWindow } from '@ultimate-ai-connector/react';
import '@ultimate-ai-connector/react/styles.css'; // optional default look

const ai = new UltimateAIConnector(); // once, outside your components

export function App() {
    return (
        <AIProvider engine={ai}>
            <ChatWindow systemPrompt="Answer briefly." />
        </AIProvider>
    );
}
```

`ChatWindow` (and `useChat`) **always asks before downloading a model**. `<AIProvider>` shows the question for you.

## Let users choose the AI source

```tsx
<SourcePicker />                                   {/* every source the user can use here */}
<SourcePicker kinds={['device', 'key', 'account']} /> {/* only some */}
```

Each panel is also a component of its own:

| Component | What it does |
|---|---|
| `<SourcePicker>` | Tabs for device model, browser AI, API key, account and local agent; shows the device model and its download size |
| `<ApiKeyForm>` | Provider, key, model (and server URL for compatible servers); tests the key; `allowRemember` keeps it in localStorage |
| `<AccountSwitcher>` | Sign in, add another account, switch, remove; several accounts per provider |
| `<AgentConnect>` | The `npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge` command, pairing code, and the agents on the user's computer |
| `<ModelStatus>` | Source, status, progress bar, model and tier |
| `<DownloadConsent>` | The download question (rendered by `<AIProvider>` unless `consent={false}`) |
| `<ChatWindow>` | Messages, streaming, stop, clear; `renderContent` for Markdown |

## Hooks: build your own UI

```tsx
const ai = useAI();                       // the engine: ai.use(...), ai.generate(...), ai.transcribe(...)
const state = useAIState();               // status, source, progress, download, config, account, generating, tasks
const chat = useChat({ systemPrompt });   // messages, send, stop, clear, streaming, error
const speech = useTask('speech-to-text'); // speech.state, speech.run(audio), speech.prepare()
const accounts = useAccounts('openrouter'); // accounts, signIn, addAccount, switchAccount, removeAccount, signOut
const { sources } = useSources();         // what this user can use, nothing downloaded
const { status } = useLocalBridge({ pairingCode });
```

`state.status` is one of `idle`, `loading`, `needs-consent`, `needs-sign-in`, `ready` or `error`.

## Downloads: automatic by default, ask when you want

| Where | Default |
|---|---|
| The engine (`new UltimateAIConnector()`) | `downloadPolicy: 'auto'`: download on first use |
| `useChat` / `<ChatWindow>` | `'ask'` while mounted (pass `downloadPolicy` to change it) |
| Anywhere | `new UltimateAIConnector({ downloadPolicy: 'ask' })` or `ai.setDownloadPolicy('ask')` |

A model that is already on the device never triggers the question. "Don't ask again on this site" is remembered in localStorage.

## Texts and styling

Pass `labels` to `<AIProvider>` to change any text (see `defaultLabels`). Every element has a `uac-` class and every component takes `className`. Override the CSS variables (`--uac-accent`, `--uac-radius`, …) or skip `styles.css` entirely.

## Licence

Apache-2.0
