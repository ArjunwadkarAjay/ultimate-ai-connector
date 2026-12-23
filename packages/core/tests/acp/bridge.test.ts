import { describe, expect, it, vi } from 'vitest';
import { AcpEngine, bridgeTransport, findLocalBridge, pairingCodeFromLocation, BRIDGE_SUBPROTOCOL } from '../../src/index.js';
import * as acp from '@agentclientprotocol/sdk';
import { streamPair } from './fakeAgent.js';

/** A fake browser WebSocket wired to an in-memory ACP agent (or set to fail). */
function fakeSocketClass(behaviour: 'agent' | 'refuse' | 'error') {
    const created: Array<{ url: string; protocols: string[]; sent: string[] }> = [];
    class FakeSocket {
        readyState = 0;
        private listeners: Record<string, Array<(e: any) => void>> = {};
        private writer?: WritableStreamDefaultWriter<any>;
        record: { url: string; protocols: string[]; sent: string[] };
        constructor(url: string, protocols: string[]) {
            this.record = { url, protocols, sent: [] };
            created.push(this.record);
            setTimeout(() => this.start(), 0);
        }
        addEventListener(type: string, listener: (e: any) => void) {
            (this.listeners[type] ??= []).push(listener);
        }
        private emit(type: string, event: any = {}) {
            for (const l of this.listeners[type] ?? []) l(event);
        }
        private start() {
            if (behaviour === 'refuse') return this.emit('close', { reason: 'Wrong or missing pairing code' });
            if (behaviour === 'error') return this.emit('error');
            const pair = streamPair();
            const agent = acp.agent({ name: 'bridged' })
                .onRequest(acp.methods.agent.initialize, async () => ({ protocolVersion: 1, agentCapabilities: {}, authMethods: [], agentInfo: { name: 'bridged-agent' } }))
                .onRequest(acp.methods.agent.session.new, async ({ params }) => ({ sessionId: params.cwd }))
                .onRequest(acp.methods.agent.session.prompt, async ({ params, client }) => {
                    await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `via bridge: ${(params.prompt[0] as any).text}` } } });
                    return { stopReason: 'end_turn' };
                });
            agent.connect(pair.agent as any);
            this.writer = pair.client.writable.getWriter();
            const reader = pair.client.readable.getReader();
            void (async () => {
                for (;;) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    this.emit('message', { data: JSON.stringify(value) });
                }
            })();
            this.readyState = 1;
            this.emit('open');
        }
        send(data: string) {
            this.record.sent.push(data);
            void this.writer!.write(JSON.parse(data));
        }
        close() {
            this.readyState = 3;
            this.emit('close', {});
        }
    }
    return { FakeSocket: FakeSocket as any, created };
}

describe('bridge client', () => {
    it('reads the pairing code from a #ultimate-ai-connector-pair link', () => {
        expect(pairingCodeFromLocation({ hash: '#ultimate-ai-connector-pair=AB12-CD34' })).toBe('AB12-CD34');
        expect(pairingCodeFromLocation({ hash: '#tab=x&ultimate-ai-connector-pair=XY' })).toBe('XY');
        expect(pairingCodeFromLocation({ hash: '' })).toBeUndefined();
        expect(pairingCodeFromLocation(undefined)).toBeUndefined();
    });

    it('connects through the bridge and runs a turn with the shared ACP engine', async () => {
        const { FakeSocket, created } = fakeSocketClass('agent');
        const engine = new AcpEngine(agent => bridgeTransport(agent, { WebSocket: FakeSocket }), () => '/');
        await engine.initialize({ agent: { name: 'opencode', pairingCode: 'ab12-cd34', bridgeUrl: 'ws://127.0.0.1:9999/' } });
        expect(created[0]).toMatchObject({ url: 'ws://127.0.0.1:9999/acp?agent=opencode', protocols: [BRIDGE_SUBPROTOCOL, 'pair.AB12-CD34'] });
        expect((await engine.generate('hi')).content).toBe('via bridge: hi');
        await engine.dispose();
    });

    it('explains why it cannot connect', async () => {
        await expect(bridgeTransport({ name: 'x', pairingCode: 'C' }, { WebSocket: fakeSocketClass('refuse').FakeSocket })).rejects.toThrow('The ultimate-ai-connector bridge refused the connection: Wrong or missing pairing code. Start it on this computer with: npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge');
        await expect(bridgeTransport({ name: 'x', pairingCode: 'C' }, { WebSocket: fakeSocketClass('error').FakeSocket })).rejects.toThrow(/Could not connect to the ultimate-ai-connector bridge at ws:\/\/127\.0\.0\.1:7457/);
        await expect(bridgeTransport({ pairingCode: 'C' }, { WebSocket: fakeSocketClass('agent').FakeSocket })).rejects.toThrow('choose an agent by name');
        await expect(bridgeTransport({ name: 'x' }, { WebSocket: fakeSocketClass('agent').FakeSocket })).rejects.toThrow('Enter the pairing code');
        await expect(bridgeTransport({ name: 'x', pairingCode: 'C' }, { WebSocket: undefined })).rejects.toThrow(/WebSocket is not available|bridge/);
    });

    it('finds the bridge and its agents without ever throwing', async () => {
        const ok = vi.fn(async (url: string, init?: any) => {
            if (url.endsWith('/health')) return new Response('{}');
            return init?.headers?.['X-Ultimate-AI-Connector-Pairing'] === 'GOOD' ? new Response(JSON.stringify({ agents: [{ name: 'opencode', displayName: 'OpenCode' }] })) : new Response('{}', { status: 401 });
        });
        expect(await findLocalBridge({ fetcher: ok as any, pairingCode: 'GOOD' })).toEqual({ available: true, paired: true, agents: [{ name: 'opencode', displayName: 'OpenCode' }] });
        expect(ok.mock.calls[0][0]).toBe('http://127.0.0.1:7457/health');
        expect(await findLocalBridge({ fetcher: ok as any, pairingCode: 'BAD' })).toMatchObject({ available: true, paired: false, reason: 'The pairing code was not accepted.' });
        expect(await findLocalBridge({ fetcher: ok as any })).toMatchObject({ available: true, paired: false, reason: 'Enter the pairing code shown by the bridge.' });
        expect(await findLocalBridge({ fetcher: (async () => { throw new TypeError('Failed to fetch'); }) as any })).toMatchObject({ available: false, reason: expect.stringMatching(/it is not running, it was started for a different site, or the browser blocked access/) });
        expect(await findLocalBridge({ fetcher: (async () => new Response('', { status: 403 })) as any })).toMatchObject({ available: false, reason: expect.stringMatching(/does not allow this site/) });
        expect(await findLocalBridge({ fetcher: (async () => new Response('', { status: 500 })) as any })).toMatchObject({ available: false, reason: 'The bridge answered 500.' });
        const locked = vi.fn(async (url: string) => (url.endsWith('/health') ? new Response('{}') : new Response('', { status: 429 })));
        expect(await findLocalBridge({ fetcher: locked as any, pairingCode: 'X', bridgeUrl: 'wss://example.test/' })).toMatchObject({ reason: 'Too many wrong codes; wait a minute.' });
        expect(locked.mock.calls[0][0]).toBe('https://example.test/health');
        const slow = vi.fn((url: string) => (url.endsWith('/health') ? Promise.resolve(new Response('{}')) : new Promise<Response>(() => undefined)));
        expect(await findLocalBridge({ fetcher: slow as any, pairingCode: 'X', timeoutMs: 20 })).toMatchObject({ paired: false, reason: 'Could not list agents: timed out' });
    });
});
