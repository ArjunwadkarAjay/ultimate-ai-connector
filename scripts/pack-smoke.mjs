#!/usr/bin/env node
// Release rehearsal: pack every public package, install the tarballs into an empty project,
// import every entry point, and lint the package metadata (publint + are-the-types-wrong).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const packages = ['bridge-client', 'core', 'browser', 'node', 'bridge', 'sdk', 'react'];
const run = (cmd, args, cwd, env) =>
    execFileSync(cmd, args, { cwd, env: env ? { ...process.env, ...env } : undefined, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });

const out = mkdtempSync(path.join(tmpdir(), 'wac-pack-'));
const tarballs = [];
try {
    for (const name of packages) {
        const dir = path.join(root, 'packages', name);
        run('pnpm', ['pack', '--pack-destination', out], dir);
    }
    for (const f of readdirSync(out)) if (f.endsWith('.tgz')) tarballs.push(path.join(out, f));
    console.log(`packed ${tarballs.length} tarballs`);

    for (const tgz of tarballs) {
        console.log(`publint ${path.basename(tgz)}`);
        run('npx', ['--no-install', 'publint', 'run', '--strict', tgz], root);
        const manifest = JSON.parse(run('tar', ['-xzOf', tgz, 'package/package.json'], root));
        if (JSON.stringify(manifest).includes('workspace:')) throw new Error(`${manifest.name}: workspace: protocol left in packed manifest`);
        const files = run('tar', ['-tzf', tgz], root).split('\n');
        for (const file of ['README.md', 'LICENSE']) {
            if (!files.includes(`package/${file}`)) throw new Error(`${manifest.name}: ${file} is missing from the packed package`);
        }
        if (!manifest.license) throw new Error(`${manifest.name}: package.json has no license metadata`);
        if (manifest.types || manifest.exports) {
            // Stylesheets (e.g. @ultimate-ai-connector/react/styles.css) have no types to check.
            const assets = Object.keys(manifest.exports ?? {}).filter(entry => /\.css$/.test(entry));
            run('npx', ['--no-install', 'attw', tgz, '--profile', 'esm-only', ...(assets.length ? ['--exclude-entrypoints', ...assets] : [])], root);
        }
    }

    const proj = path.join(out, 'project');
    run('mkdir', ['-p', proj], out);
    writeFileSync(path.join(proj, 'package.json'), JSON.stringify({ name: 'smoke', private: true, type: 'module' }));
    // ONNXRUNTIME_NODE_INSTALL=skip: onnxruntime-node's install script otherwise downloads its CUDA
    // binaries (hundreds of MB) from api.nuget.org. The smoke test only imports entry points and never
    // runs a model, and a slow nuget used to fail the whole release check.
    run('npm', ['install', '--no-audit', '--no-fund', '--omit=optional', ...tarballs], proj, { ONNXRUNTIME_NODE_INSTALL: 'skip' });

    const entries = ['@ultimate-ai-connector/bridge-client', '@ultimate-ai-connector/core', '@ultimate-ai-connector/browser', '@ultimate-ai-connector/node', '@ultimate-ai-connector/bridge', '@ultimate-ai-connector/sdk', '@ultimate-ai-connector/react'];
    for (const spec of entries) {
        const probe = `import(${JSON.stringify(spec)}).then(m => { if (!Object.keys(m).length) throw new Error('no exports'); console.log('ok ${spec}', Object.keys(m).length, 'exports'); })`;
        console.log(run('node', ['--input-type=module', '-e', probe], proj).trim());
    }
    // The React package ships its stylesheet as a subpath export.
    console.log(run('node', ['--input-type=module', '-e', "import.meta.resolve('@ultimate-ai-connector/react/styles.css'); console.log('ok @ultimate-ai-connector/react/styles.css')"], proj).trim());
    for (const bin of ['ultimate-ai-connector-bridge', 'ultimate-ai-connector-acp']) {
        const p = path.join(proj, 'node_modules', '.bin', bin);
        if (!readFileSync(p, 'utf8')) throw new Error(`missing bin ${bin}`);
        console.log(`ok bin ${bin}`);
    }
    console.log('pack smoke passed');
} finally {
    rmSync(out, { recursive: true, force: true });
}
