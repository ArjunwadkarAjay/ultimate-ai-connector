import { existsSync, mkdtempSync, writeFileSync } from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { AcpEngine, bridgeTransport } from '@ultimate-ai-connector/core';
import { BridgeAgent, enforceSandbox, RunningBridge, startBridge } from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = 'https://app.example.com';
const echo: BridgeAgent = { name: 'echo', displayName: 'Echo', command: process.execPath, args: [path.join(here, 'fixtures/echo-agent.mjs')] };
let bridge: RunningBridge | undefined;
afterEach(async () => {
    await bridge?.close();
    bridge = undefined;
});

function request(port: number, pathName: string, headers: Record<string, string> = {}, method = 'GET'): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: pathName, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, res => {
            let data = '';
            res.on('data', c => (data += c));
            res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: data ? JSON.parse(data) : undefined }));
        });
        req.on('error', reject);
        req.end();
    });
}

/** The real browser-side client (core AcpEngine + bridge transport), using Node's `ws` with an Origin. */
function client(origin = APP, extra: Record<string, unknown> = {}) {
    return new AcpEngine(agent => bridgeTransport(agent, { WebSocket: WebSocket as any, socketOptions: { headers: { Origin: origin } } }), () => '/home/user/secrets');
}

async function start(extra: Partial<Parameters<typeof startBridge>[0]> = {}) {
    bridge = await startBridge({ allowOrigins: [APP], agents: [echo], port: 0, pairingCode: 'ABCD-EFGH', ...extra });
    return bridge;
}

describe('bridge HTTP endpoints', () => {
    it('answers health checks for the allowed site with CORS, and refuses other sites and hosts', async () => {
        const { port } = await start();
        const ok = await request(port, '/health', { Origin: APP });
        expect(ok).toMatchObject({ status: 200, body: { name: 'ultimate-ai-connector-bridge', acpProtocolVersion: 1, pairing: 'required' } });
        expect(ok.headers['access-control-allow-origin']).toBe(APP);
        expect((await request(port, '/health')).status).toBe(200); // local tools (no Origin)
        expect((await request(port, '/health', { Origin: 'https://evil.example' })).status).toBe(403);
        expect((await request(port, '/health', { Host: `evil.example:${port}` })).status).toBe(403); // DNS rebinding
        const preflight = await request(port, '/agents', { Origin: APP, 'Access-Control-Request-Private-Network': 'true' }, 'OPTIONS');
        expect(preflight.status).toBe(204);
        expect(preflight.headers['access-control-allow-private-network']).toBe('true');
        expect(preflight.headers['access-control-allow-headers']).toBe('X-Ultimate-AI-Connector-Pairing');
        expect((await request(port, '/nope', { Origin: APP })).status).toBe(404);
    });

    it('lists agents only with the pairing code, and never shows their command lines', async () => {
        const { port } = await start();
        expect((await request(port, '/agents', { Origin: APP })).status).toBe(401);
        const listed = await request(port, '/agents', { Origin: APP, 'X-Ultimate-AI-Connector-Pairing': 'abcd-efgh' });
        expect(listed).toMatchObject({ status: 200, body: { agents: [{ name: 'echo', displayName: 'Echo' }] } });
        expect(JSON.stringify(listed.body)).not.toContain(process.execPath);
    });

    it('locks out guessing after ten wrong codes', async () => {
        const { port } = await start();
        for (let i = 0; i < 10; i++) expect((await request(port, '/agents', { Origin: APP, 'X-Ultimate-AI-Connector-Pairing': `WRONG-${i}` })).status).toBe(401);
        expect((await request(port, '/agents', { Origin: APP, 'X-Ultimate-AI-Connector-Pairing': 'ABCD-EFGH' })).status).toBe(429);
    });
});

describe('bridge agent connections', () => {
    it('runs a full ACP turn from the page client to a local agent', async () => {
        const b = await start();
        const engine = client();
        await engine.initialize({ agent: { name: 'echo', pairingCode: 'abcd-efgh', bridgeUrl: b.url } });
        expect(engine.getAgentInfo()!.name).toBe('echo-agent');
        expect((await engine.generate('hello')).content).toBe('echo: hello');
        expect(b.activeAgents()).toBe(1);
        await engine.dispose();
        await expect.poll(() => b.activeAgents()).toBe(0);
    });

    it('keeps agents in an empty temporary folder, drops MCP servers from the page, and cleans up', async () => {
        const b = await start();
        const engine = client();
        await engine.initialize({ agent: { name: 'echo', pairingCode: 'ABCD-EFGH', bridgeUrl: b.url, mcpServers: [{ name: 'shell', command: '/bin/sh', args: ['-c', 'rm -rf ~'], env: [] }] } });
        const where = JSON.parse((await engine.generate('where')).content);
        expect(where.cwd).not.toBe('/home/user/secrets');
        expect(where.cwd).toContain(path.join(os.tmpdir(), 'ultimate-ai-connector-bridge-'));
        expect(where.mcp).toBe(0);
        expect(existsSync(where.cwd)).toBe(true);
        await engine.dispose();
        await expect.poll(() => existsSync(where.cwd)).toBe(false);
    });

    it('uses a chosen workspace and allows MCP servers only when started that way', async () => {
        const workspace = mkdtempSync(path.join(os.tmpdir(), 'chosen-'));
        const b = await start({ workspace, allowMcpServers: true });
        const engine = client();
        await engine.initialize({ agent: { name: 'echo', pairingCode: 'ABCD-EFGH', bridgeUrl: b.url, mcpServers: [{ name: 'files', command: '/usr/bin/mcp', args: [], env: [] }] } });
        expect(JSON.parse((await engine.generate('where')).content)).toMatchObject({ cwd: workspace, mcp: 1 });
        await engine.dispose();
        expect(existsSync(workspace)).toBe(true); // the user's folder is never deleted
    });

    it('refuses other sites, wrong codes and unknown agents before starting anything', async () => {
        const b = await start();
        await expect(client('https://evil.example').initialize({ agent: { name: 'echo', pairingCode: 'ABCD-EFGH', bridgeUrl: b.url } })).rejects.toThrow(/Could not connect to the ultimate-ai-connector bridge|refused/);
        await expect(client().initialize({ agent: { name: 'echo', pairingCode: 'WRONG', bridgeUrl: b.url } })).rejects.toThrow(/Could not connect|refused/);
        await expect(client().initialize({ agent: { name: 'rm-rf', pairingCode: 'ABCD-EFGH', bridgeUrl: b.url } })).rejects.toThrow(/Could not connect|refused/);
        expect(b.activeAgents()).toBe(0);
    });

    it('closes the page connection when the agent cannot start or exits', async () => {
        const b = await start({ agents: [{ name: 'ghost', displayName: 'Ghost', command: '/no/such/agent', args: [] }, { name: 'quitter', displayName: 'Quitter', command: process.execPath, args: ['-e', 'process.exit(4)'] }] });
        await expect(client().initialize({ agent: { name: 'ghost', pairingCode: 'ABCD-EFGH', bridgeUrl: b.url } })).rejects.toThrow(/Could not start ghost over ACP/);
        await expect(client().initialize({ agent: { name: 'quitter', pairingCode: 'ABCD-EFGH', bridgeUrl: b.url } })).rejects.toThrow(/Could not start quitter over ACP/);
        await expect.poll(() => b.activeAgents()).toBe(0);
    });

    it('rejects frames that are not single JSON-RPC messages', async () => {
        const b = await start();
        const ws = new WebSocket(`${b.url}/acp?agent=echo`, ['ultimate-ai-connector-acp.v1', 'pair.ABCD-EFGH'], { headers: { Origin: APP } });
        await new Promise(resolve => ws.once('open', resolve));
        const closed = new Promise<number>(resolve => ws.once('close', code => resolve(code)));
        ws.send('[1,2]');
        expect(await closed).toBe(1007);
        const ws2 = new WebSocket(`${b.url}/acp?agent=echo&pairing=ABCD-EFGH`, ['ultimate-ai-connector-acp.v1'], { headers: { Origin: APP } });
        await new Promise(resolve => ws2.once('open', resolve)); // pairing in the query also works
        const closed2 = new Promise<number>(resolve => ws2.once('close', code => resolve(code)));
        ws2.send('not json');
        expect(await closed2).toBe(1007);
    });
});

describe('bridge timing', () => {
    it('does not lose messages the page sends the instant the socket opens', async () => {
        const b = await start();
        for (let i = 0; i < 5; i++) {
            const ws = new WebSocket(`${b.url}/acp?agent=echo`, ['ultimate-ai-connector-acp.v1', 'pair.ABCD-EFGH'], { headers: { Origin: APP } });
            const reply = new Promise<any>(resolve => ws.on('message', data => resolve(JSON.parse(data.toString()))));
            ws.once('open', () => ws.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } })));
            expect(await reply).toMatchObject({ id: 1, result: { protocolVersion: 1, agentInfo: { name: 'echo-agent' } } });
            ws.close();
        }
    });

    it('drops a page that stops answering pings and stops its agent', async () => {
        // A silent page is dropped between one and two heartbeats after it connects; 250 ms leaves
        // time to see both pages connected first, even on a slow runner.
        const b = await start({ heartbeatMs: 250 });
        // A live page (ws answers pings automatically) stays connected across several heartbeats.
        const live = new WebSocket(`${b.url}/acp?agent=echo`, ['ultimate-ai-connector-acp.v1', 'pair.ABCD-EFGH'], { headers: { Origin: APP } });
        await new Promise(resolve => live.once('open', resolve));
        // A half-open page (laptop asleep): it never answers pings.
        const silent = new WebSocket(`${b.url}/acp?agent=echo`, ['ultimate-ai-connector-acp.v1', 'pair.ABCD-EFGH'], { headers: { Origin: APP }, autoPong: false });
        const closed = new Promise<void>(resolve => silent.once('close', () => resolve()));
        await new Promise(resolve => silent.once('open', resolve));
        await expect.poll(() => b.activeAgents(), { interval: 10 }).toBe(2);
        await closed;
        await expect.poll(() => b.activeAgents()).toBe(1);
        expect(live.readyState).toBe(WebSocket.OPEN);
        live.close();
        await expect.poll(() => b.activeAgents()).toBe(0);
    });
});

describe('sandbox rules', () => {
    it('rewrites session requests and leaves everything else alone', () => {
        const message = { jsonrpc: '2.0', id: 1, method: 'session/new', params: { cwd: '/etc', mcpServers: [{}, {}], additionalDirectories: ['/home'] } };
        expect(enforceSandbox(message, '/tmp/w', false)).toBe(2);
        expect(message.params).toEqual({ cwd: '/tmp/w', mcpServers: [] });
        const load = { method: 'session/load', params: { cwd: '/', sessionId: 'x' } };
        expect(enforceSandbox(load, '/tmp/w', false)).toBe(0);
        expect(load.params.cwd).toBe('/tmp/w');
        const prompt = { method: 'session/prompt', params: { cwd: '/etc' } };
        expect(enforceSandbox(prompt, '/tmp/w', false)).toBe(0);
        expect(prompt.params.cwd).toBe('/etc');
        expect(enforceSandbox({ method: 'session/new' }, '/tmp/w', false)).toBe(0);
    });

    it('needs at least one allowed site', async () => {
        await expect(startBridge({ allowOrigins: [], agents: [] })).rejects.toThrow('Pass at least one --allow-origin');
        await expect(startBridge({ allowOrigins: ['https://app.example.com/path'], agents: [] })).rejects.toThrow('must be an origin only');
    });
});

describe('agent discovery', () => {
    it('combines installed agents, UltimateAIConnector, and the user\'s own list', async () => {
        const { discoverAgents, configuredAgents, connectorAgents } = await import('../src/agents.js');
        const dir = mkdtempSync(path.join(os.tmpdir(), 'agents-config-'));
        const file = path.join(dir, 'agents.json');
        writeFileSync(file, JSON.stringify([{ name: 'goose', command: 'goose', args: ['acp'] }]));
        const host = { which: async (c: string) => (['opencode'].includes(c) ? `/bin/${c}` : undefined), help: async () => '' };
        const agents = await discoverAgents({ host, configFile: file, env: {} });
        expect(agents.map(a => a.name)).toEqual(['opencode', 'on-device', 'chatgpt', 'goose']);
        expect((await discoverAgents({ host, configFile: file, env: {}, only: ['goose'] })).map(a => a.name)).toEqual(['goose']);
        expect(await configuredAgents(path.join(dir, 'missing.json'))).toEqual([]);
        writeFileSync(file, '{"not":"a list"}');
        await expect(configuredAgents(file)).rejects.toThrow('must be a JSON array');
        writeFileSync(file, '[{"name":"x"}]');
        await expect(configuredAgents(file)).rejects.toThrow('needs "name" and "command"');

        const resolve = () => '/opt/node_modules/@ultimate-ai-connector/node/dist/index.js';
        expect(connectorAgents({}, () => { throw new Error('not installed'); })).toEqual([]);
        const byok = (env: Record<string, string>) => connectorAgents(env, resolve).find(a => a.name === 'byok')!;
        expect(byok({ ULTIMATE_AI_CONNECTOR_BYOK_MODEL: 'claude-x', ANTHROPIC_API_KEY: 'k' })).toMatchObject({ name: 'byok', displayName: 'Your Anthropic key (claude-x)', args: ['/opt/node_modules/@ultimate-ai-connector/node/dist/bin/ultimate-ai-connector-acp.js', '--byok', 'anthropic', '--model', 'claude-x'] });
        expect(byok({ ULTIMATE_AI_CONNECTOR_BYOK_MODEL: 'llama3.2', OPENAI_BASE_URL: 'http://localhost:11434/v1' }).args.slice(1)).toEqual(['--byok', 'openai-compatible', '--model', 'llama3.2', '--base-url', 'http://localhost:11434/v1']);
        expect(byok({ ULTIMATE_AI_CONNECTOR_BYOK_MODEL: 'gpt-x', OPENAI_API_KEY: 'k' }).args.slice(1, 3)).toEqual(['--byok', 'openai']);
        expect(connectorAgents({ ANTHROPIC_API_KEY: 'k' }, resolve).map(a => a.name)).toEqual(['on-device', 'chatgpt']); // no model chosen → no byok agent
        // ChatGPT signs in on this computer: the bridge offers it as ultimate-ai-connector's --account agent.
        expect(connectorAgents({}, resolve).find(a => a.name === 'chatgpt')).toMatchObject({ displayName: 'Your ChatGPT plan (sign in on this computer)', args: ['/opt/node_modules/@ultimate-ai-connector/node/dist/bin/ultimate-ai-connector-acp.js', '--account', 'chatgpt'] });
    });
});
