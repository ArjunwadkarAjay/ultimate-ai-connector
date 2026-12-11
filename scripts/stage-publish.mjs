#!/usr/bin/env node
/**
 * Stage every public package on npm for a maintainer to approve.
 *
 * The npm token is staging-only, so versions are not published directly: `npm stage publish`
 * uploads each one to npm's staging area, and a maintainer approves it on npmjs.com (or with
 * `npm stage approve <stage-id>`), passing 2FA there. Approving makes the version public.
 *
 * Each package is packed with `pnpm pack` first, which turns `workspace:^` dependencies into real
 * version ranges, then the tarball is staged. Packages whose version is already on npm, or
 * already staged, are skipped, so re-running is safe.
 *
 * Needs npm 11.21.3 or later (`npm stage`). Usage: node scripts/stage-publish.mjs [--dry-run]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Dependencies first, so approving in this order never leaves a published package with a missing dependency.
const PACKAGES = ['bridge-client', 'core', 'browser', 'node', 'bridge', 'ultimate-ai-connector'];
const dryRun = process.argv.includes('--dry-run');

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...opts });
const quiet = (cmd, args) => {
    try {
        return execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
        return null;
    }
};

// While the changesets pre-release mode is on, versions go to its tag (beta); otherwise to latest.
const pre = existsSync(path.join(root, '.changeset', 'pre.json')) ? JSON.parse(readFileSync(path.join(root, '.changeset', 'pre.json'), 'utf8')) : null;
const distTag = (version) => (version.includes('-') ? (pre?.mode === 'pre' && pre.tag) || 'next' : 'latest');

const npmVersion = run('npm', ['--version']).trim();
if (!quiet('npm', ['stage', '--help'])) {
    console.error(`npm ${npmVersion} has no "npm stage" command; install npm 11.21.3 or later.`);
    process.exit(1);
}

const provenance = process.env.GITHUB_ACTIONS === 'true' && process.env.NPM_CONFIG_PROVENANCE !== 'false';
const out = mkdtempSync(path.join(tmpdir(), 'uac-stage-'));
const staged = [];
try {
    for (const dir of PACKAGES) {
        const pkgDir = path.join(root, 'packages', dir);
        const { name, version, private: priv } = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
        if (priv) continue;
        if (quiet('npm', ['view', `${name}@${version}`, 'version'])?.trim() === version) {
            console.log(`skip ${name}@${version}: already on npm`);
            continue;
        }
        if (quiet('npm', ['stage', 'list', name])?.includes(version)) {
            console.log(`skip ${name}@${version}: already staged, waiting for approval`);
            continue;
        }
        const before = new Set(readdirSync(out));
        run('pnpm', ['pack', '--pack-destination', out], { cwd: pkgDir });
        const tgz = readdirSync(out).find((f) => f.endsWith('.tgz') && !before.has(f));
        if (!tgz) throw new Error(`${name}: pnpm pack produced no tarball`);
        const tag = distTag(version);
        const args = ['stage', 'publish', path.join(out, tgz), '--access', 'public', '--tag', tag];
        if (provenance) args.push('--provenance');
        if (dryRun) args.push('--dry-run');
        console.log(`\n▶ npm ${args.join(' ')}`);
        run('npm', args, { stdio: 'inherit' });
        staged.push(`${name}@${version} (${tag})`);
    }
} finally {
    rmSync(out, { recursive: true, force: true });
}

if (!staged.length) console.log('\nNothing to stage.');
else {
    console.log(`\n${dryRun ? 'Would stage' : 'Staged'} ${staged.length} package(s):\n  ${staged.join('\n  ')}`);
    if (!dryRun) console.log('\nApprove each one on npmjs.com (or `npm stage list`, then `npm stage approve <stage-id>`), in the order above.');
}
