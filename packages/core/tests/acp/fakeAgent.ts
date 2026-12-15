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
    /** Offer a sign-in method with this id (ACP authenticate / logout). */
    authMethod?: string;
    /** Session settings to offer (ACP configOptions). */
    configOptions?: any[];
    /** Send a usage_update ({ used, size, cost? }) before finishing each turn. */
    usage?: { used: number; size: number; cost?: { amount: number; currency: string } };
}

/** A small ACP agent built with the official SDK; records what it received. */
export function fakeAgent(options: FakeAgentOptions = {}) {
    const seen = { configSets: [] as Array<{ sessionId: string; configId: string; value: unknown }>, prompts: [] as any[], sessions: [] as any[], cancels: 0, permission: undefined as any, initialize: undefined as any, authenticated: [] as string[], logouts: 0 };
    const config = options.configOptions?.map(option => ({ ...option }));
    const app = acp.agent({ name: 'fake' })
        .onRequest(acp.methods.agent.initialize, async ({ params }) => {
            seen.initialize = params;
            return {
                protocolVersion: options.protocolVersion ?? acp.PROTOCOL_VERSION,
                agentCapabilities: { promptCapabilities: { image: true } },
                authMethods: options.authMethod ? [{ id: options.authMethod, name: 'Sign in' }] : [],
                agentInfo: { name: 'fake-agent', title: 'Fake Agent', version: '1.2.3' },
                ...(options.authMethod ? { _meta: { signedIn: false } } : {}),
            };
        })
        .onRequest(acp.methods.agent.authenticate, async ({ params }) => {
            seen.authenticated.push(params.methodId);
            return { _meta: { signedIn: true } };
        })
        .onRequest(acp.methods.agent.logout, async () => {
            seen.logouts++;
            return {};
        })
        .onRequest(acp.methods.agent.session.new, async ({ params }) => {
            seen.sessions.push(params);
            return { sessionId: `s${seen.sessions.length}`, ...(config ? { configOptions: config.map(option => ({ ...option })) } : {}) };
        })
        .onRequest(acp.methods.agent.session.setConfigOption, async ({ params }) => {
            seen.configSets.push({ sessionId: params.sessionId, configId: params.configId as string, value: params.value });
            const option = config?.find(item => item.id === params.configId);
            if (option) option.currentValue = params.value;
            return { configOptions: (config ?? []).map(item => ({ ...item })) };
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
            if (options.usage) await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'usage_update', ...options.usage } as any });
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
