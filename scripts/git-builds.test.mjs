import { describe, expect, it } from 'vitest';
import { branchFor, forGit } from './git-builds.mjs';

describe('git builds', () => {
    it('names one branch per package and channel', () => {
        expect(branchFor('@ultimate-ai-connector/core', 'main')).toBe('pkg/core');
        expect(branchFor('@ultimate-ai-connector/bridge-client', 'dev')).toBe('pkg-dev/bridge-client');
    });

    it('takes sibling packages from their branches and leaves nothing to build on install', () => {
        const manifest = forGit({
            name: '@ultimate-ai-connector/bridge',
            version: '0.1.0-beta.3',
            dependencies: { ws: '8.23.1', '@ultimate-ai-connector/core': '^0.1.0-beta.3' },
            optionalDependencies: { '@ultimate-ai-connector/node': '^0.1.0-beta.3' },
            peerDependencies: { '@ultimate-ai-connector/browser': '>=0.1.0-0' },
            devDependencies: { typescript: '5' },
            scripts: { prepare: 'tsc -b' },
        }, { channelName: 'dev', specBase: 'github:o/r' });
        expect(manifest.dependencies).toEqual({ ws: '8.23.1', '@ultimate-ai-connector/core': 'github:o/r#pkg-dev/core' });
        expect(manifest.optionalDependencies).toEqual({ '@ultimate-ai-connector/node': 'github:o/r#pkg-dev/node' });
        // A peer is whatever the app installed, from git or npm: its range stays.
        expect(manifest.peerDependencies).toEqual({ '@ultimate-ai-connector/browser': '>=0.1.0-0' });
        expect(manifest.scripts).toBeUndefined();
        expect(manifest.devDependencies).toBeUndefined();
        expect(manifest.gitBuild).toEqual({ channel: 'dev' });
        expect(manifest.version).toBe('0.1.0-beta.3');
    });
});
