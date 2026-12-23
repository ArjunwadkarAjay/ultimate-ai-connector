# React

`@ultimate-ai-connector/react` puts the whole connector in a React app: users choose where the AI runs, approve model downloads, keep several accounts, and chat. Each piece is a ready-made component, and each component is built on a hook you can use directly.

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/react github:ArjunwadkarAjay/ultimate-ai-connector#pkg/sdk github:ArjunwadkarAjay/ultimate-ai-connector#pkg/browser
```

## Quickest start: one component

```tsx
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import { AIProvider, AIChat, PrivacyNotice } from '@ultimate-ai-connector/react';
import '@ultimate-ai-connector/react/styles.css';

const ai = new UltimateAIConnector();

export function App() {
    return (
        <AIProvider engine={ai} locale="en">
            <AIChat />
            <PrivacyNotice />
        </AIProvider>
    );
}
```

`<AIChat>` shows a sign-in page until a source is ready (your saved accounts, "Continue with OpenRouter / Puter / ChatGPT", then this device, the browser's AI, an API key or a local agent), a loader while a model loads (the download question comes first), then the chat with a settings panel and a button to change the source.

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
| `<ChatWindow>` | `systemPrompt`, `downloadPolicy` (default `'ask'`), `markdown` (replies as Markdown, default on), `renderContent` (your own renderer), `empty` (`{ title, body, suggestions }` for the empty chat), `header`, `placeholder`, `onReply`, `controls` (the chat controls under the input; `false` hides them), `defaultSettings` (`{ effort, speed, temperature, maxTokens }`) |
| `<ChatControls>` | `value` / `onChange` (`{ effort, speed, temperature, maxTokens }`), `model`, `reasoning`, `options`, `agentSettings`, `usage` (show or hide each part), `labels` |
| `<AIChat>` | `signIn` (props for the sign-in page), `chat` (props for the chat), `settings` (default on), `privacyNotice`, `header` |
| `<SignInPanel>` | `logo`, `title`, `subtitle`, `kinds`, `accountProviders`, `keyForm`, `onConnected(kind)`, `footer` |
| `<AISettingsPanel>` | `sections` (`model`, `reply`, `advanced`), `applyButton` |
| `<Loader>` | `label`, `progress` (0–1), `size` (`sm`, `md`, `lg`), `block` |
| `<PrivacyNotice>` | `history` (offer the saved-chats switch), `policyUrl`, `open`, `onClose`, `onChange`, `locale` |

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
const { settings, set, reset, generateOptions, applyModel } = useAISettings(); // every engine option, see below
const models = useModels();                 // { models, current, select(id), loading, error, refresh }
const agent = useAgentSettings();           // a local agent's own settings: { options, set(id, value) }
const usage = useUsage();                   // { totals, lastTurn, usedTokens, contextWindow, fraction }
```

### Every engine option: `useAISettings()`

One settings object per engine, shared by every component on it: `useChat` and `<ChatWindow>` use these generation settings unless you pass `generateOptions` yourself, and `<AISettingsPanel>` is the ready-made form for them.

| Setting | Default | Applies |
|---|---|---|
| `model`, `family` | `''` (picked for the device) | on `applyModel()` (loads "this device") |
| `downloadPolicy` | `'ask'` | at once (`ai.setDownloadPolicy`) |
| `systemPrompt` | `''` | next request |
| `temperature`, `topP`, `topK`, `minP` | `0.7`, `0.9`, `40`, `0` | next request |
| `maxTokens` | `1024` (`0` = no limit) | next request |
| `presencePenalty`, `frequencyPenalty`, `repeatPenalty` | `0`, `0`, `1.1` | next request |
| `seed`, `stop` | `null`, `[]` | next request |
| `effort`, `speed` | `null` (provider default), `'standard'` | next request, API keys and accounts ([Cloud options](./cloud-options.md)) |

```tsx
const { settings, set } = useAISettings();
<input type="range" min={0} max={2} step={0.1} value={settings.temperature} onChange={e => set({ temperature: +e.target.value })} />
```

Settings are kept in the browser only when the user allowed "preferences" (see below).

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

`<ChatWindow>` looks and works like a chat app: replies in Markdown (bold, lists, code blocks with a Copy button, links that open only http(s) and mailto, never raw HTML) next to an avatar, your messages in bubbles, a Copy button on each reply, typing dots while a reply starts, a rounded input that grows as you type with a round send button (a stop button while a reply streams), "New chat" in the header, and a welcome with suggested prompts on an empty chat.

Under its input it shows what chat apps show next to theirs. Each control appears only where the current source supports it:

- **Model:** the key's or account's models from the provider, the agent's model setting, or, on the device, **Auto (best for this device)** and the catalog. Auto shows the model it picked. Picking one switches the source to it.
- **Effort** and **Fast:** for keys and accounts. They go with each request as `effort` and `speed` ([Cloud options](./cloud-options.md)).
- **The agent's settings:** a local agent's own modes and reasoning levels.
- **Options:** a small panel with **Creativity** (temperature) and **Reply length** (short, medium, long or no limit) for every source. On the device it also sets the model's **Context size** (up to what the model takes) and **KV cache** (`f16`, `q8_0` or `q4_0`; on WebGPU the model build sets it). Those two apply when the model loads again, on the next message: `ai.use({ kind: 'device', contextWindow, kvCacheDtype })` does the same from code.
- **Context:** how full the model's context is after the last reply, with the session's token totals in its tooltip ("estimated" for on-device engines, which report no counts).

`<ChatWindow>` keeps effort, speed, creativity and reply length in the engine's shared settings (`useAISettings`), so its controls and `<AISettingsPanel>` always show the same values, and every chat on the engine uses them. The controls' texts follow `<AIProvider locale>`. To keep them per chat instead, drive `<ChatControls>` yourself:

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

- `locale` on `<AIProvider>` picks the built-in texts: `en`, `es`, `fr`, `de`, `hi`, `mr`, `ja` or `zh` (`labelsFor(locale)` returns them).
- `labels` on `<AIProvider>` replaces any text, for example `consentAllow: 'Télécharger'` (see `defaultLabels` for every key).
- `styles.css` is optional. It defines `--uac-*` variables and `uac-` classes. Teal by default; set `<html data-theme="blue|green|amber|rose|slate">` for another accent. Light and dark follow the system; force one with `<html data-mode="light|dark">` (or `class="dark"`). Components use the system font; set `--uac-font: inherit` to use your page's font instead.

## Privacy and storage

`<PrivacyNotice>` asks once what the site may keep in the browser. There are no tracking cookies; the categories are the app's own local storage:

| Category | What | Default |
|---|---|---|
| Necessary | downloaded models, sign-ins the user started, the download answer | always on |
| Preferences | language, theme, light/dark, `useAISettings` | off until allowed |
| Saved chats | conversations your app stores | off until allowed |

Nothing optional is saved before the user chooses. Check with `allowsStorage('preferences' | 'history')`, read the choice with `getPrivacyChoice()`, and follow changes with `onPrivacyChange()`. The choice is kept under `uac:privacy`, shared by every app on the site. Render the notice at the page root: a parent with `transform` or `backdrop-filter` would pin its fixed card to that parent.

## Sign-in popups

Account sign-in opens the provider's window, which browsers allow only from a click. `<SignInPanel>`, `<AccountSwitcher>` and `useAccounts().signIn` are meant to be called from button handlers.

Safari (and Firefox) allow the window only when it opens directly in the click, before any `await`. `ai.signIn()`, `ai.addAccount()` and the hooks open it first thing for you. If your handler awaits something before signing in, call `const release = ai.prepareSignIn('openrouter')` first (synchronously), and `release()` if you end up not signing in.
