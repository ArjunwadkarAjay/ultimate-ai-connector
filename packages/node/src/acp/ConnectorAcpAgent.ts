import { randomUUID } from 'crypto';
import type { GenerateOptions, InitializeProgress, ReasoningEffort } from '@ultimate-ai-connector/core';
import { Conversation, DEFAULT_MODEL_CATALOG, DEFAULT_TASK_CATALOG, loadAcpSdk, REASONING_EFFORTS } from '@ultimate-ai-connector/core';

/** The parts of NodeEngine the agent uses (a fake can stand in for tests). */
export interface AgentEngine {
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    transcribe?(audio: Uint8Array): Promise<{ text: string }>;
    caption?(image: string): Promise<string>;
    /** The text model's context window, for the client's context meter (ACP `usage_update`). */
    getContextWindow?(): number | undefined;
}

interface AcpSelectOption {
    value: string;
    name: string;
    description?: string;
}

interface AcpSelectConfigOption {
    id: string;
    name: string;
    description?: string;
    category?: string;
    type: 'select';
    currentValue: string;
    options: AcpSelectOption[];
}

export interface ConnectorAgentOptions {
    /** Shown to clients (agentInfo). */
    title?: string;
    version?: string;
    /** System prompt for every session. */
    systemPrompt?: string;
    /** Receives model download/loading progress while a prompt waits for it. */
    progress?: { listener?: (info: InitializeProgress) => void };
    /** Diagnostics; never stdout (stdout carries the protocol). */
    log?: (message: string) => void;
    /** `--account` mode: the user signs in through ACP `authenticate` before prompting. */
    account?: AgentAccount;
    /** ACP session selectors shown by compatible clients. */
    configOptions?: AcpSelectConfigOption[];
    /** Apply a client's ACP session setting (e.g. by selecting a model). */
    onConfigOption?: (configId: string, value: string | boolean) => Promise<void> | void;
}

/** Sign-in for `--account` mode, reported to clients in `_meta['ultimate-ai-connector/account']`. */
export interface AgentAccount {
    method: { id: string; name: string; description?: string };
    status(): AgentAccountStatus;
    /** Runs the provider's sign-in on this computer (opens the system browser). */
    signIn(): Promise<AgentAccountStatus>;
    signOut(): Promise<void>;
}

export interface AgentAccountStatus {
    signedIn: boolean;
    account?: { id?: string; name?: string; email?: string; plan?: string };
}

/** The `_meta` key carrying the sign-in status. */
export const ACCOUNT_META_KEY = 'ultimate-ai-connector/account';

interface SessionState {
    conversation: Conversation;
    abort?: AbortController;
    config: Record<string, string>;
}

const RESPONSE_LENGTH = {
    concise: { maxTokens: 512 },
    balanced: { maxTokens: 1024 },
    detailed: { maxTokens: 2048 },
} as const;

export interface ConnectorSettings {
    model?: string;
    responseLength?: string;
    creativity?: string;
    /** Cloud sources: reasoning effort ('auto' leaves it to the provider). */
    effort?: string;
    /** Cloud sources: 'standard' or 'fast'. */
    speed?: string;
    tasks?: Record<string, string>;
}

export interface ConnectorAvailable {
    /** Offer the on-device model catalog (default true). */
    model?: boolean;
    tasks?: boolean;
    /** A cloud source (key or account): offer effort and speed, and `models` as the model choices. */
    cloud?: boolean;
    /** The key's or account's models, from the provider's list. */
    models?: Array<{ id: string; name: string }>;
}

const EFFORT_NAMES: Record<ReasoningEffort, string> = { none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

/** ACP dropdowns that compatible clients can show in their session settings UI. */
export function connectorConfigOptions(current: ConnectorSettings = {}, available: ConnectorAvailable = {}): AcpSelectConfigOption[] {
    if (available.cloud) return cloudConfigOptions(current, available.models ?? []);
    return deviceConfigOptions(current, available);
}

const responseLengthOption = (current: ConnectorSettings): AcpSelectConfigOption => ({
    id: 'response-length', name: 'Response length', description: 'Controls the maximum number of generated tokens.', category: 'model_config', type: 'select', currentValue: current.responseLength ?? 'balanced', options: [
        { value: 'concise', name: 'Concise' }, { value: 'balanced', name: 'Balanced' }, { value: 'detailed', name: 'Detailed' },
    ],
});

const creativityOption = (current: ConnectorSettings): AcpSelectConfigOption => ({
    id: 'creativity', name: 'Creativity', description: 'Controls sampling temperature where supported by the selected engine.', category: 'model_config', type: 'select', currentValue: current.creativity ?? 'balanced', options: [
        { value: 'focused', name: 'Focused' }, { value: 'balanced', name: 'Balanced' }, { value: 'creative', name: 'Creative' },
    ],
});

/** A key or an account: the provider's models, reasoning effort and speed. */
function cloudConfigOptions(current: ConnectorSettings, models: Array<{ id: string; name: string }>): AcpSelectConfigOption[] {
    const modelOptions = models.map(model => ({ value: model.id, name: model.name }));
    if (current.model && !modelOptions.some(option => option.value === current.model)) modelOptions.unshift({ value: current.model, name: `${current.model} (configured)` });
    const effort = current.effort && (current.effort === 'auto' || REASONING_EFFORTS.includes(current.effort as ReasoningEffort)) ? current.effort : 'auto';
    return [
        ...(modelOptions.length ? [{ id: 'model', name: 'Model', description: 'The provider\'s model for this key or account.', category: 'model', type: 'select' as const, currentValue: current.model ?? modelOptions[0].value, options: modelOptions }] : []),
        { id: 'effort', name: 'Reasoning effort', description: 'How much the model reasons before it answers (reasoning models only; not every model takes every level).', category: 'thought_level', type: 'select', currentValue: effort, options: [
            { value: 'auto', name: 'Model default' }, ...REASONING_EFFORTS.map(level => ({ value: level, name: EFFORT_NAMES[level] })),
        ] },
        { id: 'speed', name: 'Speed', description: 'Fast asks for the provider\'s fast mode where the model has one (it can cost more).', category: 'model_config', type: 'select', currentValue: current.speed === 'fast' ? 'fast' : 'standard', options: [
            { value: 'standard', name: 'Standard' }, { value: 'fast', name: 'Fast' },
        ] },
        responseLengthOption(current),
        creativityOption(current),
    ];
}

function deviceConfigOptions(current: ConnectorSettings, available: ConnectorAvailable): AcpSelectConfigOption[] {
    const includeModel = available.model ?? true;
    const includeTasks = available.tasks ?? true;
    const modelOptions = [
        { value: 'auto', name: 'Automatic (fit this device)' },
        ...DEFAULT_MODEL_CATALOG.models.filter(model => model.gguf).map(model => ({ value: model.id, name: model.name })),
    ];
    if (current.model && current.model !== 'auto' && !modelOptions.some(option => option.value === current.model)) {
        modelOptions.push({ value: current.model, name: `${current.model} (configured)` });
    }
    const selectedModel = modelOptions.some(option => option.value === current.model) ? current.model! : 'auto';
    const options: AcpSelectConfigOption[] = [
        ...(includeModel ? [{ id: 'model', name: 'Model', description: 'Choose a text model or let the device router select one.', category: 'model', type: 'select' as const, currentValue: selectedModel, options: modelOptions }] : []),
        responseLengthOption(current),
        creativityOption(current),
    ];
    if (!includeTasks) return options;
    for (const [task, label] of [['speech-to-text', 'Speech to text'], ['image-to-text', 'Image understanding']] as const) {
        const models = DEFAULT_TASK_CATALOG.models.filter(model => model.tasks.includes(task));
        if (!models.length) continue;
        const taskOptions = [{ value: 'auto', name: 'Automatic' }, ...models.map(model => ({ value: model.id, name: model.name }))];
        const selectedTaskModel = current.tasks?.[task];
        if (selectedTaskModel && selectedTaskModel !== 'auto' && !taskOptions.some(option => option.value === selectedTaskModel)) {
            taskOptions.push({ value: selectedTaskModel, name: `${selectedTaskModel} (configured)` });
        }
        options.push({
            id: `task:${task}`, name: `${label} model`, category: 'model_config', type: 'select' as const,
            currentValue: selectedTaskModel ?? 'auto', options: taskOptions,
        });
    }
    return options;
}

/**
 * ultimate-ai-connector as an ACP agent: an editor or any ACP client sends prompts, and ultimate-ai-connector answers with
 * its device-routed model (or the user's API key in `--byok` mode). Images are captioned and audio
 * is transcribed on the device, then given to the text model as context.
 */
export async function createConnectorAgent(engine: AgentEngine, options: ConnectorAgentOptions = {}) {
    const acp = await loadAcpSdk();
    const sessions = new Map<string, SessionState>();
    const log = options.log ?? (() => undefined);
    const account = options.account;
    const configOptions = options.configOptions ?? connectorConfigOptions();
    const requireSignIn = () => {
        if (account && !account.status().signedIn) throw acp.RequestError.authRequired(undefined, `Sign in first (${account.method.name}).`);
    };

    return acp.agent({ name: 'ultimate-ai-connector' })
        .onRequest(acp.methods.agent.initialize, async () => ({
            protocolVersion: acp.PROTOCOL_VERSION,
            agentCapabilities: {
                loadSession: false,
                promptCapabilities: { image: Boolean(engine.caption), audio: Boolean(engine.transcribe), embeddedContext: true },
            },
            agentInfo: { name: 'ultimate-ai-connector', title: options.title ?? 'ultimate-ai-connector', version: options.version ?? '0.1.0' },
            authMethods: account ? [account.method] : [],
            ...(account ? { _meta: { [ACCOUNT_META_KEY]: account.status() } } : {}),
        }))
        .onRequest(acp.methods.agent.authenticate, async ({ params }) => {
            if (!account || params.methodId !== account.method.id) throw acp.RequestError.invalidParams({ methodId: params.methodId }, `Unknown sign-in method "${params.methodId}"`);
            log(`signing in with ${account.method.id}…`);
            try {
                const status = await account.signIn();
                log(`signed in${status.account?.email ? ` as ${status.account.email}` : ''}`);
                return { _meta: { [ACCOUNT_META_KEY]: status } };
            } catch (error) {
                const message = (error as Error)?.message ?? String(error);
                log(`sign-in failed: ${message}`);
                throw acp.RequestError.internalError({ message }, message);
            }
        })
        .onRequest(acp.methods.agent.logout, async () => {
            await account?.signOut();
            return {};
        })
        .onRequest(acp.methods.agent.session.new, async () => {
            requireSignIn();
            const sessionId = randomUUID();
            const config = Object.fromEntries(configOptions.map(option => [option.id, option.currentValue]));
            // Each session remembers its turns and drops the oldest when the next would not fit the context window.
            const conversation = new Conversation({ generateStream: (text, o) => engine.generateStream(text, o), getContextWindow: () => engine.getContextWindow?.() }, { systemPrompt: options.systemPrompt });
            sessions.set(sessionId, { conversation, config });
            return { sessionId, configOptions: configOptions.map(option => ({ ...option, currentValue: config[option.id] })) };
        })
        .onRequest(acp.methods.agent.session.setConfigOption, async ({ params }) => {
            const session = sessions.get(params.sessionId);
            if (!session) throw acp.RequestError.sessionNotFound(params.sessionId);
            const id = params.configId as string;
            const value = params.value;
            const option = configOptions.find(item => item.id === id);
            if (typeof value !== 'string' || !option?.options.some(choice => choice.value === value)) {
                throw acp.RequestError.invalidParams({ configId: id, value }, `Unknown setting or value: ${id}=${String(value)}`);
            }
            await options.onConfigOption?.(id, value);
            session.config[id] = value;
            // The model and task models belong to the one shared engine, so every session sees the change.
            if (id === 'model' || id.startsWith('task:')) for (const other of sessions.values()) other.config[id] = value;
            if (id === 'model') session.conversation.setMessages(session.conversation.messages); // a new model: its own context fill
            return { configOptions: configOptions.map(item => ({ ...item, currentValue: session.config[item.id] })) };
        })
        .onRequest(acp.methods.agent.session.prompt, async ({ params, client, signal }) => {
            const session = sessions.get(params.sessionId);
            if (!session) throw acp.RequestError.sessionNotFound(params.sessionId);
            requireSignIn();
            const abort = new AbortController();
            session.abort = abort;
            const onRequestAbort = () => abort.abort();
            signal.addEventListener('abort', onRequestAbort, { once: true });

            const send = (sessionUpdate: 'agent_message_chunk' | 'agent_thought_chunk', text: string) =>
                client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate, content: { type: 'text', text } } });
            let lastProgress = '';
            if (options.progress) {
                options.progress.listener = info => {
                    const line = `${info.text} ${Math.round(info.progress * 100)}%`;
                    if (line !== lastProgress) {
                        lastProgress = line;
                        void send('agent_thought_chunk', `${line}\n`).catch(() => undefined);
                    }
                };
            }

            try {
                const text = await promptText(params.prompt as any[], engine, note => send('agent_thought_chunk', note));
                const responseLength = RESPONSE_LENGTH[session.config['response-length'] as keyof typeof RESPONSE_LENGTH] ?? RESPONSE_LENGTH.balanced;
                const temperature = session.config.creativity === 'focused' ? 0.3 : session.config.creativity === 'creative' ? 1 : 0.7;
                const effort = REASONING_EFFORTS.includes(session.config.effort as ReasoningEffort) ? session.config.effort as ReasoningEffort : undefined;
                let stopReason: string | undefined;
                for await (const chunk of session.conversation.stream(text, {
                    ...responseLength, temperature, signal: abort.signal,
                    ...(effort ? { effort } : {}),
                    ...(session.config.speed === 'fast' ? { speed: 'fast' as const } : {}),
                    onFinish: info => { stopReason = info.stopReason; },
                })) {
                    if (abort.signal.aborted) break;
                    await send('agent_message_chunk', chunk);
                }
                if (abort.signal.aborted) return { stopReason: 'cancelled' };
                // Tell the client how full the context is (ACP usage_update), when the window is known.
                const context = session.conversation.getContext();
                if (context.contextWindow) {
                    await client.notify(acp.methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'usage_update', used: context.usedTokens, size: context.contextWindow } as any }).catch(() => undefined);
                }
                return { stopReason: stopReason === 'max_tokens' ? 'max_tokens' : 'end_turn' };
            } catch (error) {
                if (abort.signal.aborted) return { stopReason: 'cancelled' };
                const message = (error as Error)?.message ?? String(error);
                log(`prompt failed: ${message}`);
                // Tell the client why (a bare error would reach it as "Internal error").
                throw acp.RequestError.internalError({ message }, message);
            } finally {
                signal.removeEventListener('abort', onRequestAbort);
                if (options.progress) options.progress.listener = undefined;
                session.abort = undefined;
            }
        })
        .onNotification(acp.methods.agent.session.cancel, async ({ params }) => {
            sessions.get(params.sessionId)?.abort?.abort();
        });
}

/** Turn ACP content blocks into one text turn: text as-is, files as context, images captioned, audio transcribed. */
export async function promptText(blocks: any[], engine: AgentEngine, note: (text: string) => Promise<unknown> = async () => undefined): Promise<string> {
    const parts: string[] = [];
    const context: string[] = [];
    let image = 0;
    for (const block of blocks) {
        switch (block.type) {
            case 'text':
                parts.push(block.text);
                break;
            case 'resource': {
                const resource = block.resource ?? {};
                if (typeof resource.text === 'string') context.push(`File ${resource.uri ?? ''}:\n${resource.text}`);
                else context.push(`Attached file ${resource.uri ?? ''} (${resource.mimeType ?? 'binary'}), not readable as text.`);
                break;
            }
            case 'resource_link':
                context.push(`Referenced file: ${block.uri}${block.name ? ` (${block.name})` : ''}`);
                break;
            case 'image': {
                image++;
                if (!engine.caption) throw new Error('This agent cannot read images');
                await note(`Looking at image ${image}…\n`);
                const caption = await engine.caption(`data:${block.mimeType};base64,${block.data}`);
                context.push(`Image ${image} shows: ${caption}`);
                break;
            }
            case 'audio': {
                if (!engine.transcribe) throw new Error('This agent cannot listen to audio');
                await note('Transcribing audio…\n');
                const { text } = await engine.transcribe(Uint8Array.from(Buffer.from(block.data, 'base64')));
                parts.push(text.trim());
                break;
            }
            default:
                break;
        }
    }
    const question = parts.filter(Boolean).join('\n');
    if (context.length === 0) return question;
    return `${context.join('\n\n')}\n\n${question || 'Describe what was shared.'}`;
}
