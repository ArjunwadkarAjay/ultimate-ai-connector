import { BridgeConnectOptions, BridgeAgent } from './transport.js';
export interface BridgePermissionRequest {
    title?: string;
    kind?: string;
    options: Array<{
        optionId: string;
        name: string;
        kind: string;
    }>;
    raw: unknown;
}
export interface ConnectBridgeOptions extends BridgeAgent, BridgeConnectOptions {
    /** Answer the agent's permission requests; return the chosen `optionId`. Default: refuse everything. */
    onPermissionRequest?: (request: BridgePermissionRequest) => string | undefined | Promise<string | undefined>;
    /** Every raw ACP `session/update` (tool calls, plans, thoughts). */
    onUpdate?: (update: {
        sessionUpdate: string;
        [key: string]: unknown;
    }) => void;
    /** Application name sent to the agent. Default 'ultimate-ai-connector-sdk'. */
    clientName?: string;
}
export interface PromptOptions {
    signal?: AbortSignal;
    /** Instructions placed before the prompt. */
    systemPrompt?: string;
}
export interface BridgeAgentInfo {
    name: string;
    title?: string;
    version?: string;
    protocolVersion: number;
    promptCapabilities: {
        image?: boolean;
        audio?: boolean;
        embeddedContext?: boolean;
    };
}
/** A live connection to one agent through the bridge. Each `prompt()` runs in a new agent session. */
export interface BridgeSession {
    readonly agentInfo: BridgeAgentInfo;
    /** Ask the agent and collect the whole answer. */
    prompt(text: string, options?: PromptOptions): Promise<string>;
    /** Ask the agent and receive the answer as it streams. */
    promptStream(text: string, options?: PromptOptions): AsyncGenerator<string, void, unknown>;
    /** Stop the turn that is running, if any. */
    cancel(): Promise<void>;
    /** Disconnect; the bridge stops the agent. */
    close(): Promise<void>;
}
/**
 * Connect to an agent through the local bridge (`npx @ultimate-ai-connector/bridge`) and talk to it
 * over the Agent Client Protocol, without any inference engine. Rejects with a readable message when
 * the bridge is not running, the pairing code is wrong, or this site is not allowed.
 */
export declare function connectBridge(options: ConnectBridgeOptions): Promise<BridgeSession>;
