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
export declare function AccountSwitcher({ className, provider, providers }: AccountSwitcherProps): import("react").JSX.Element;
