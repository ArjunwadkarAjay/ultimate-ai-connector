import * as acp from '@agentclientprotocol/sdk';
import type { AcpTransport } from '../../src/acp/AcpEngine.js';

/** A connected pair of in-memory ACP streams. */
export function streamPair() {
    const toAgent = new TransformStream<any, any>();
    const toClient = new TransformStream<any, any>();
    return {
        client: { writable: toAgent.writable, readable: toClient.readable },
        agent: { writable: toClient.writable, readable: toAgent.readable },
    };
}

export interface FakeAgentOptions {
    /** Reply words for a prompt (default: echo the prompt's text). */
    reply?: (text: string) => string[];
    stopReason?: string;
    protocolVersion?: number;
    /** Ask the client for permission before answering. */
    askPermission?: boolean;
    /** Wait this long between chunks (ms). */
    delayMs?: number;
}

/** A small ACP agent built with the official SDK; records what it received. */
export function fakeAgent(options: FakeAgentOptions = {}) {
    const seen = { prompts: [] as any[], sessions: [] as any[], cancels: 0, permission: undefined as any, initialize: undefined as any };
    const app = acp.agent({ name: 'fake' })
        .onRequest(acp.methods.agent.initialize, async ({ params }) => {
            seen.initialize = params;
            return { protocolVersion: options.protocolVersion ?? acp.PROTOCOL_VERSION, agentCapabilities: { promptCapabilities: { image: true } }, authMethods: [], agentInfo: { name: 'fake-agent', title: 'Fake Agent', version: '1.2.3' } };
        })
        .onRequest(acp.methods.agent.session.new, async ({ params }) => {
            seen.sessions.push(params);
            return { sessionId: `s${seen.sessions.length}` };
        })
        .onRequest(acp.methods.agent.session.prompt, async ({ params, client }) => {
            seen.prompts.push(params.prompt);
            const text = params.prompt.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
            if (options.askPermission) {
                seen.permission = await client.request(acp.methods.client.session.requestPermission, {
                    sessionId: params.sessionId,
                    toolCall: { toolCallId: 't1', title: 'Edit file', kind: 'edit' },
                    options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }],
                });
            }
            await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking' } } });
            for (const word of (options.reply ?? (t => ['echo: ', t]))(text)) {
                if (seen.cancels) return { stopReason: 'cancelled' };
                await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: word } } });
                if (options.delayMs) await new Promise(r => setTimeout(r, options.delayMs));
            }
            return { stopReason: (options.stopReason ?? 'end_turn') as any };
        })
        .onNotification(acp.methods.agent.session.cancel, async () => {
            seen.cancels++;
        });
    let closed = 0;
    const transport = async (): Promise<AcpTransport> => {
        const pair = streamPair();
        const connection = app.connect(pair.agent as any);
        return { stream: pair.client, close: () => { closed++; connection.close(); } };
    };
    return { seen, transport, closed: () => closed };
}
