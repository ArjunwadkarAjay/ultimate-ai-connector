import { AcpEngine, AcpTransport, AgentConfig, AgentDetectionHost, AgentLaunch } from '@ultimate-ai-connector/core';
/** The `ultimate-ai-connector-acp` command of this package, run with the current Node binary. */
export declare function connectorAgentLaunch(args?: string[]): AgentLaunch;
/**
 * How to start the agent: an explicit command, ultimate-ai-connector itself ('on-device' or 'byok'), or a known
 * agent found on this machine. Throws with install help when it is missing.
 */
export declare function resolveAgentLaunch(agent: AgentConfig, host?: AgentDetectionHost): Promise<AgentLaunch>;
/** Start an ACP agent as a subprocess and talk to it over stdio (newline-delimited JSON-RPC). */
export declare function spawnAgent(agent: AgentConfig, host?: AgentDetectionHost): Promise<AcpTransport & {
    pid?: number;
}>;
/** forceEngine 'acp' in Node: any ACP agent started as a subprocess. */
export declare class AcpClientEngine extends AcpEngine {
    constructor(host?: AgentDetectionHost);
}
