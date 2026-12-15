# React

`@ultimate-ai-connector/react` puts the whole connector in a React app: users choose where the AI runs, approve model downloads, keep several accounts, and chat. Each piece is a ready-made component, and each component is built on a hook you can use directly.

```bash
npm install @ultimate-ai-connector/react@beta @ultimate-ai-connector/sdk@beta @ultimate-ai-connector/browser@beta
```

## Start

Create **one** engine for the app (outside components, or with `useState(() => new UltimateAIConnector())`) and pass it to `<AIProvider>`:

```tsx
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import { AIProvider, ChatWindow, SourcePicker } from '@ultimate-ai-connector/react';
import '@ultimate-ai-connector/react/styles.css';

const ai = new UltimateAIConnector();

export function App() {
    return (
        <AIProvider engine={ai}>
            <SourcePicker />
            <ChatWindow systemPrompt="Answer briefly." />
        </AIProvider>
    );
}
```

`<AIProvider>` also shows the download question when a model needs the user's consent. Pass `consent={false}` if you render `<DownloadConsent />` yourself.

## Components

| Component | Props worth knowing |
|---|---|
| `<SourcePicker>` | `kinds` (which tabs, in order), `keyForm`, `accountProviders`, `onChange(kind)` |
| `<ApiKeyForm>` | `providers`, `defaultProvider`, `test` (one-token check, default on), `allowRemember` (localStorage, default off), `onConnected` |
| `<AccountSwitcher>` | `provider` (one provider only) or `providers` (picker) |
| `<AgentConnect>` | `bridgeUrl`, `origin` (shown in the `npx` command), `command` (replace the shown command), `onConnected(agent)` |
| `<ModelStatus>` | `details` |
| `<DownloadConsent>` | `inline` |
| `<ApiKeyForm>` (models) | `suggestModels` (default on): once a key is entered, the model field suggests the provider's models |
| `<ChatWindow>` | `systemPrompt`, `downloadPolicy` (default `'ask'`), `renderContent` (Markdown), `header`, `placeholder`, `onReply`, `controls` (the chat controls under the input; `false` hides them), `defaultSettings` (`{ effort, speed }`) |
| `<ChatControls>` | `value` / `onChange` (`{ effort, speed }`), `model`, `reasoning`, `agentSettings`, `usage` (show or hide each part), `labels` |

Every component takes `className`.

## Hooks

```tsx
const ai = useAI();                         // the engine
const state = useAIState();                 // re-renders on every change
const chat = useChat({ systemPrompt });     // { messages, send, stop, clear, streaming, error, setMessages }
const speech = useTask('speech-to-text');   // { state, run(audio), prepare() }
const accounts = useAccounts('openrouter'); // { accounts, signIn, addAccount, switchAccount, removeAccount, signOut, busy, error }
const { sources, refresh } = useSources();  // device model + download size, browser AI, bridge agents, saved accounts
const { status } = useLocalBridge({ pairingCode });
const models = useModels();                 // { models, current, select(id), loading, error, refresh }
const agent = useAgentSettings();           // a local agent's own settings: { options, set(id, value) }
const usage = useUsage();                   // { totals, lastTurn, usedTokens, contextWindow, fraction }
```

`state` (`AIState`):

| Field | Meaning |
|---|---|
| `status` | `idle`, `loading`, `needs-consent`, `needs-sign-in`, `ready` or `error` |
| `source` | `{ kind: 'device' \| 'browser' \| 'key' \| 'account' \| 'agent', … }` |
| `progress` | `{ progress: 0..1, text }` while loading |
| `download` | the model waiting for consent: name, `downloadMB`, licence |
| `config` | `getResolvedConfig()` once ready |
| `account`, `accountId` | who is signed in (account source) |
| `generating` | a request is running |
| `tasks` | per task (`speech-to-text`, …): `{ status, progress, error }` |
| `usage` | every request added up: `requests`, `inputTokens`, `outputTokens`, `cachedInputTokens`, `cacheWriteTokens` |
| `lastTurn` | how the last request finished: `stopReason`, `usage`, `context: { usedTokens, contextWindow }` |

## Chat controls

`<ChatWindow>` shows, under its input, what chat apps show next to theirs. Each control appears only where the current source supports it:

- **Model:** the key's or account's models from the provider, the agent's model setting, or the device catalog. Picking one switches the source to it.
- **Effort** and **Fast:** for keys and accounts. They go with each request as `effort` and `speed` ([Cloud options](./cloud-options.md)).
- **The agent's settings:** a local agent's own modes and reasoning levels.
- **Context:** how full the model's context is after the last reply, with the session's token totals in its tooltip ("estimated" for on-device engines, which report no counts).

```tsx
const [settings, setSettings] = useState<ChatSettings>({ effort: 'medium' });
const chat = useChat({ generateOptions: settings });
<ChatControls value={settings} onChange={setSettings} usage={false} />
```

## Downloads

| | Default |
|---|---|
| Engine | `downloadPolicy: 'auto'`: models download on first use |
| `useChat` / `<ChatWindow>` | `'ask'` while mounted, restored on unmount |
| Your choice | `new UltimateAIConnector({ downloadPolicy: 'ask' \| 'never' })` or `ai.setDownloadPolicy(…)` at any time |

Models already on the device never ask. "Don't ask again on this site" calls `ai.approveDownload({ remember: true })`, kept in localStorage; `ai.forgetDownloadConsent()` undoes it.

## Text and look

- `labels` on `<AIProvider>` replaces any text, for example `consentAllow: 'Télécharger'` (see `defaultLabels` for every key).
- `styles.css` is optional. It defines `--uac-*` variables (accent, radius, colours, dark mode) and `uac-` classes.

## Sign-in popups

Account sign-in opens the provider's window, which browsers allow only from a click. `<AccountSwitcher>` and `useAccounts().signIn` are meant to be called from button handlers.
