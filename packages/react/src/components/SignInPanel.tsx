import { useState, type ReactNode } from 'react';
import type { AISourceKind } from '@ultimate-ai-connector/core';
import { useAI, useLabels } from '../context.js';
import { useAccounts, useAIState, useSources } from '../hooks.js';
import { format, formatSize, type Labels } from '../labels.js';
import { ApiKeyForm, type ApiKeyFormProps } from './ApiKeyForm.js';
import { AgentConnect } from './AgentConnect.js';
import { Loader } from './Loader.js';

export interface SignInPanelProps {
    className?: string;
    /** Shown above the title, e.g. your app's logo. */
    logo?: ReactNode;
    /** Replace the title / subtitle. */
    title?: ReactNode;
    subtitle?: ReactNode;
    /** Which ways to offer, in this order. Default: account, device, browser, key, agent. */
    kinds?: AISourceKind[];
    /** Account providers to offer. Default: every provider that works here. */
    accountProviders?: string[];
    /** Props for the key form. */
    keyForm?: Omit<ApiKeyFormProps, 'className' | 'onConnected'>;
    /** Called once a source is ready to use. */
    onConnected?: (kind: AISourceKind) => void;
    /** Shown under the options. Default: a privacy note. Pass null for none. */
    footer?: ReactNode;
}

const ALL: AISourceKind[] = ['account', 'device', 'browser', 'key', 'agent'];

const svg = (path: ReactNode) => (
    <svg className="uac-signin__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>
);
const ICONS: Record<Exclude<AISourceKind, 'account'>, ReactNode> = {
    device: svg(<><rect x="5" y="5" width="14" height="14" rx="2" /><rect x="9" y="9" width="6" height="6" rx="1" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></>),
    browser: svg(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>),
    key: svg(<><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 8.7-8.7M17 6l2.5 2.5M14.5 8.5 17 11" /></>),
    agent: svg(<><rect x="3" y="4" width="18" height="13" rx="2" /><path d="m7 9 2.5 2L7 13M12 13h4M8 21h8" /></>),
};
const chevron = svg(<path d="m9 6 6 6-6 6" />);

/** Two letters for an avatar: "Ada Lovelace" → "AL", "ada@x.dev" → "A". */
function initials(text: string): string {
    const words = text.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
    return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase();
}
/** A stable hue per provider/account, for avatars. */
function hue(text: string): number {
    let h = 0;
    for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
}

/**
 * A sign-in page for AI, like the "Continue with…" pages of apps: the user's saved accounts first
 * (one click to continue, several per provider), then each account provider, and below an "or"
 * the ways that need no account: this device, the browser's AI, an API key or a local agent.
 */
export function SignInPanel({ className, logo, title, subtitle, kinds = ALL, accountProviders, keyForm, onConnected, footer }: SignInPanelProps) {
    const engine = useAI();
    const labels = useLabels();
    const state = useAIState();
    const { sources } = useSources();
    const { accounts, busy: accountBusy, error: accountError, signIn, switchAccount } = useAccounts();
    const [open, setOpen] = useState<'key' | 'agent' | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState('');

    const providers = (sources?.accountProviders ?? []).filter(p => (accountProviders ? accountProviders.includes(p.name) : true));
    const providerName = (name: string) => providers.find(p => p.name === name)?.displayName ?? sources?.accountProviders.find(p => p.name === name)?.displayName ?? name;
    const saved = accounts.filter(a => providers.some(p => p.name === a.provider));
    const loading = state.status === 'loading';

    const run = async (id: string, kind: AISourceKind, work: () => Promise<unknown>) => {
        setBusy(id);
        setError('');
        try {
            await work();
            onConnected?.(kind);
        } catch (caught) {
            const failure = caught instanceof Error ? caught : new Error(String(caught));
            setError(kind === 'device' || kind === 'browser' ? describeLoadError(failure, labels) : failure.message);
        } finally {
            setBusy(null);
        }
    };
    // useAccounts reports its own errors instead of throwing, so check the state after it.
    const viaAccount = (id: string, work: () => Promise<void>) => run(id, 'account', async () => {
        await work();
        if (engine.getSource().kind !== 'account' || !engine.getAccount()) throw new Error('');
    });

    const download = sources?.device.download;
    const deviceMeta = !sources ? labels.checking
        : !sources.device.available ? `${labels.notAvailable}${sources.device.reason ? `: ${sources.device.reason}` : ''}`
        : download ? `${download.modelName} · ${download.cached ? labels.alreadyDownloaded : `${formatSize(download.downloadMB)} ${labels.download}`}` : '';
    const browserMeta = !sources ? labels.checking : sources.browser.available ? labels.browserHint : `${labels.notAvailable}${sources.browser.reason ? `: ${sources.browser.reason}` : ''}`;

    const option = (kind: Exclude<AISourceKind, 'account'>, label: string, meta: string, onClick: () => void, disabled = false, badge?: string) => (
        <button key={kind} type="button" className="uac-signin__option" onClick={onClick} disabled={disabled || busy !== null || loading} data-kind={kind}>
            {ICONS[kind]}
            <span className="uac-signin__text">
                <span className="uac-signin__label">{label}{badge ? <span className="uac-signin__badge">{badge}</span> : null}</span>
                {meta ? <span className="uac-signin__meta">{meta}</span> : null}
            </span>
            {busy === kind ? <span className="uac-signin__spinner" aria-label={labels.connecting} /> : chevron}
        </button>
    );

    if (open) {
        return (
            <div className={`uac-signin ${className ?? ''}`.trim()}>
                <button type="button" className="uac-signin__back" onClick={() => setOpen(null)}>
                    {svg(<path d="m15 6-6 6 6 6" />)} {labels.back}
                </button>
                <h2 className="uac-signin__title">{open === 'key' ? labels.useKey : labels.useAgent}</h2>
                {open === 'key'
                    ? <ApiKeyForm {...keyForm} onConnected={() => onConnected?.('key')} />
                    : <AgentConnect onConnected={() => onConnected?.('agent')} />}
            </div>
        );
    }

    const withoutAccount = kinds.filter(k => k !== 'account');
    // A failed load moves the chat to the loader and back, which remounts this panel and loses the error
    // caught in run(), so the engine's own error state is shown too.
    const loadError = state.status === 'error' && state.error ? describeLoadError(state.error, labels) : '';
    const shownError = error || loadError || accountError?.message || '';

    return (
        <div className={`uac-signin ${className ?? ''}`.trim()} data-testid="uac-signin">
            {logo ? <div className="uac-signin__logo">{logo}</div> : null}
            <h2 className="uac-signin__title">{title ?? labels.signInTitle}</h2>
            <p className="uac-signin__subtitle">{subtitle ?? labels.signInSubtitle}</p>

            {kinds.includes('account') ? (
                <>
                    {saved.length > 0 ? (
                        <div className="uac-signin__group" role="group" aria-label={labels.yourAccounts}>
                            <p className="uac-signin__heading">{labels.yourAccounts}</p>
                            {saved.map(account => {
                                const who = account.account?.name ?? account.account?.email ?? account.id;
                                const id = `${account.provider}:${account.id}`;
                                return (
                                    <button key={id} type="button" className="uac-signin__account" disabled={busy !== null || accountBusy || loading}
                                        onClick={() => void viaAccount(id, () => (account.signedIn ? switchAccount(account.id, account.provider) : signIn(account.provider)))}>
                                        <span className="uac-signin__avatar" style={{ ['--uac-hue' as string]: hue(id) }} aria-hidden="true">{initials(who)}</span>
                                        <span className="uac-signin__text">
                                            <span className="uac-signin__label">{format(labels.continueAs, { name: who })}</span>
                                            <span className="uac-signin__meta">{providerName(account.provider)}{account.account?.email && account.account.name ? ` · ${account.account.email}` : ''}{account.signedIn ? '' : ` · ${labels.signedOut}`}</span>
                                        </span>
                                        {busy === id ? <span className="uac-signin__spinner" aria-label={labels.connecting} /> : chevron}
                                    </button>
                                );
                            })}
                        </div>
                    ) : null}
                    <div className="uac-signin__group">
                        {providers.map(p => {
                            const id = `new:${p.name}`;
                            const has = saved.some(a => a.provider === p.name);
                            return (
                                <button key={p.name} type="button" className="uac-signin__provider" disabled={busy !== null || accountBusy || loading}
                                    onClick={() => {
                                        // Open the sign-in window in the click itself (Safari blocks it after an await).
                                        const release = has ? engine.prepareSignIn(p.name) : () => undefined;
                                        void viaAccount(id, async () => {
                                            if (has) { await engine.use({ kind: 'account', provider: p.name }, { load: false }); await engine.addAccount(); } else await signIn(p.name);
                                        }).finally(release);
                                    }}>
                                    <span className="uac-signin__avatar uac-signin__avatar--provider" style={{ ['--uac-hue' as string]: hue(p.name) }} aria-hidden="true">{p.displayName.slice(0, 1)}</span>
                                    <span className="uac-signin__label">{format(has ? labels.addAccountWith : labels.continueWith, { provider: p.displayName })}</span>
                                    {busy === id ? <span className="uac-signin__spinner" aria-label={labels.connecting} /> : null}
                                </button>
                            );
                        })}
                    </div>
                    {withoutAccount.length > 0 ? <div className="uac-signin__divider" role="separator"><span>{labels.or}</span></div> : null}
                </>
            ) : null}

            <div className="uac-signin__group">
                {withoutAccount.map(kind => {
                    if (kind === 'device') return option('device', labels.useDevice, deviceMeta,
                        () => void run('device', 'device', () => engine.use({ kind: 'device' })), sources?.device.available === false,
                        download?.cached ? labels.ready : undefined);
                    if (kind === 'browser') return option('browser', labels.useBrowser, browserMeta,
                        () => void run('browser', 'browser', () => engine.use({ kind: 'browser' })), sources?.browser.available === false);
                    if (kind === 'key') return option('key', labels.useKey, labels.keyHint, () => setOpen('key'));
                    return option('agent', labels.useAgent, sources?.agent.paired ? labels.agentPaired : labels.agentHint, () => setOpen('agent'));
                })}
            </div>

            {loading && state.progress ? (
                <Loader className="uac-signin__progress" label={state.progress.text} progress={state.progress.progress} />
            ) : null}
            {shownError ? <p className="uac-error" role="alert">{shownError}</p> : null}
            {footer === undefined ? <p className="uac-signin__footer">{labels.signInFooter}</p> : footer}
        </div>
    );
}

/** A failed load in words a user can act on: network and storage failures say so instead of the browser's own wording. */
export function describeLoadError(error: Error, labels: Labels): string {
    const message = error.message || String(error);
    if (/no space|quota|not enough (storage|space)|disk is full/i.test(`${error.name} ${message}`)) return labels.noSpace;
    if (/failed to fetch|networkerror|network error|load failed|err_|fetch.*(abort|fail)/i.test(message)) return labels.downloadFailed;
    return format(labels.loadFailed, { reason: message });
}
