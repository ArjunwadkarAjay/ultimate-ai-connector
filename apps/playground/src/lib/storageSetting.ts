import type { ModelStorageOptions } from '@ultimate-ai-connector/sdk';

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

const PERSIST_KEY = 'ultimate-ai-connector.persist';
/** Keep downloaded models from being cleared: 'keep' always asks the browser, 'auto' lets the library decide, 'off' never asks. */
export type PersistSetting = 'keep' | 'auto' | 'off';

export function getPersistSetting(): PersistSetting {
    try {
        const value = localStorage.getItem(PERSIST_KEY);
        return value === 'auto' || value === 'off' ? value : 'keep';
    } catch {
        return 'keep';
    }
}

export function setPersistSetting(value: PersistSetting): void {
    try {
        localStorage.setItem(PERSIST_KEY, value);
    } catch {
        // Storage blocked (private mode): the default stays in effect.
    }
}

export function storageOptions(): ModelStorageOptions {
    const persist = getPersistSetting();
    return { sharing: getSharingSetting(), persist: persist === 'keep' ? true : persist === 'off' ? false : 'auto' };
}
