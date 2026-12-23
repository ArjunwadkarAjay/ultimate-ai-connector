/**
 * Known ACP agents and how to start them. Prefer a binary the user already installed; otherwise use
 * the official adapter, pinned to a reviewed version, but only when the agent's own CLI is installed
 * (that is where the user's login lives). Detection runs only in Node (the bridge or a Node app).
 */
export interface AgentLaunch {
    command: string;
    args: string[];
}
interface LaunchCandidate extends AgentLaunch {
    /** Use only if this binary is on PATH (defaults to `command`). */
    requires?: string;
    /** Use only if `<command> --help` mentions this text (for flags that changed between versions). */
    helpIncludes?: string;
}
export interface KnownAgent {
    name: string;
    displayName: string;
    /** How the user gets it, shown when it is missing. */
    install: string;
    homepage: string;
    candidates: LaunchCandidate[];
}
export declare const KNOWN_AGENTS: KnownAgent[];
export declare function getKnownAgent(name: string): KnownAgent | undefined;
/** Node-only helpers, injectable for tests. */
export interface AgentDetectionHost {
    /** Absolute path of an executable on PATH, or undefined. */
    which(command: string): Promise<string | undefined>;
    /** `<command> --help` output ('' when it fails). */
    help(command: string): Promise<string>;
}
export interface DetectedAgent extends AgentLaunch {
    name: string;
    displayName: string;
}
/** How to start a known agent on this machine, or undefined when it is not installed. */
export declare function resolveKnownAgent(agent: KnownAgent, host?: AgentDetectionHost): Promise<DetectedAgent | undefined>;
/** Every known agent installed on this machine. */
export declare function findInstalledAgents(host?: AgentDetectionHost): Promise<DetectedAgent[]>;
/** The default host: PATH lookup and `--help` via Node built-ins (imported only when used). */
export declare function nodeDetectionHost(env?: Record<string, string | undefined>): Promise<AgentDetectionHost>;
export {};
