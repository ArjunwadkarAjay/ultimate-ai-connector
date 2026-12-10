// Test ACP agent that needs a sign-in (like ultimate-ai-connector-acp --account chatgpt), without a real provider.
import { Readable, Writable } from 'node:stream';
import * as acp from '@agentclientprotocol/sdk';

const KEY = 'ultimate-ai-connector/account';
let signedIn = false;
const status = () => ({ signedIn, ...(signedIn ? { account: { email: 'plan-user@example.com' } } : {}) });
const requireSignIn = () => {
    if (!signedIn) throw acp.RequestError.authRequired(undefined, 'Sign in first');
};
const app = acp.agent({ name: 'signin' })
    .onRequest(acp.methods.agent.initialize, async () => ({
        protocolVersion: acp.PROTOCOL_VERSION,
        agentCapabilities: {},
        authMethods: [{ id: 'chatgpt', name: 'Sign in with ChatGPT' }],
        agentInfo: { name: 'signin-agent' },
        _meta: { [KEY]: status() },
    }))
    .onRequest(acp.methods.agent.authenticate, async () => {
        signedIn = true;
        return { _meta: { [KEY]: status() } };
    })
    .onRequest(acp.methods.agent.logout, async () => {
        signedIn = false;
        return {};
    })
    .onRequest(acp.methods.agent.session.new, async () => {
        requireSignIn();
        return { sessionId: 's1' };
    })
    .onRequest(acp.methods.agent.session.prompt, async ({ params, client }) => {
        requireSignIn();
        const text = params.prompt.map(b => b.text ?? '').join(' ');
        await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `plan says: ${text}` } } });
        return { stopReason: 'end_turn' };
    });
await app.connect(acp.ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))).closed;
