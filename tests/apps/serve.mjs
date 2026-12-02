#!/usr/bin/env node
/**
 * Serve the built site/ exactly as GitHub Pages would (under /<repo>/, examples at /<repo>/examples/), for tests and local checks.
 * Pages cannot send COOP/COEP headers, so by default this server doesn't either: the apps must work
 * through coi-serviceworker. Pass --headers to send them like a configurable host would.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site');
const base = (process.env.BASE_PATH ?? '/ultimate-ai-connector/').replace(/\/?$/, '/');
const port = Number(process.env.PORT ?? 5180);
const headers = process.argv.includes('--headers');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(base)) {
        res.writeHead(302, { Location: base }).end();
        return;
    }
    let file = path.join(root, decodeURIComponent(url.pathname.slice(base.length)));
    if (!file.startsWith(root)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!existsSync(file)) return void res.writeHead(404).end('Not found');
    res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        ...(headers ? { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } : {}),
    });
    createReadStream(file).pipe(res);
}).listen(port, () => console.log(`site at http://localhost:${port}${base}${headers ? ' (with COOP/COEP)' : ' (Pages mode)'}`));
