// Test ACP agent: reports the folder and MCP servers its session got, and echoes prompts.
import { Readable, Writable } from 'node:stream';
import * as acp from '@agentclientprotocol/sdk';

const sessions = new Map();
const app = acp.agent({ name: 'echo' })
    .onRequest(acp.methods.agent.initialize, async () => ({ protocolVersion: acp.PROTOCOL_VERSION, agentCapabilities: {}, authMethods: [], agentInfo: { name: 'echo-agent' } }))
    .onRequest(acp.methods.agent.session.new, async ({ params }) => {
        const id = `s${sessions.size + 1}`;
        sessions.set(id, { cwd: params.cwd, mcp: params.mcpServers.length, extra: params.additionalDirectories?.length ?? 0, pid: process.pid });
        return { sessionId: id };
    })
    .onRequest(acp.methods.agent.session.prompt, async ({ params, client }) => {
        const text = params.prompt.map(b => b.text ?? '').join(' ');
        const reply = text === 'where' ? JSON.stringify(sessions.get(params.sessionId)) : `echo: ${text}`;
        await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: reply } } });
        return { stopReason: 'end_turn' };
    });
await app.connect(acp.ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))).closed;
