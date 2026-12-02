// A tiny ACP agent over stdio, for tests: echoes the prompt in three chunks.
import { Readable, Writable } from 'node:stream';
import * as acp from '@agentclientprotocol/sdk';

const mode = process.argv[2] ?? 'echo';
if (mode === 'crash') {
    process.stderr.write('agent: not logged in\n');
    process.exit(3);
}
const app = acp.agent({ name: 'echo' })
    .onRequest(acp.methods.agent.initialize, async () => ({ protocolVersion: acp.PROTOCOL_VERSION, agentCapabilities: {}, authMethods: [], agentInfo: { name: 'echo-agent', version: '1.0.0' } }))
    .onRequest(acp.methods.agent.session.new, async ({ params }) => ({ sessionId: `cwd:${params.cwd}` }))
    .onRequest(acp.methods.agent.session.prompt, async ({ params, client }) => {
        const text = params.prompt.map(b => b.text ?? '').join(' | ');
        const parts = text === 'where' ? [params.sessionId] : ['echo', ': ', text, ` [${process.env.ECHO_SUFFIX ?? ''}]`];
        for (const part of parts) {
            await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: part } } });
        }
        return { stopReason: 'end_turn' };
    });
const connection = app.connect(acp.ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin)));
await connection.closed;
