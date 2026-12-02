import { describe, expect, it } from 'vitest';
import { withPinnedRevision } from '../../src/tasks/TaskEngine.js';

describe('withPinnedRevision (transformers.js 4.x pinning workaround)', () => {
    it('bakes the revision into the URL template only while loading', async () => {
        const t = { env: { remotePathTemplate: '{model}/resolve/{revision}/' } };
        const seen = await withPinnedRevision(t, 'abc/1', async () => t.env.remotePathTemplate);
        expect(seen).toBe('{model}/resolve/abc%2F1/');
        expect(t.env.remotePathTemplate).toBe('{model}/resolve/{revision}/');
    });

    it('restores the template after a failed load', async () => {
        const t = { env: { remotePathTemplate: '{model}/resolve/{revision}/' } };
        await expect(withPinnedRevision(t, 'abc', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
        expect(t.env.remotePathTemplate).toBe('{model}/resolve/{revision}/');
        await expect(withPinnedRevision(t, 'def', async () => t.env.remotePathTemplate)).resolves.toBe('{model}/resolve/def/');
    });

    it('serialises concurrent pinned loads', async () => {
        const t = { env: { remotePathTemplate: '{model}/resolve/{revision}/' } };
        const order: string[] = [];
        const slow = (rev: string) => withPinnedRevision(t, rev, async () => {
            order.push(`start ${t.env.remotePathTemplate}`);
            await new Promise(resolve => setTimeout(resolve, 5));
            order.push(`end ${t.env.remotePathTemplate}`);
        });
        await Promise.all([slow('a'), slow('b')]);
        expect(order).toEqual(['start {model}/resolve/a/', 'end {model}/resolve/a/', 'start {model}/resolve/b/', 'end {model}/resolve/b/']);
    });

    it('leaves main, missing env and custom templates alone', async () => {
        const t = { env: { remotePathTemplate: '{model}/resolve/{revision}/' } };
        expect(await withPinnedRevision(t, 'main', async () => t.env.remotePathTemplate)).toBe('{model}/resolve/{revision}/');
        expect(await withPinnedRevision({}, 'abc', async () => 'ok')).toBe('ok');
        const custom = { env: { remotePathTemplate: 'files/{model}/' } };
        expect(await withPinnedRevision(custom, 'abc', async () => custom.env.remotePathTemplate)).toBe('files/{model}/');
    });
});
