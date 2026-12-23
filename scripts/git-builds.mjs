#!/usr/bin/env node
/**
 * Builds of every package on their own git branches, installable straight from GitHub without an
 * npm release:
 *
 *   npm i github:ArjunwadkarAjay/ultimate-ai-connector#pkg/core        (built from main)
 *   npm i github:ArjunwadkarAjay/ultimate-ai-connector#pkg-dev/core    (built from dev)
 *   npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://your-app
 *
 * npm installs a git dependency from the root of a branch, and a monorepo keeps its packages in
 * folders with no built files, so each package gets a branch holding exactly what `pnpm pack` would
 * publish. Dependencies between the packages point at the sibling branches of the same channel, so
 * one install brings matching builds. Each build is a new commit (history is never rewritten), so a
 * lockfile that pins an older build keeps working.
 *
 *   node scripts/git-builds.mjs --channel main [--push origin|<url or path>] [--spec github:owner/repo] [--out dir]
 *
 * Run `pnpm build:libs` first. Without --push it only writes the packages to --out.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCOPE = '@ultimate-ai-connector/';
const root = resolve(import.meta.dirname, '..');

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
    return pairs;
}, []));
const channel = String(args.channel ?? 'main');
if (!/^[a-z0-9][a-z0-9-]*$/.test(channel)) throw new Error(`--channel must be a short name like main or dev, not "${channel}".`);
const spec = String(args.spec ?? 'github:ArjunwadkarAjay/ultimate-ai-connector');
const out = resolve(String(args.out ?? join(tmpdir(), `uac-git-builds-${channel}`)));

/** The branch for a package in a channel: pkg/core for main, pkg-dev/core for dev. */
export function branchFor(name, channelName = channel) {
    const short = name.replace(SCOPE, '');
    return `${channelName === 'main' ? 'pkg' : `pkg-${channelName}`}/${short}`;
}

/** package.json as installed from git: siblings from their branches, nothing to build or run on install. */
export function forGit(manifest, { channelName, specBase }) {
    const result = { ...manifest };
    for (const field of ['dependencies', 'optionalDependencies']) {
        if (!result[field]) continue;
        result[field] = Object.fromEntries(Object.entries(result[field]).map(([dep, range]) => [
            dep,
            dep.startsWith(SCOPE) ? `${specBase}#${branchFor(dep, channelName)}` : range,
        ]));
    }
    // npm builds a git dependency that has a prepare script (installing its devDependencies first):
    // these are built already, so drop both.
    delete result.scripts;
    delete result.devDependencies;
    // The source commit goes in the git commit message only: a package that did not change gets no new
    // build, so lockfiles that pin it stay current.
    result.gitBuild = { channel: channelName };
    return result;
}

function run(command, commandArgs, options = {}) {
    return execFileSync(command, commandArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options }).trim();
}

function packAll() {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const tarballs = mkdtempSync(join(tmpdir(), 'uac-packs-'));
    const built = [];
    for (const dir of readdirSync(join(root, 'packages'))) {
        const packageDir = join(root, 'packages', dir);
        const manifestPath = join(packageDir, 'package.json');
        if (!existsSync(manifestPath)) continue;
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
        if (manifest.private || !manifest.name?.startsWith(SCOPE)) continue;
        // pnpm pack applies "files" and turns workspace: ranges into versions, as a publish would.
        run('pnpm', ['pack', '--pack-destination', tarballs], { cwd: packageDir });
        const tarball = readdirSync(tarballs).find(file => file.startsWith(manifest.name.slice(1).replace('/', '-') + '-'));
        const target = join(out, dir);
        mkdirSync(target, { recursive: true });
        run('tar', ['-xzf', join(tarballs, tarball), '-C', target, '--strip-components=1']);
        rmSync(join(tarballs, tarball));
        const packed = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'));
        writeFileSync(join(target, 'package.json'), `${JSON.stringify(forGit(packed, { channelName: channel, specBase: spec }), null, 2)}\n`);
        built.push({ name: manifest.name, dir: target, branch: branchFor(manifest.name) });
    }
    rmSync(tarballs, { recursive: true, force: true });
    return built;
}

/** Commit each package to its branch on top of the previous build, and push the branches that changed. */
function pushAll(built, remote, commit) {
    // A remote name of this checkout (origin in CI), or a URL or path (a local bare repository in tests).
    const remoteUrl = /[:/]/.test(remote) ? remote : run('git', ['remote', 'get-url', remote], { cwd: root });
    const work = mkdtempSync(join(tmpdir(), 'uac-git-push-'));
    const git = (...gitArgs) => run('git', gitArgs, { cwd: work });
    git('init', '-q');
    git('remote', 'add', 'origin', remoteUrl);
    // CI checkouts keep the token in the source repository's config; reuse it for this push.
    const header = (() => {
        try {
            return run('git', ['config', '--get', `http.${new URL(remoteUrl).origin}/.extraheader`], { cwd: root });
        } catch {
            return ''; // not a URL, or no token kept: a local path, or credentials from git's own helpers
        }
    })();
    if (header) git('config', `http.${new URL(remoteUrl).origin}/.extraheader`, header);
    else if (process.env.GITHUB_TOKEN && remoteUrl.startsWith('https://github.com/')) {
        // actions/checkout can keep its credentials where this lookup does not see them: use the job's token.
        const basic = Buffer.from(`x-access-token:${process.env.GITHUB_TOKEN}`).toString('base64');
        git('config', 'http.https://github.com/.extraheader', `AUTHORIZATION: basic ${basic}`);
    }
    git('config', 'user.name', process.env.GIT_BUILD_AUTHOR ?? 'github-actions[bot]');
    git('config', 'user.email', process.env.GIT_BUILD_EMAIL ?? '41898282+github-actions[bot]@users.noreply.github.com');
    const pushed = [];
    for (const { name, dir, branch } of built) {
        const exists = run('git', ['ls-remote', '--heads', remoteUrl, branch], { cwd: work }) !== '';
        if (exists) {
            git('fetch', '-q', '--depth=1', 'origin', branch);
            git('checkout', '-q', '-B', branch, 'FETCH_HEAD');
        } else {
            git('checkout', '-q', '--orphan', branch);
        }
        // The branch holds exactly the packed package: remove what the last build had, then copy.
        for (const entry of readdirSync(work)) if (entry !== '.git') rmSync(join(work, entry), { recursive: true, force: true });
        cpSync(dir, work, { recursive: true });
        git('add', '-A');
        const changed = run('git', ['status', '--porcelain'], { cwd: work }) !== '';
        if (!changed) {
            console.log(`${branch}: no change`);
            continue;
        }
        git('commit', '-q', '-m', `${name} built from ${channel} ${commit.slice(0, 7)}`, '-m', `Source: ${commit}`);
        git('push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
        pushed.push(branch);
        console.log(`${branch}: pushed`);
    }
    rmSync(work, { recursive: true, force: true });
    return pushed;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const commit = run('git', ['rev-parse', 'HEAD'], { cwd: root });
    const built = packAll();
    console.log(`Packed ${built.length} packages for the ${channel} channel into ${out}`);
    for (const { name, branch } of built) console.log(`  ${name}  ->  ${spec}#${branch}`);
    if (args.push) pushAll(built, String(args.push === true ? 'origin' : args.push), commit);
}
