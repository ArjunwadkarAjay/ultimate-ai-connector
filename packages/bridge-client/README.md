# @ultimate-ai-connector/bridge-client

Connect a web app or Node.js client to an AI agent running on the user's computer through the
[@ultimate-ai-connector/bridge](https://www.npmjs.com/package/@ultimate-ai-connector/bridge).
This package speaks the Agent Client Protocol (ACP); it does not include inference engines.

## Install

```bash
npm install github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge-client
```

## Connect to a local agent

Start the bridge on the user's computer and allow your app's origin:

```bash
npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://your-app.example
```

The bridge prints a pairing code. Ask the user for that code, then connect to an agent offered by
the bridge:

```ts
import { connectBridge, findLocalBridge } from '@ultimate-ai-connector/bridge-client';

const pairingCode = 'ABCD-EFGH'; // obtain this from the user or a pairing link
const status = await findLocalBridge({ pairingCode });

if (!status.available || !status.paired) {
    throw new Error(status.reason ?? 'The local bridge is unavailable');
}

const agent = status.agents[0];
if (!agent) throw new Error('The bridge has no available agents');

const session = await connectBridge({ name: agent.name, pairingCode });
try {
    const answer = await session.prompt('Summarize the current task.');
    console.log(answer);
} finally {
    await session.close();
}
```

`promptStream()` yields text chunks as the agent responds. Permission requests are refused by
default; provide `onPermissionRequest` to decide which requested option, if any, to allow. See the
TypeScript declarations for connection, cancellation, and update callbacks.

The browser's WebSocket and Fetch APIs are used by default. In Node.js, pass a compatible WebSocket
constructor in `connectBridge` options when one is not available globally.

## License

Apache-2.0. Model weights and the agents you connect to may have separate terms.
