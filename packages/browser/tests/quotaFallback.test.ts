import { describe, expect, it, vi } from 'vitest';
import { isQuotaError, removePartialDownload } from '../src/engines/WASMEngine.js';

describe('WASM storage-quota fallback helpers', () => {
    it('recognises quota failures by name or by the browsers\' message', () => {
        expect(isQuotaError(Object.assign(new Error('x'), { name: 'QuotaExceededError' }))).toBe(true);
        expect(isQuotaError(new Error('The operation failed because it would cause the application to exceed its storage quota.'))).toBe(true);
        expect(isQuotaError('QuotaExceededError: full')).toBe(true);
        expect(isQuotaError(new Error('network error'))).toBe(false);
        expect(isQuotaError(undefined)).toBe(false);
    });

    it('removes only the partly written file for that model from wllama\'s OPFS cache', async () => {
        const removeEntry = vi.fn(async () => undefined);
        const names = ['8df1_qwen2.5-1.5b-instruct-q4_k_m.gguf', '__metadata__8df1_qwen2.5-1.5b-instruct-q4_k_m.gguf', 'aa_other.gguf'];
        const dir = { removeEntry, async *entries() { for (const name of names) yield [name, {}]; } };
        const storage = { getDirectory: async () => ({ getDirectoryHandle: async () => dir }) } as unknown as StorageManager;
        const removed = await removePartialDownload('https://huggingface.co/Qwen/x/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf', storage);
        expect(removed).toBe(2);
        expect(removeEntry.mock.calls.map(c => (c as unknown[])[0])).toEqual(names.slice(0, 2));
    });

    it('never throws when there is no OPFS or no cache folder', async () => {
        expect(await removePartialDownload('https://x/m.gguf', undefined)).toBe(0);
        const storage = { getDirectory: async () => ({ getDirectoryHandle: async () => { throw new Error('NotFoundError'); } }) } as unknown as StorageManager;
        expect(await removePartialDownload('https://x/m.gguf', storage)).toBe(0);
    });
});
