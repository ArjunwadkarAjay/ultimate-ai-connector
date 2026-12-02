// ultimate-ai-connector-acp with a fake engine (no model download), for the agent ↔ agent round trip.
import { Readable, Writable } from 'node:stream';
import * as acp from '@agentclientprotocol/sdk';
import { createConnectorAgent } from '../../../dist/acp/ConnectorAcpAgent.js';

const engine = {
    async *generateStream(text, options) {
        yield `history=${options.messages.length} `;
        for (const word of text.split(' ')) yield `${word.toUpperCase()} `;
    },
};
const app = await createConnectorAgent(engine, { title: 'Fake agent' });
await app.connect(acp.ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin))).closed;
