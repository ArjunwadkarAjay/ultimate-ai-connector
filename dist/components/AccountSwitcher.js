import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { KNOWN_ACCOUNTS } from '@ultimate-ai-connector/core';
import { useLabels } from '../context.js';
import { useAccounts, useAIState } from '../hooks.js';
/**
 * The user's AI accounts on this device: sign in, add another account, switch between them, remove
 * one. Signing in opens the provider's window, so the buttons must be clicked by the user.
 */
export function AccountSwitcher({ className, provider, providers }) {
    const labels = useLabels();
    const state = useAIState();
    const offered = KNOWN_ACCOUNTS.filter(p => (providers ? providers.includes(p.name) : true));
    const [picked, setPicked] = useState(provider ?? (state.source.kind === 'account' ? state.source.provider : offered[0]?.name ?? ''));
    const chosen = provider ?? picked;
    const { accounts, busy, error, signIn, addAccount, switchAccount, removeAccount } = useAccounts(provider);
    const name = (id) => KNOWN_ACCOUNTS.find(p => p.name === id)?.displayName ?? id;
    const inUse = (providerName, id) => state.source.kind === 'account' && state.source.provider === providerName && state.accountId === id && state.status === 'ready';
    const hasAccountFor = accounts.some(a => a.provider === chosen);
    return (_jsxs("div", { className: `uac-accounts ${className ?? ''}`.trim(), children: [accounts.length === 0 ? _jsx("p", { className: "uac-muted", children: labels.noAccounts }) : (_jsx("ul", { className: "uac-list", children: accounts.map(account => (_jsxs("li", { className: "uac-list__item", children: [_jsxs("span", { children: [_jsx("strong", { children: account.account?.name ?? account.account?.email ?? account.id }), _jsxs("span", { className: "uac-muted", children: [" \u00B7 ", name(account.provider), account.account?.email && account.account?.name ? ` · ${account.account.email}` : '', account.signedIn ? '' : ` · ${labels.signedOut}`] })] }), _jsxs("span", { className: "uac-actions", children: [inUse(account.provider, account.id)
                                    ? _jsx("span", { className: "uac-ok", children: labels.inUse })
                                    : account.signedIn
                                        ? _jsx("button", { type: "button", className: "uac-button", disabled: busy, onClick: () => void switchAccount(account.id, account.provider), children: labels.useThis })
                                        : _jsx("button", { type: "button", className: "uac-button", disabled: busy, onClick: () => void signIn(account.provider), children: labels.signIn }), _jsx("button", { type: "button", className: "uac-button uac-button--quiet", disabled: busy, onClick: () => void removeAccount(account.id, account.provider), "aria-label": `${labels.remove} ${account.account?.email ?? account.id}`, children: labels.remove })] })] }, `${account.provider}:${account.id}`))) })), _jsxs("div", { className: "uac-actions", children: [provider ? null : (_jsx("select", { "aria-label": labels.provider, value: chosen, onChange: event => setPicked(event.target.value), children: offered.map(p => _jsx("option", { value: p.name, children: p.displayName }, p.name)) })), hasAccountFor
                        ? _jsx("button", { type: "button", className: "uac-button", disabled: busy || !chosen, onClick: () => void addAccount(chosen), children: labels.addAccount })
                        : _jsx("button", { type: "button", className: "uac-button uac-button--primary", disabled: busy || !chosen, onClick: () => void signIn(chosen), children: labels.signIn })] }), error ? _jsx("p", { className: "uac-error", role: "alert", children: error.message }) : null] }));
}
//# sourceMappingURL=AccountSwitcher.js.map