import { randomUUID } from 'crypto';
import type { ChatMessage, GenerateOptions, InitializeProgress } from '@ultimate-ai-connector/core';
import { loadAcpSdk } from '@ultimate-ai-connector/core';

/** The parts of NodeEngine the agent uses (a fake can stand in for tests). */
export interface AgentEngine {
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    transcribe?(audio: Uint8Array): Promise<{ text: string }>;
    caption?(image: string): Promise<string>;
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
    history: ChatMessage[];
    abort?: AbortController;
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
            sessions.set(sessionId, { history: [] });
            return { sessionId };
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
                let reply = '';
                for await (const chunk of engine.generateStream(text, { systemPrompt: options.systemPrompt, messages: session.history, signal: abort.signal })) {
                    if (abort.signal.aborted) break;
                    reply += chunk;
                    await send('agent_message_chunk', chunk);
                }
                session.history.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
                return { stopReason: abort.signal.aborted ? 'cancelled' : 'end_turn' };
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
