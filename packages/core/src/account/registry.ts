import { ChatGptProvider } from './providers/chatgpt.js';
import { OpenRouterProvider } from './providers/openrouter.js';
import { PuterProvider } from './providers/puter.js';
import type { AccountProvider } from './types.js';

/**
 * Providers users can sign in with. Each one implements `AccountProvider`; to add a provider,
 * implement it (usually by extending `OAuthPkceProvider` or `SdkProvider`) and add it here or
 * with `registerAccountProvider()`.
 */
export const KNOWN_ACCOUNTS: AccountProvider[] = [new OpenRouterProvider(), new PuterProvider(), new ChatGptProvider()];

export function getAccountProvider(name: string): AccountProvider | undefined {
    return KNOWN_ACCOUNTS.find(provider => provider.name === name);
}

/** Add (or replace) a provider, e.g. one your app defines. */
export function registerAccountProvider(provider: AccountProvider): void {
    const index = KNOWN_ACCOUNTS.findIndex(known => known.name === provider.name);
    if (index >= 0) KNOWN_ACCOUNTS[index] = provider;
    else KNOWN_ACCOUNTS.push(provider);
}

export function requireAccountProvider(name: string): AccountProvider {
    const provider = getAccountProvider(name);
    if (!provider) throw new Error(`Unknown account provider "${name}". Known: ${KNOWN_ACCOUNTS.map(p => p.name).join(', ')}.`);
    return provider;
}
