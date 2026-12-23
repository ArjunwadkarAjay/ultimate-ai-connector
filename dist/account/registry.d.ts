import type { AccountProvider } from './types.js';
/**
 * Providers users can sign in with. Each one implements `AccountProvider`; to add a provider,
 * implement it (usually by extending `OAuthPkceProvider` or `SdkProvider`) and add it here or
 * with `registerAccountProvider()`.
 */
export declare const KNOWN_ACCOUNTS: AccountProvider[];
export declare function getAccountProvider(name: string): AccountProvider | undefined;
/** Add (or replace) a provider, e.g. one your app defines. */
export declare function registerAccountProvider(provider: AccountProvider): void;
export declare function requireAccountProvider(name: string): AccountProvider;
