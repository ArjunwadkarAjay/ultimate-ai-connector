import type { GenerateOptions, InitializeProgress } from '@ultimate-ai-connector/core';
/** The parts of NodeEngine the agent uses (a fake can stand in for tests). */
export interface AgentEngine {
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    transcribe?(audio: Uint8Array): Promise<{
        text: string;
    }>;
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
    progress?: {
        listener?: (info: InitializeProgress) => void;
    };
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
    method: {
        id: string;
        name: string;
        description?: string;
    };
    status(): AgentAccountStatus;
    /** Runs the provider's sign-in on this computer (opens the system browser). */
    signIn(): Promise<AgentAccountStatus>;
    signOut(): Promise<void>;
}
export interface AgentAccountStatus {
    signedIn: boolean;
    account?: {
        id?: string;
        name?: string;
        email?: string;
        plan?: string;
    };
}
/** The `_meta` key carrying the sign-in status. */
export declare const ACCOUNT_META_KEY = "ultimate-ai-connector/account";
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
    models?: Array<{
        id: string;
        name: string;
    }>;
}
/** ACP dropdowns that compatible clients can show in their session settings UI. */
export declare function connectorConfigOptions(current?: ConnectorSettings, available?: ConnectorAvailable): AcpSelectConfigOption[];
/**
 * ultimate-ai-connector as an ACP agent: an editor or any ACP client sends prompts, and ultimate-ai-connector answers with
 * its device-routed model (or the user's API key in `--byok` mode). Images are captioned and audio
 * is transcribed on the device, then given to the text model as context.
 */
export declare function createConnectorAgent(engine: AgentEngine, options?: ConnectorAgentOptions): Promise<import("@agentclientprotocol/sdk").AgentApp>;
/** Turn ACP content blocks into one text turn: text as-is, files as context, images captioned, audio transcribed. */
export declare function promptText(blocks: any[], engine: AgentEngine, note?: (text: string) => Promise<unknown>): Promise<string>;
export {};
