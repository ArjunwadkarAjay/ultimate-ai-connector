import type { ModelStorageOptions } from '@ultimate-ai-connector/core';

const KEY = 'ultimate-ai-connector.sharing';
export type SharingSetting = 'site-only' | 'shared';

/** Playground setting for who may reuse downloaded models (site-only unless the user opts in). */
export function getSharingSetting(): SharingSetting {
    try {
        return localStorage.getItem(KEY) === 'shared' ? 'shared' : 'site-only';
    } catch {
        return 'site-only';
    }
}

export function setSharingSetting(value: SharingSetting): void {
    try {
        localStorage.setItem(KEY, value);
    } catch {
        // Storage blocked (private mode): the default stays in effect.
    }
}

export function storageOptions(): ModelStorageOptions {
    return { sharing: getSharingSetting(), persist: 'auto' };
}
