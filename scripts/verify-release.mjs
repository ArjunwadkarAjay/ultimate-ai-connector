#!/usr/bin/env node
/**
 * Verify release tarballs the way a user would meet them: install them into an empty project
 * (no workspace, no source code) and exercise the public API end to end.
 *
 * Use it before approving staged versions on npm:
 *
 *   npm stage list @ultimate-ai-connector/core          # find each <stage-id>
 *   npm stage download <stage-id>                        # once per package, into one folder
 *   node scripts/verify-release.mjs <folder-with-tgz>    # or with no folder: packs this checkout
 *
 * It prints each tarball's shasum and integrity (compare them with npm's stage view and the
 * "Stage on npm" workflow log), then checks:
 *   1. every entry point imports and both CLIs run,
 *   2. routing: a dry run picks a tier, model and engine for this machine without downloading,
 *   3. generation: a real request/response and a stream through the OpenAI- and Anthropic-compatible
 *      engines against a local mock server (no API key, no network),
 *   4. errors: a 429 surfaces as ApiRequestError with status and retryAfterSeconds.
 * Exit code 0 only if every check passes.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGES = ['bridge-client', 'core', 'browser', 'node', 'bridge', 'sdk'];
const run = (cmd, args, cwd, env) =>
    execFileSync(cmd, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const work = mkdtempSync(path.join(tmpdir(), 'uac-verify-'));
let srcDir = process.argv[2] ? path.resolve(process.argv[2]) : null;
try {
    if (!srcDir) {
        srcDir = path.join(work, 'packs');
        run('mkdir', ['-p', srcDir], work);
        for (const p of PACKAGES) run('pnpm', ['pack', '--pack-destination', srcDir], path.join(root, 'packages', p));
        console.log('Packed this checkout (pass a folder to verify downloaded staged tarballs instead).');
    }
    const tarballs = readdirSync(srcDir).filter((f) => f.endsWith('.tgz')).map((f) => path.join(srcDir, f));
    if (tarballs.length !== PACKAGES.length) throw new Error(`expected ${PACKAGES.length} tarballs in ${srcDir}, found ${tarballs.length}`);

    console.log('\n== Tarballs');
    for (const t of tarballs) {
        const buf = readFileSync(t);
        const m = JSON.parse(run('tar', ['-xzOf', t, 'package/package.json'], work));
        if (JSON.stringify(m).includes('workspace:')) throw new Error(`${m.name}: workspace: protocol left in manifest`);
        console.log(`${m.name}@${m.version}\n  shasum    ${createHash('sha1').update(buf).digest('hex')}\n  integrity sha512-${createHash('sha512').update(buf).digest('base64')}`);
    }

    const proj = path.join(work, 'app');
    run('mkdir', ['-p', proj], work);
    writeFileSync(path.join(proj, 'package.json'), JSON.stringify({ name: 'verify-app', private: true, type: 'module' }));
    console.log('\n== Installing into an empty project');
    run('npm', ['install', '--no-audit', '--no-fund', '--omit=optional', ...tarballs], proj, { ONNXRUNTIME_NODE_INSTALL: 'skip' });
    writeFileSync(path.join(proj, 'example.mjs'), example());
    process.stdout.write(run('node', ['example.mjs'], proj));
    for (const bin of ['ultimate-ai-connector-bridge', 'ultimate-ai-connector-acp']) {
        // A CLI may reject --help but must still start and print its usage.
        let out;
        try { out = run(path.join(proj, 'node_modules', '.bin', bin), ['--help'], proj); }
        catch (e) { out = `${e.stdout ?? ''}${e.stderr ?? ''}`; if (!/usage|options/i.test(out)) throw e; console.log(`NOTE ${bin} has no --help (exits non-zero) but starts and lists its options`); }
        console.log(`PASS cli ${bin} starts (${out.split('\n')[0].trim().slice(0, 60)})`);
    }
    console.log('\nAll checks passed.');
} catch (e) {
    console.error(`\nFAILED: ${e.stdout ?? ''}${e.stderr ?? ''}${e.message}`);
    process.exitCode = 1;
} finally {
    rmSync(work, { recursive: true, force: true });
}

// The consumer app: only imports from the installed packages, as a user's code would.
function example() {
    return String.raw`
import http from 'node:http';
import assert from 'node:assert/strict';

const ok = (name, detail = '') => console.log('PASS ' + name + (detail ? '  ' + detail : ''));

// 1. Entry points
for (const spec of ['@ultimate-ai-connector/sdk', '@ultimate-ai-connector/core', '@ultimate-ai-connector/node',
                    '@ultimate-ai-connector/browser', '@ultimate-ai-connector/bridge', '@ultimate-ai-connector/bridge-client']) {
    const m = await import(spec);
    assert.ok(Object.keys(m).length > 0, spec + ' has no exports');
    ok('import ' + spec, Object.keys(m).length + ' exports');
}
const { UltimateAIConnector, ApiRequestError } = await import('@ultimate-ai-connector/sdk');
assert.equal(typeof UltimateAIConnector, 'function');

// 2. Routing (dry run: nothing is downloaded)
{
    const ai = new UltimateAIConnector();
    await ai.initialize({ dryRun: true });
    const c = ai.getResolvedConfig();
    assert.ok(c && c.model && c.engine, 'dry run resolved nothing');
    ok('dry-run routing', 'tier=' + c.tierName + ' model=' + (c.model.name ?? c.model.id) + ' licence=' + c.model.license + ' engine=' + c.engine);
}

// 3 + 4. A local mock of OpenAI- and Anthropic-compatible APIs
const seen = [];
const server = http.createServer(async (req, res) => {
    let body = ''; for await (const ch of req) body += ch;
    const json = body ? JSON.parse(body) : {};
    seen.push({ url: req.url, auth: req.headers.authorization ?? req.headers['x-api-key'], json });
    if (req.url === '/limited/chat/completions') {
        res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '7' });
        return res.end(JSON.stringify({ error: { message: 'slow down' } }));
    }
    if (req.url === '/v1/chat/completions' && json.stream) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const w of ['Hello', ', ', 'stream']) res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: w } }] }) + '\n\n');
        return res.end('data: [DONE]\n\n');
    }
    if (req.url === '/v1/chat/completions') {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'echo: ' + json.messages.at(-1).content } }],
                                        usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 } }));
    }
    if (req.url === '/v1/messages') {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ content: [{ type: 'thinking', thinking: '...' }, { type: 'text', text: 'Hi ' }, { type: 'text', text: 'there' }], stop_reason: 'end_turn' }));
    }
    res.writeHead(404).end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

try {
    const openai = new UltimateAIConnector({ forceEngine: 'http-api', apiConfig: { provider: 'openai-compatible', baseUrl: base + '/v1', apiKey: 'test-key', modelName: 'mock-model' } });
    const r = await openai.generate('What is 2+2?', { systemPrompt: 'Be brief.' });
    assert.equal(r.content, 'echo: What is 2+2?');
    const sent = seen.at(-1);
    assert.equal(sent.json.model, 'mock-model');
    assert.equal(sent.json.messages[0].role, 'system');
    assert.match(String(sent.auth), /test-key/);
    ok('openai-compatible generate', JSON.stringify(r.content) + ', system prompt and key sent');

    let streamed = '';
    for await (const chunk of openai.generateStream('stream please')) streamed += typeof chunk === 'string' ? chunk : (chunk.content ?? chunk.text ?? '');
    assert.equal(streamed, 'Hello, stream');
    ok('openai-compatible stream', JSON.stringify(streamed));

    const anthropic = new UltimateAIConnector({ forceEngine: 'http-api', apiConfig: { provider: 'anthropic-compatible', baseUrl: base, apiKey: 'test-key', modelName: 'mock-claude' } });
    const a = await anthropic.generate('hi');
    assert.equal(a.content, 'Hi there');
    ok('anthropic-compatible generate', JSON.stringify(a.content) + ' (thinking block skipped, text blocks joined)');

    const limited = new UltimateAIConnector({ forceEngine: 'http-api', apiConfig: { provider: 'openai-compatible', baseUrl: base + '/limited', apiKey: 'k', modelName: 'm' } });
    const err = await limited.generate('x').then(() => null, (e) => e);
    assert.ok(err, '429 did not throw');
    assert.ok(err instanceof ApiRequestError, 'expected ApiRequestError, got ' + err?.name);
    assert.equal(err.status, 429);
    assert.equal(err.retryAfterSeconds, 7);
    ok('429 -> ApiRequestError', 'status=' + err.status + ' retryAfterSeconds=' + err.retryAfterSeconds);
} finally {
    server.close();
}
`;
}
