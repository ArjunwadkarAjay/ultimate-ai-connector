import { AgentDetectionHost } from '@ultimate-ai-connector/core';
/** An agent the bridge can start, as shown to the web page (never the command line). */
export interface BridgeAgent {
    name: string;
    displayName: string;
    command: string;
    args: string[];
}
/** The page-facing view of an agent. */
export declare function publicAgent(agent: BridgeAgent): {
    name: string;
    displayName: string;
};
/** `ultimate-ai-connector-acp` from @ultimate-ai-connector/node, when it is installed next to the bridge. */
export declare function connectorAgents(env?: Record<string, string | undefined>, resolve?: (id: string) => string): BridgeAgent[];
/** Agents the user listed in ~/.config/ultimate-ai-connector/agents.json: [{ name, displayName?, command, args? }]. */
export declare function configuredAgents(file?: string): Promise<BridgeAgent[]>;
export interface DiscoverOptions {
    /** Only these agents (names). */
    only?: string[];
    host?: AgentDetectionHost;
    configFile?: string;
    env?: Record<string, string | undefined>;
    extra?: BridgeAgent[];
}
/** Every agent the bridge can offer: installed known agents, UltimateAIConnector, and configured ones. */
export declare function discoverAgents(options?: DiscoverOptions): Promise<BridgeAgent[]>;
/** The `ultimate-ai-connector-acp` launch for an account, for `bridge login` / `bridge logout`. */
export declare function accountAgent(provider: string, env?: Record<string, string | undefined>, resolve?: (id: string) => string): BridgeAgent | undefined;
