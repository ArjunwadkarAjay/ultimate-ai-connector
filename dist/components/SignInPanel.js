import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { useAI, useLabels } from '../context.js';
import { useAccounts, useAIState, useSources } from '../hooks.js';
import { format, formatSize } from '../labels.js';
import { ApiKeyForm } from './ApiKeyForm.js';
import { AgentConnect } from './AgentConnect.js';
import { Loader } from './Loader.js';
const ALL = ['account', 'device', 'browser', 'key', 'agent'];
const svg = (path) => (_jsx("svg", { className: "uac-signin__icon", viewBox: "0 0 24 24", width: "18", height: "18", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: path }));
const ICONS = {
    device: svg(_jsxs(_Fragment, { children: [_jsx("rect", { x: "5", y: "5", width: "14", height: "14", rx: "2" }), _jsx("rect", { x: "9", y: "9", width: "6", height: "6", rx: "1" }), _jsx("path", { d: "M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" })] })),
    browser: svg(_jsxs(_Fragment, { children: [_jsx("circle", { cx: "12", cy: "12", r: "9" }), _jsx("path", { d: "M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" })] })),
    key: svg(_jsxs(_Fragment, { children: [_jsx("circle", { cx: "8", cy: "15", r: "4" }), _jsx("path", { d: "m10.8 12.2 8.7-8.7M17 6l2.5 2.5M14.5 8.5 17 11" })] })),
    agent: svg(_jsxs(_Fragment, { children: [_jsx("rect", { x: "3", y: "4", width: "18", height: "13", rx: "2" }), _jsx("path", { d: "m7 9 2.5 2L7 13M12 13h4M8 21h8" })] })),
};
const chevron = svg(_jsx("path", { d: "m9 6 6 6-6 6" }));
/** Two letters for an avatar: "Ada Lovelace" → "AL", "ada@x.dev" → "A". */
function initials(text) {
    const words = text.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
    return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase();
}
/** A stable hue per provider/account, for avatars. */
function hue(text) {
    let h = 0;
    for (const ch of text)
        h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
}
/**
 * A sign-in page for AI, like the "Continue with…" pages of apps: the user's saved accounts first
 * (one click to continue, several per provider), then each account provider, and below an "or"
 * the ways that need no account: this device, the browser's AI, an API key or a local agent.
 */
export function SignInPanel({ className, logo, title, subtitle, kinds = ALL, accountProviders, keyForm, onConnected, footer }) {
    const engine = useAI();
    const labels = useLabels();
    const state = useAIState();
    const { sources } = useSources();
    const { accounts, busy: accountBusy, error: accountError, signIn, switchAccount } = useAccounts();
    const [open, setOpen] = useState(null);
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');
    const providers = (sources?.accountProviders ?? []).filter(p => (accountProviders ? accountProviders.includes(p.name) : true));
    const providerName = (name) => providers.find(p => p.name === name)?.displayName ?? sources?.accountProviders.find(p => p.name === name)?.displayName ?? name;
    const saved = accounts.filter(a => providers.some(p => p.name === a.provider));
    const loading = state.status === 'loading';
    const run = async (id, kind, work) => {
        setBusy(id);
        setError('');
        try {
            await work();
            onConnected?.(kind);
        }
        catch (caught) {
            const failure = caught instanceof Error ? caught : new Error(String(caught));
            setError(kind === 'device' || kind === 'browser' ? describeLoadError(failure, labels) : failure.message);
        }
        finally {
            setBusy(null);
        }
    };
    // useAccounts reports its own errors instead of throwing, so check the state after it.
    const viaAccount = (id, work) => run(id, 'account', async () => {
        await work();
        if (engine.getSource().kind !== 'account' || !engine.getAccount())
            throw new Error('');
    });
    const download = sources?.device.download;
    const deviceMeta = !sources ? labels.checking
        : !sources.device.available ? `${labels.notAvailable}${sources.device.reason ? `: ${sources.device.reason}` : ''}`
            : download ? `${download.modelName} · ${download.cached ? labels.alreadyDownloaded : `${formatSize(download.downloadMB)} ${labels.download}`}` : '';
    const browserMeta = !sources ? labels.checking : sources.browser.available ? labels.browserHint : `${labels.notAvailable}${sources.browser.reason ? `: ${sources.browser.reason}` : ''}`;
    const option = (kind, label, meta, onClick, disabled = false, badge) => (_jsxs("button", { type: "button", className: "uac-signin__option", onClick: onClick, disabled: disabled || busy !== null || loading, "data-kind": kind, children: [ICONS[kind], _jsxs("span", { className: "uac-signin__text", children: [_jsxs("span", { className: "uac-signin__label", children: [label, badge ? _jsx("span", { className: "uac-signin__badge", children: badge }) : null] }), meta ? _jsx("span", { className: "uac-signin__meta", children: meta }) : null] }), busy === kind ? _jsx("span", { className: "uac-signin__spinner", "aria-label": labels.connecting }) : chevron] }, kind));
    if (open) {
        return (_jsxs("div", { className: `uac-signin ${className ?? ''}`.trim(), children: [_jsxs("button", { type: "button", className: "uac-signin__back", onClick: () => setOpen(null), children: [svg(_jsx("path", { d: "m15 6-6 6 6 6" })), " ", labels.back] }), _jsx("h2", { className: "uac-signin__title", children: open === 'key' ? labels.useKey : labels.useAgent }), open === 'key'
                    ? _jsx(ApiKeyForm, { ...keyForm, onConnected: () => onConnected?.('key') })
                    : _jsx(AgentConnect, { onConnected: () => onConnected?.('agent') })] }));
    }
    const withoutAccount = kinds.filter(k => k !== 'account');
    // A failed load moves the chat to the loader and back, which remounts this panel and loses the error
    // caught in run(), so the engine's own error state is shown too.
    const loadError = state.status === 'error' && state.error ? describeLoadError(state.error, labels) : '';
    const shownError = error || loadError || accountError?.message || '';
    return (_jsxs("div", { className: `uac-signin ${className ?? ''}`.trim(), "data-testid": "uac-signin", children: [logo ? _jsx("div", { className: "uac-signin__logo", children: logo }) : null, _jsx("h2", { className: "uac-signin__title", children: title ?? labels.signInTitle }), _jsx("p", { className: "uac-signin__subtitle", children: subtitle ?? labels.signInSubtitle }), kinds.includes('account') ? (_jsxs(_Fragment, { children: [saved.length > 0 ? (_jsxs("div", { className: "uac-signin__group", role: "group", "aria-label": labels.yourAccounts, children: [_jsx("p", { className: "uac-signin__heading", children: labels.yourAccounts }), saved.map(account => {
                                const who = account.account?.name ?? account.account?.email ?? account.id;
                                const id = `${account.provider}:${account.id}`;
                                return (_jsxs("button", { type: "button", className: "uac-signin__account", disabled: busy !== null || accountBusy || loading, onClick: () => void viaAccount(id, () => (account.signedIn ? switchAccount(account.id, account.provider) : signIn(account.provider))), children: [_jsx("span", { className: "uac-signin__avatar", style: { ['--uac-hue']: hue(id) }, "aria-hidden": "true", children: initials(who) }), _jsxs("span", { className: "uac-signin__text", children: [_jsx("span", { className: "uac-signin__label", children: format(labels.continueAs, { name: who }) }), _jsxs("span", { className: "uac-signin__meta", children: [providerName(account.provider), account.account?.email && account.account.name ? ` · ${account.account.email}` : '', account.signedIn ? '' : ` · ${labels.signedOut}`] })] }), busy === id ? _jsx("span", { className: "uac-signin__spinner", "aria-label": labels.connecting }) : chevron] }, id));
                            })] })) : null, _jsx("div", { className: "uac-signin__group", children: providers.map(p => {
                            const id = `new:${p.name}`;
                            const has = saved.some(a => a.provider === p.name);
                            return (_jsxs("button", { type: "button", className: "uac-signin__provider", disabled: busy !== null || accountBusy || loading, onClick: () => {
                                    // Open the sign-in window in the click itself (Safari blocks it after an await).
                                    const release = has ? engine.prepareSignIn(p.name) : () => undefined;
                                    void viaAccount(id, async () => {
                                        if (has) {
                                            await engine.use({ kind: 'account', provider: p.name }, { load: false });
                                            await engine.addAccount();
                                        }
                                        else
                                            await signIn(p.name);
                                    }).finally(release);
                                }, children: [_jsx("span", { className: "uac-signin__avatar uac-signin__avatar--provider", style: { ['--uac-hue']: hue(p.name) }, "aria-hidden": "true", children: p.displayName.slice(0, 1) }), _jsx("span", { className: "uac-signin__label", children: format(has ? labels.addAccountWith : labels.continueWith, { provider: p.displayName }) }), busy === id ? _jsx("span", { className: "uac-signin__spinner", "aria-label": labels.connecting }) : null] }, p.name));
                        }) }), withoutAccount.length > 0 ? _jsx("div", { className: "uac-signin__divider", role: "separator", children: _jsx("span", { children: labels.or }) }) : null] })) : null, _jsx("div", { className: "uac-signin__group", children: withoutAccount.map(kind => {
                    if (kind === 'device')
                        return option('device', labels.useDevice, deviceMeta, () => void run('device', 'device', () => engine.use({ kind: 'device' })), sources?.device.available === false, download?.cached ? labels.ready : undefined);
                    if (kind === 'browser')
                        return option('browser', labels.useBrowser, browserMeta, () => void run('browser', 'browser', () => engine.use({ kind: 'browser' })), sources?.browser.available === false);
                    if (kind === 'key')
                        return option('key', labels.useKey, labels.keyHint, () => setOpen('key'));
                    return option('agent', labels.useAgent, sources?.agent.paired ? labels.agentPaired : labels.agentHint, () => setOpen('agent'));
                }) }), loading && state.progress ? (_jsx(Loader, { className: "uac-signin__progress", label: state.progress.text, progress: state.progress.progress })) : null, shownError ? _jsx("p", { className: "uac-error", role: "alert", children: shownError }) : null, footer === undefined ? _jsx("p", { className: "uac-signin__footer", children: labels.signInFooter }) : footer] }));
}
/** A failed load in words a user can act on: network and storage failures say so instead of the browser's own wording. */
export function describeLoadError(error, labels) {
    const message = error.message || String(error);
    if (/no space|quota|not enough (storage|space)|disk is full/i.test(`${error.name} ${message}`))
        return labels.noSpace;
    if (/failed to fetch|networkerror|network error|load failed|err_|fetch.*(abort|fail)/i.test(message))
        return labels.downloadFailed;
    return format(labels.loadFailed, { reason: message });
}
//# sourceMappingURL=SignInPanel.js.map