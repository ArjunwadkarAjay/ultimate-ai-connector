import path from 'path';
import { fileURLToPath } from 'url';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startBridge, RunningBridge } from '../../bridge/src/index.js';
import { connectBridge, findLocalBridge } from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = 'https://app.example.com';
const echo = { name: 'echo', displayName: 'Echo', command: process.execPath, args: [path.join(here, '../../bridge/tests/fixtures/echo-agent.mjs')] };
let bridge: RunningBridge | undefined;
afterEach(async () => {
    await bridge?.close();
    bridge = undefined;
});

const socket = { WebSocket: WebSocket as any, socketOptions: { headers: { Origin: APP } } };

describe('bridge SDK against the real bridge', () => {
    it('finds the bridge, pairs, and prompts an agent (whole answer and stream)', async () => {
        bridge = await startBridge({ allowOrigins: [APP], agents: [echo], port: 0, pairingCode: 'ABCD-EFGH' });
        const bridgeUrl = `ws://127.0.0.1:${bridge.port}`;
        const fetcher = ((url: string, init: any = {}) => fetch(url, { ...init, headers: { ...init.headers, Origin: APP } })) as typeof fetch;
        const status = await findLocalBridge({ bridgeUrl, pairingCode: 'ABCD-EFGH', fetcher });
        expect(status).toMatchObject({ available: true, paired: true, agents: [{ name: 'echo' }] });

        const session = await connectBridge({ name: 'echo', bridgeUrl, pairingCode: 'ABCD-EFGH', ...socket });
        expect(session.agentInfo.name).toBe('echo-agent');
        const answer = await session.prompt('hello');
        expect(answer.length).toBeGreaterThan(0);
        let streamed = '';
        for await (const chunk of session.promptStream('again', { systemPrompt: 'Be brief.' })) streamed += chunk;
        expect(streamed.length).toBeGreaterThan(0);
        await session.cancel(); // nothing running: a no-op
        await session.close();
    });

    it('explains why it cannot connect', async () => {
        await expect(connectBridge({ name: 'echo', bridgeUrl: 'ws://127.0.0.1:1', pairingCode: 'ABCD-EFGH', ...socket })).rejects.toThrow(/Could not connect to the ultimate-ai-connector bridge/);
        await expect(connectBridge({ bridgeUrl: 'ws://127.0.0.1:1', pairingCode: 'X', ...socket })).rejects.toThrow(/choose an agent by name/);
        const down = await findLocalBridge({ bridgeUrl: 'ws://127.0.0.1:1', timeoutMs: 500 });
        expect(down.available).toBe(false);
    });
});
