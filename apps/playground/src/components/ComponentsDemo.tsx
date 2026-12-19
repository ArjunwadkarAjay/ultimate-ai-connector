import { useState } from 'react';
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import { AccountSwitcher, AIChat, AIProvider, AISettingsPanel, Loader, ModelStatus, SignInPanel, SourcePicker, useAI, useAIState } from '@ultimate-ai-connector/react';
import { usePrefs } from '@/prefsContext';
import '@ultimate-ai-connector/react/styles.css';
import { storageOptions } from '../lib/storageSetting';

/**
 * The ready-made React components from @ultimate-ai-connector/react, on an engine of their own:
 * choose a source (device, browser AI, key, accounts, local agent), watch its state, and chat.
 * The chat always asks before downloading a model.
 */
export function ComponentsDemo() {
    // One engine for this tab, created once. Downloads ask first here (the chat would set 'ask' anyway).
    const { lang } = usePrefs();
    const [engine] = useState(() => new UltimateAIConnector({ storage: storageOptions(), downloadPolicy: 'ask' }));
    return (
        <AIProvider engine={engine} locale={lang}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2" data-testid="components-demo">
                <section className="min-w-0 rounded-xl border border-border bg-background/60 p-4 space-y-3 lg:col-span-2" data-testid="demo-aichat">
                    <h2 className="text-lg font-semibold">All-in-one chat</h2>
                    <p className="text-sm text-muted-foreground"><code>&lt;AIChat /&gt;</code>: a sign-in page until a source is ready, a loader while the model loads, then the chat with settings.</p>
                    <AIChat />
                </section>
                <section className="min-w-0 rounded-xl border border-border bg-background/60 p-4 space-y-3">
                    <h2 className="text-lg font-semibold">Sign-in page</h2>
                    <p className="text-sm text-muted-foreground"><code>&lt;SignInPanel /&gt;</code>: saved accounts first, then &quot;Continue with…&quot;, then the ways without an account.</p>
                    <SignInPanel />
                </section>
                <section className="min-w-0 rounded-xl border border-border bg-background/60 p-4 space-y-3">
                    <h2 className="text-lg font-semibold">Every engine setting</h2>
                    <p className="text-sm text-muted-foreground"><code>&lt;AISettingsPanel /&gt;</code> and <code>useAISettings()</code>: shared by every chat on the engine.</p>
                    <AISettingsPanel />
                    <h3 className="text-sm font-semibold pt-2">Loader</h3>
                    <div className="flex flex-wrap gap-6"><Loader size="sm" label="Thinking…" /><Loader label="Downloading model" progress={0.42} /></div>
                </section>
                <section className="min-w-0 rounded-xl border border-border bg-background/60 p-4 space-y-3">
                    <h2 className="text-lg font-semibold">Where the AI runs</h2>
                    <p className="text-sm text-muted-foreground">&lt;SourcePicker /&gt;: switch at any time with <code>ai.use(source)</code>.</p>
                    <SourcePicker />
                </section>
                <section className="min-w-0 rounded-xl border border-border bg-background/60 p-4 space-y-3">
                    <h2 className="text-lg font-semibold">Accounts on this device</h2>
                    <p className="text-sm text-muted-foreground">&lt;AccountSwitcher /&gt;: several accounts per provider.</p>
                    <AccountSwitcher />
                </section>
                <section className="min-w-0 rounded-xl border border-border bg-background/60 p-4 space-y-3">
                    <h2 className="text-lg font-semibold">State</h2>
                    <p className="text-sm text-muted-foreground">&lt;ModelStatus /&gt; and <code>useAIState()</code>.</p>
                    <ModelStatus />
                    <StateDump />
                </section>
            </div>
        </AIProvider>
    );
}

function StateDump() {
    const ai = useAI();
    const state = useAIState();
    const view = { status: state.status, source: state.source, progress: state.progress, download: state.download, accountId: state.accountId, generating: state.generating, tasks: state.tasks, model: state.config?.model.name, error: state.error?.message, downloadPolicy: ai.getDownloadPolicy() };
    return <pre className="text-xs bg-secondary/40 rounded-md p-3 overflow-auto max-h-64">{JSON.stringify(view, null, 2)}</pre>;
}
