import { bridgeTransport } from './transport.js';
/**
 * Connect to an agent through the local bridge (`npx @ultimate-ai-connector/bridge`) and talk to it
 * over the Agent Client Protocol, without any inference engine. Rejects with a readable message when
 * the bridge is not running, the pairing code is wrong, or this site is not allowed.
 */
export async function connectBridge(options) {
    const acp = await import('@agentclientprotocol/sdk');
    const transport = await bridgeTransport(options, options);
    const app = acp.client({ name: options.clientName ?? 'ultimate-ai-connector-sdk' })
        .onRequest(acp.methods.client.session.requestPermission, async ({ params }) => {
        const choice = await options.onPermissionRequest?.({
            title: params.toolCall?.title,
            kind: params.toolCall?.kind,
            options: (params.options ?? []).map((o) => ({ optionId: o.optionId, name: o.name, kind: o.kind })),
            raw: params,
        });
        const valid = choice && (params.options ?? []).some((o) => o.optionId === choice);
        return valid ? { outcome: { outcome: 'selected', optionId: choice } } : { outcome: { outcome: 'cancelled' } };
    });
    const connection = app.connect(transport.stream);
    const context = connection.agent;
    let current = null;
    const closeAll = async () => {
        try {
            connection.close();
        }
        catch { /* already closed */ }
        await transport.close();
    };
    let info;
    try {
        const response = await context.request(acp.methods.agent.initialize, {
            protocolVersion: acp.PROTOCOL_VERSION,
            clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
            clientInfo: { name: options.clientName ?? 'ultimate-ai-connector-sdk', version: '0.1.0' },
        });
        info = {
            name: response.agentInfo?.name ?? options.name ?? 'agent',
            title: response.agentInfo?.title ?? undefined,
            version: response.agentInfo?.version ?? undefined,
            protocolVersion: response.protocolVersion,
            promptCapabilities: response.agentCapabilities?.promptCapabilities ?? {},
        };
        if (response.protocolVersion !== acp.PROTOCOL_VERSION)
            throw new Error(`the agent speaks ACP version ${response.protocolVersion}; this SDK supports version ${acp.PROTOCOL_VERSION}`);
    }
    catch (error) {
        await closeAll();
        throw new Error(`Could not start ${options.name ?? 'the agent'} over ACP: ${error?.message ?? error}`);
    }
    async function* promptStream(text, promptOptions = {}) {
        const session = await context.buildSession({ cwd: '/', mcpServers: [] }).start();
        current = session;
        const blocks = [
            ...(promptOptions.systemPrompt ? [{ type: 'text', text: `Instructions:\n${promptOptions.systemPrompt}` }] : []),
            { type: 'text', text: promptOptions.systemPrompt ? `User: ${text}` : text },
        ];
        const cancel = () => void context.notify(acp.methods.agent.session.cancel, { sessionId: session.sessionId }).catch(() => undefined);
        promptOptions.signal?.addEventListener('abort', cancel, { once: true });
        if (promptOptions.signal?.aborted)
            cancel();
        const done = session.prompt(blocks);
        done.catch(() => undefined); // surfaced through nextUpdate()
        try {
            while (true) {
                const message = await session.nextUpdate();
                if (message.kind === 'stop') {
                    if (message.stopReason === 'refusal')
                        throw new Error(`${info.name} refused to answer this prompt`);
                    break;
                }
                const update = message.update;
                options.onUpdate?.(update);
                if (update.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text' && update.content.text)
                    yield update.content.text;
            }
        }
        finally {
            promptOptions.signal?.removeEventListener('abort', cancel);
            session.dispose();
            current = null;
        }
    }
    return {
        agentInfo: info,
        async prompt(text, promptOptions) {
            let out = '';
            for await (const chunk of promptStream(text, promptOptions))
                out += chunk;
            return out;
        },
        promptStream,
        async cancel() {
            if (current)
                await context.notify(acp.methods.agent.session.cancel, { sessionId: current.sessionId }).catch(() => undefined);
        },
        close: closeAll,
    };
}
//# sourceMappingURL=session.js.map