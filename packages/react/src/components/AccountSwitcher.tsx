import { useState } from 'react';
import { KNOWN_ACCOUNTS } from '@ultimate-ai-connector/core';
import { useLabels } from '../context.js';
import { useAccounts, useAIState } from '../hooks.js';

export interface AccountSwitcherProps {
    className?: string;
    /** Only this provider's accounts. Default: a provider picker and every saved account. */
    provider?: string;
    /** Providers to offer in the picker. Default: every registered provider that works here. */
    providers?: string[];
}

/**
 * The user's AI accounts on this device: sign in, add another account, switch between them, remove
 * one. Signing in opens the provider's window, so the buttons must be clicked by the user.
 */
export function AccountSwitcher({ className, provider, providers }: AccountSwitcherProps) {
    const labels = useLabels();
    const state = useAIState();
    const offered = KNOWN_ACCOUNTS.filter(p => (providers ? providers.includes(p.name) : true));
    const [picked, setPicked] = useState(provider ?? (state.source.kind === 'account' ? state.source.provider : offered[0]?.name ?? ''));
    const chosen = provider ?? picked;
    const { accounts, busy, error, signIn, addAccount, switchAccount, removeAccount } = useAccounts(provider);
    const name = (id: string) => KNOWN_ACCOUNTS.find(p => p.name === id)?.displayName ?? id;
    const inUse = (providerName: string, id: string) => state.source.kind === 'account' && state.source.provider === providerName && state.accountId === id && state.status === 'ready';
    const hasAccountFor = accounts.some(a => a.provider === chosen);

    return (
        <div className={`uac-accounts ${className ?? ''}`.trim()}>
            {accounts.length === 0 ? <p className="uac-muted">{labels.noAccounts}</p> : (
                <ul className="uac-list">
                    {accounts.map(account => (
                        <li key={`${account.provider}:${account.id}`} className="uac-list__item">
                            <span>
                                <strong>{account.account?.name ?? account.account?.email ?? account.id}</strong>
                                <span className="uac-muted"> · {name(account.provider)}{account.account?.email && account.account?.name ? ` · ${account.account.email}` : ''}{account.signedIn ? '' : ` · ${labels.signedOut}`}</span>
                            </span>
                            <span className="uac-actions">
                                {inUse(account.provider, account.id)
                                    ? <span className="uac-ok">{labels.inUse}</span>
                                    : account.signedIn
                                        ? <button type="button" className="uac-button" disabled={busy} onClick={() => void switchAccount(account.id, account.provider)}>{labels.useThis}</button>
                                        : <button type="button" className="uac-button" disabled={busy} onClick={() => void signIn(account.provider)}>{labels.signIn}</button>}
                                <button type="button" className="uac-button uac-button--quiet" disabled={busy} onClick={() => void removeAccount(account.id, account.provider)} aria-label={`${labels.remove} ${account.account?.email ?? account.id}`}>{labels.remove}</button>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            <div className="uac-actions">
                {provider ? null : (
                    <select aria-label={labels.provider} value={chosen} onChange={event => setPicked(event.target.value)}>
                        {offered.map(p => <option key={p.name} value={p.name}>{p.displayName}</option>)}
                    </select>
                )}
                {hasAccountFor
                    ? <button type="button" className="uac-button" disabled={busy || !chosen} onClick={() => void addAccount(chosen)}>{labels.addAccount}</button>
                    : <button type="button" className="uac-button uac-button--primary" disabled={busy || !chosen} onClick={() => void signIn(chosen)}>{labels.signIn}</button>}
            </div>
            {error ? <p className="uac-error" role="alert">{error.message}</p> : null}
        </div>
    );
}
