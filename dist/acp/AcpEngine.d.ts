import { AbstractInferenceEngine, AgentConfig, FinishInfo, GenerateOptions, GenerateResponse, InitializeOptions } from '../engine.js';
/** A bidirectional ACP message stream (the SDK's `Stream`), plus how to close the transport under it. */
export interface AcpTransport {
    stream: {
        writable: WritableStream<any>;
        readable: ReadableStream<any>;
    };
    close(): void | Promise<void>;
    /** Why the agent may have failed (e.g. the last lines it wrote to stderr), added to start-up errors. */
    diagnostics?(): string | undefined | Promise<string | undefined>;
}
/** Opens a transport to the agent: a subprocess's stdio in Node, a WebSocket to the bridge in browsers. */
export type AcpTransportFactory = (agent: AgentConfig) => Promise<AcpTransport>;
/** Facts about the connected agent, from `initialize`. */
export interface AcpAgentInfo {
    name: string;
    title?: string;
    version?: string;
    protocolVersion: number;
    promptCapabilities: {
        image?: boolean;
        audio?: boolean;
        embeddedContext?: boolean;
    };
    /** Ways the agent lets the user sign in (ACP `authenticate`), e.g. ultimate-ai-connector's `chatgpt` agent. */
    authMethods: Array<{
        id: string;
        name: string;
        description?: string | null;
    }>;
    /** The agent's `_meta` from `initialize` (extensions, e.g. sign-in status). */
    meta?: Record<string, unknown>;
}
/** A setting the agent offers for its sessions (ACP `configOptions`): its model, mode, reasoning level… */
export interface AcpConfigOption {
    id: string;
    name: string;
    description?: string;
    /** 'model', 'mode', 'thought_level' or the agent's own category. */
    category?: string;
    type: 'select' | 'boolean';
    currentValue: string | boolean;
    /** The choices of a 'select' option. */
    options?: Array<{
        value: string;
        name: string;
        description?: string;
    }>;
}
type Sdk = typeof import('@agentclientprotocol/sdk');
/** The ACP SDK is loaded on first use, so apps that never talk to an agent do not bundle-load it. */
export declare function loadAcpSdk(): Promise<Sdk>;
/**
 * Text generation through an ACP agent (Agent Client Protocol v1). Platform wrappers provide the
 * transport; everything else (initialize, sessions, streaming, cancel, permissions) is shared.
 */
export declare class AcpEngine extends AbstractInferenceEngine {
    private readonly openTransport;
    private readonly defaultCwd;
    private transport;
    private connection;
    private context;
    private agent;
    private info;
    private session;
    private lastStopReason;
    private configOptions;
    /** Settings the app chose; applied to every session the engine opens. */
    private chosenConfig;
    private lastFinish;
    constructor(openTransport: AcpTransportFactory, defaultCwd?: () => string | Promise<string>);
    initialize(options?: InitializeOptions): Promise<void>;
    /**
     * Sign the user in with the agent (ACP `authenticate`). The agent runs the sign-in on its own
     * computer, e.g. by opening the system browser. Resolves with the agent's `_meta` reply.
     */
    authenticate(methodId?: string): Promise<Record<string, unknown> | undefined>;
    /** Sign the user out of the agent (ACP `logout`). */
    logout(): Promise<void>;
    /** The connected agent (name, version, what prompt content it accepts). */
    getAgentInfo(): AcpAgentInfo | null;
    private openSession;
    private readConfigOptions;
    private sendConfigOption;
    /**
     * The settings the agent offers (its models, modes, reasoning levels…), from ACP `configOptions`.
     * Opens a session to ask when none is open yet. Empty when the agent offers none.
     */
    getConfigOptions(): Promise<AcpConfigOption[]>;
    /** Choose one of the agent's settings, e.g. `setConfigOption('model', 'opus')`. Applies to the open session and every new one. */
    setConfigOption(id: string, value: string | boolean): Promise<AcpConfigOption[]>;
    /** The agent's own model list (its 'model' setting), for a model picker. */
    listModels(): Promise<Array<{
        id: string;
        name: string;
    }>>;
    /** `effort` maps to the agent's reasoning setting (category 'thought_level') when it has that level. */
    private applyEffort;
    generate(text: string, options?: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    /** What the last turn reported: stop reason, context fill and cost (ACP `usage_update`). */
    getLastFinish(): FinishInfo;
    /** Why the last turn ended: 'end_turn', 'max_tokens', 'max_turn_requests', 'refusal' or 'cancelled'. */
    getLastStopReason(): string | undefined;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
}
/**
 * The answer to `session/request_permission`. A valid choice from the app is used as is. Otherwise the
 * request is refused by selecting the agent's own reject option (`reject_once`, else `reject_always`), so
 * the agent sees a normal "no" and goes on with the turn. `cancelled` is only for a turn the user cancelled,
 * and is used here only when the agent offers no reject option.
 */
export declare function permissionOutcome(options: Array<{
    optionId: string;
    kind?: string;
}>, choice: string | undefined): {
    outcome: {
        outcome: "selected";
        optionId: string;
    };
} | {
    outcome: {
        outcome: "cancelled";
        optionId?: undefined;
    };
};
export declare function agentLabel(agent: AgentConfig): string;
export {};
