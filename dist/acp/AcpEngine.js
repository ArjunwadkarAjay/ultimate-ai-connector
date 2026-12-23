import { AbstractInferenceEngine } from '../engine.js';
import { promptBlocks } from './prompt.js';
let sdk = null;
/** The ACP SDK is loaded on first use, so apps that never talk to an agent do not bundle-load it. */
export function loadAcpSdk() {
    sdk ??= import('@agentclientprotocol/sdk');
    return sdk;
}
/**
 * Text generation through an ACP agent (Agent Client Protocol v1). Platform wrappers provide the
 * transport; everything else (initialize, sessions, streaming, cancel, permissions) is shared.
 */
export class AcpEngine extends AbstractInferenceEngine {
    openTransport;
    defaultCwd;
    transport = null;
    connection = null;
    context = null;
    agent = {};
    info = null;
    session = null;
    lastStopReason;
    configOptions = [];
    /** Settings the app chose; applied to every session the engine opens. */
    chosenConfig = new Map();
    lastFinish = {};
    constructor(openTransport, defaultCwd = () => '/') {
        super();
        this.openTransport = openTransport;
        this.defaultCwd = defaultCwd;
    }
    async initialize(options = {}) {
        if (this.initialized)
            return;
        if (!options.agent)
            throw new Error("forceEngine 'acp' needs `agent`, e.g. { name: 'opencode' } or { command: 'my-agent', args: ['--acp'] }");
        this.agent = options.agent;
        const acp = await loadAcpSdk();
        options.onProgress?.({ progress: 0, text: `Connecting to ${agentLabel(this.agent)}…` });
        this.transport = await this.openTransport(this.agent);
        const agent = this.agent;
        const app = acp.client({ name: 'ultimate-ai-connector' })
            .onRequest(acp.methods.client.session.requestPermission, async ({ params }) => {
            const choice = await agent.onPermissionRequest?.({
                title: params.toolCall?.title,
                kind: params.toolCall?.kind,
                options: (params.options ?? []).map((o) => ({ optionId: o.optionId, name: o.name, kind: o.kind })),
                raw: params,
            });
            return permissionOutcome(params.options ?? [], choice);
        });
        this.connection = app.connect(this.transport.stream);
        this.context = this.connection.agent;
        try {
            const response = await this.context.request(acp.methods.agent.initialize, {
                protocolVersion: acp.PROTOCOL_VERSION,
                // ultimate-ai-connector gives agents no file system or terminal of its own: they work in their session folder.
                clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
                clientInfo: { name: 'ultimate-ai-connector', title: 'ultimate-ai-connector', version: '0.1.0' },
            });
            this.info = {
                name: response.agentInfo?.name ?? agentLabel(this.agent),
                title: response.agentInfo?.title ?? undefined,
                version: response.agentInfo?.version ?? undefined,
                protocolVersion: response.protocolVersion,
                promptCapabilities: response.agentCapabilities?.promptCapabilities ?? {},
                authMethods: (response.authMethods ?? []).map((m) => ({ id: m.id, name: m.name, description: m.description })),
                meta: response._meta ?? undefined,
            };
            if (response.protocolVersion !== acp.PROTOCOL_VERSION) {
                throw new Error(`${this.info.name} speaks ACP version ${response.protocolVersion}; ultimate-ai-connector supports version ${acp.PROTOCOL_VERSION}`);
            }
        }
        catch (error) {
            // Read the agent's own explanation (e.g. "not logged in") before the transport is closed.
            const details = await this.transport?.diagnostics?.();
            await this.dispose();
            throw new Error(`Could not start ${agentLabel(this.agent)} over ACP: ${error?.message ?? error}${details ? ` (${details})` : ''}`);
        }
        options.onProgress?.({ progress: 1, text: `Connected to ${this.info.title ?? this.info.name}` });
        this.initialized = true;
    }
    /**
     * Sign the user in with the agent (ACP `authenticate`). The agent runs the sign-in on its own
     * computer, e.g. by opening the system browser. Resolves with the agent's `_meta` reply.
     */
    async authenticate(methodId) {
        if (!this.initialized || !this.context)
            throw new Error('ACP engine not initialized');
        const id = methodId ?? this.info?.authMethods[0]?.id;
        if (!id)
            throw new Error(`${this.info?.name ?? 'The agent'} offers no sign-in method`);
        const acp = await loadAcpSdk();
        const response = await this.context.request(acp.methods.agent.authenticate, { methodId: id });
        return response?._meta ?? undefined;
    }
    /** Sign the user out of the agent (ACP `logout`). */
    async logout() {
        if (!this.initialized || !this.context)
            throw new Error('ACP engine not initialized');
        const acp = await loadAcpSdk();
        await this.context.request(acp.methods.agent.logout, {});
    }
    /** The connected agent (name, version, what prompt content it accepts). */
    getAgentInfo() {
        return this.info;
    }
    async openSession() {
        if (this.agent.keepSession && this.session)
            return this.session;
        const request = { cwd: this.agent.cwd ?? await this.defaultCwd(), mcpServers: this.agent.mcpServers ?? [] };
        const session = await this.context.buildSession(request).start();
        this.readConfigOptions(session.newSessionResponse?.configOptions);
        // A new session starts with the agent's defaults: apply what the app chose.
        for (const [id, value] of this.chosenConfig)
            await this.sendConfigOption(session.sessionId, id, value);
        if (this.agent.keepSession)
            this.session = session;
        return session;
    }
    readConfigOptions(options) {
        if (!Array.isArray(options))
            return;
        this.configOptions = options.map((option) => ({
            id: String(option.id),
            name: String(option.name ?? option.id),
            ...(option.description ? { description: String(option.description) } : {}),
            ...(option.category ? { category: String(option.category) } : {}),
            type: option.type === 'boolean' ? 'boolean' : 'select',
            currentValue: option.currentValue,
            ...(Array.isArray(option.options) ? { options: flattenChoices(option.options) } : {}),
        }));
    }
    async sendConfigOption(sessionId, id, value) {
        if (!this.configOptions.some(option => option.id === id))
            return; // this agent has no such setting
        const acp = await loadAcpSdk();
        const response = await this.context.request(acp.methods.agent.session.setConfigOption, { sessionId, configId: id, value });
        this.readConfigOptions(response?.configOptions);
    }
    /**
     * The settings the agent offers (its models, modes, reasoning levels…), from ACP `configOptions`.
     * Opens a session to ask when none is open yet. Empty when the agent offers none.
     */
    async getConfigOptions() {
        if (!this.initialized || !this.context)
            throw new Error('ACP engine not initialized');
        if (!this.configOptions.length) {
            const session = await this.openSession();
            if (!this.agent.keepSession)
                session.dispose();
        }
        return this.configOptions.map(option => ({ ...option, currentValue: this.chosenConfig.get(option.id) ?? option.currentValue }));
    }
    /** Choose one of the agent's settings, e.g. `setConfigOption('model', 'opus')`. Applies to the open session and every new one. */
    async setConfigOption(id, value) {
        if (!this.initialized || !this.context)
            throw new Error('ACP engine not initialized');
        const options = await this.getConfigOptions();
        const option = options.find(item => item.id === id);
        if (!option)
            throw new Error(`${this.info?.name ?? 'The agent'} has no setting "${id}". Settings: ${options.map(item => item.id).join(', ') || 'none'}`);
        if (option.type === 'select' && !option.options?.some(choice => choice.value === value)) {
            throw new Error(`"${String(value)}" is not a choice for ${option.name}: ${option.options?.map(choice => choice.value).join(', ')}`);
        }
        this.chosenConfig.set(id, value);
        if (this.session)
            await this.sendConfigOption(this.session.sessionId, id, value);
        return this.getConfigOptions();
    }
    /** The agent's own model list (its 'model' setting), for a model picker. */
    async listModels() {
        const model = (await this.getConfigOptions()).find(option => option.category === 'model' || option.id === 'model');
        return model?.options?.map(choice => ({ id: choice.value, name: choice.name })) ?? [];
    }
    /** `effort` maps to the agent's reasoning setting (category 'thought_level') when it has that level. */
    async applyEffort(sessionId, effort) {
        if (!effort)
            return;
        const level = this.configOptions.find(option => option.category === 'thought_level');
        if (!level?.options?.some(choice => choice.value === effort) || level.currentValue === effort)
            return;
        await this.sendConfigOption(sessionId, level.id, effort);
    }
    async generate(text, options = {}) {
        const start = Date.now();
        let content = '';
        let first = 0;
        for await (const chunk of this.generateStream(text, options)) {
            if (!first && chunk)
                first = Date.now();
            content += chunk;
        }
        const latency = Date.now() - start;
        return { content, latency, engine: 'acp', timeToFirstTokenMs: first ? first - start : latency, tokensPerSecond: this.lastMetrics?.tokensPerSecond, ...(this.lastFinish.stopReason ? { stopReason: this.lastFinish.stopReason } : {}) };
    }
    async *generateStream(text, options = {}) {
        if (!this.initialized || !this.context)
            throw new Error('ACP engine not initialized');
        const acp = await loadAcpSdk();
        const session = await this.openSession();
        const blocks = this.agent.keepSession ? promptBlocks(text, { systemPrompt: options.systemPrompt }) : promptBlocks(text, options);
        const start = Date.now();
        let firstChunk = 0;
        let chars = 0;
        const cancel = () => void this.context.notify(acp.methods.agent.session.cancel, { sessionId: session.sessionId }).catch(() => undefined);
        options.signal?.addEventListener('abort', cancel, { once: true });
        if (options.signal?.aborted)
            cancel();
        await this.applyEffort(session.sessionId, options.effort);
        const finish = {};
        const done = session.prompt(blocks);
        done.catch(() => undefined); // surfaced through nextUpdate()
        try {
            while (true) {
                const message = await session.nextUpdate();
                if (message.kind === 'stop') {
                    this.lastStopReason = message.stopReason;
                    finish.stopReason = message.stopReason === 'end_turn' ? 'end' : message.stopReason;
                    if (message.stopReason === 'refusal')
                        throw new Error(`${this.info?.name ?? 'The agent'} refused to answer this prompt`);
                    break;
                }
                const update = message.update;
                this.agent.onUpdate?.(update);
                if (update.sessionUpdate === 'usage_update' && typeof update.used === 'number') {
                    finish.context = { usedTokens: update.used, ...(typeof update.size === 'number' && update.size > 0 ? { contextWindow: update.size } : {}) };
                    if (update.cost && typeof update.cost.amount === 'number')
                        finish.cost = { amount: update.cost.amount, currency: String(update.cost.currency ?? 'USD') };
                }
                else if (update.sessionUpdate === 'config_option_update') {
                    this.readConfigOptions(update.configOptions);
                }
                if (update.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text' && update.content.text) {
                    if (!firstChunk)
                        firstChunk = Date.now();
                    chars += update.content.text.length;
                    yield update.content.text;
                }
            }
        }
        finally {
            options.signal?.removeEventListener('abort', cancel);
            if (!this.agent.keepSession)
                session.dispose();
            const elapsed = Math.max(1, Date.now() - start);
            const tokens = Math.round(chars / 4);
            this.lastMetrics = {
                latencyMs: elapsed,
                timeToFirstTokenMs: firstChunk ? firstChunk - start : elapsed,
                tokensPerSecond: tokens / (elapsed / 1000),
                totalTokens: tokens,
            };
            this.lastFinish = finish;
        }
        options.onFinish?.(finish);
    }
    /** What the last turn reported: stop reason, context fill and cost (ACP `usage_update`). */
    getLastFinish() {
        return this.lastFinish;
    }
    /** Why the last turn ended: 'end_turn', 'max_tokens', 'max_turn_requests', 'refusal' or 'cancelled'. */
    getLastStopReason() {
        return this.lastStopReason;
    }
    async dispose() {
        this.session?.dispose?.();
        this.session = null;
        try {
            this.connection?.close();
        }
        catch {
            // already closed
        }
        this.connection = null;
        this.context = null;
        const transport = this.transport;
        this.transport = null;
        await transport?.close();
        this.initialized = false;
    }
    async clearCache() {
        // Agents keep their own state; nothing is cached by ultimate-ai-connector.
    }
}
/**
 * The answer to `session/request_permission`. A valid choice from the app is used as is. Otherwise the
 * request is refused by selecting the agent's own reject option (`reject_once`, else `reject_always`), so
 * the agent sees a normal "no" and goes on with the turn. `cancelled` is only for a turn the user cancelled,
 * and is used here only when the agent offers no reject option.
 */
export function permissionOutcome(options, choice) {
    if (choice && options.some(o => o.optionId === choice))
        return { outcome: { outcome: 'selected', optionId: choice } };
    const reject = options.find(o => o.kind === 'reject_once') ?? options.find(o => o.kind === 'reject_always');
    return reject ? { outcome: { outcome: 'selected', optionId: reject.optionId } } : { outcome: { outcome: 'cancelled' } };
}
export function agentLabel(agent) {
    return agent.name ?? agent.command ?? 'the agent';
}
/** ACP select choices may come grouped; flatten them into one list. */
function flattenChoices(choices) {
    return choices.flatMap((choice) => Array.isArray(choice?.options)
        ? flattenChoices(choice.options)
        : [{ value: String(choice.value), name: String(choice.name ?? choice.value), ...(choice.description ? { description: String(choice.description) } : {}) }]);
}
//# sourceMappingURL=AcpEngine.js.map