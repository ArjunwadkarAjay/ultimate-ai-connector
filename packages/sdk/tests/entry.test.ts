import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

describe('@ultimate-ai-connector/sdk entry package', () => {
    it('maps every runtime to the right platform build', () => {
        const main = pkg.exports['.'];
        for (const condition of ['browser', 'worker', 'default']) expect(main[condition].default).toBe('./lib/browser.js');
        for (const condition of ['node', 'deno', 'bun']) expect(main[condition].default).toBe('./lib/node.js');
        for (const condition of ['edge-light', 'workerd']) expect(main[condition]).toBe('./lib/unsupported.js');
        expect(Object.keys(pkg.exports)).toEqual(['.']); // one engine: tasks are part of it
    });

    it('ships only files that exist, with matching type declarations', () => {
        const files = new Set<string>();
        const walk = (value: unknown) => {
            if (typeof value === 'string') files.add(value);
            else if (value && typeof value === 'object') Object.values(value).forEach(walk);
        };
        walk(pkg.exports);
        for (const file of files) expect(existsSync(path.join(root, file)), file).toBe(true);
        for (const name of ['browser', 'node']) {
            const code = (file: string) => readFileSync(path.join(root, file), 'utf8').replace(/^\/\/.*\n/gm, '').trim();
            expect(code(`lib/${name}.d.ts`)).toBe(code(`lib/${name}.js`));
        }
    });

    it('installs only the platform the app needs (optional peers, no bundled platforms)', () => {
        expect(pkg.dependencies).toEqual({ '@ultimate-ai-connector/core': 'workspace:^' });
        expect(pkg.optionalDependencies).toBeUndefined();
        for (const peer of ['@ultimate-ai-connector/browser', '@ultimate-ai-connector/node']) {
            expect(pkg.peerDependenciesMeta[peer].optional).toBe(true);
        }
    });

    it('fails with a clear message on unsupported runtimes', async () => {
        await expect(import(path.join(root, 'lib/unsupported.js'))).rejects.toThrow(/Node.js, Bun or Deno/);
    });
});
