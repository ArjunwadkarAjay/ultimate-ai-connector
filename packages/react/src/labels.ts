/** Every text the components show. Pass a part of it to `<AIProvider labels={…}>` to change wording or translate. */
export const defaultLabels = {
    // Sources
    device: 'This device',
    browser: 'Browser AI',
    key: 'API key',
    account: 'Account',
    agent: 'Local agent',
    useThis: 'Use this',
    inUse: 'In use',
    notAvailable: 'Not available',
    checking: 'Checking…',
    alreadyDownloaded: 'already downloaded',
    download: 'download',
    deviceHint: 'Runs privately on this device; works offline after the first download.',
    browserHint: 'Uses the AI built into this browser. Nothing to download.',
    // Status
    idle: 'Not loaded',
    loading: 'Loading…',
    ready: 'Ready',
    error: 'Error',
    'needs-consent': 'Waiting for download permission',
    'needs-sign-in': 'Sign in to continue',
    // Download consent
    consentTitle: 'Download an AI model?',
    consentBody: '{model} ({size}) will be downloaded once and kept on this device so it can run privately.',
    consentLicense: 'Licence: {license}',
    consentRemember: "Don't ask again on this site",
    consentAllow: 'Download',
    consentDecline: 'Not now',
    // Key
    provider: 'Provider',
    apiKey: 'API key',
    model: 'Model',
    modelPlaceholder: 'Provider default',
    baseUrl: 'Server URL',
    rememberKey: 'Remember this key on this device',
    connect: 'Connect',
    connecting: 'Connecting…',
    connected: 'Connected',
    keyHint: 'Your key is sent only to the provider you choose.',
    // Accounts
    signIn: 'Sign in',
    addAccount: 'Add another account',
    signOut: 'Sign out',
    remove: 'Remove',
    signedOut: 'signed out',
    noAccounts: 'No accounts yet.',
    // Agent
    bridgeStart: 'Start the bridge on your computer:',
    copy: 'Copy',
    copied: 'Copied',
    pairingCode: 'Pairing code',
    pair: 'Pair',
    refresh: 'Check again',
    noAgents: 'No agents found.',
    // Chat
    chatPlaceholder: 'Message…',
    send: 'Send',
    stop: 'Stop',
    clear: 'Clear',
    you: 'You',
    assistant: 'AI',
};

export type Labels = typeof defaultLabels;

/** Fill `{name}` placeholders. */
export function format(template: string, values: Record<string, string | number | undefined>): string {
    return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

/** "850 MB" / "1.6 GB". */
export function formatSize(mb: number): string {
    if (!mb) return '?';
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}
