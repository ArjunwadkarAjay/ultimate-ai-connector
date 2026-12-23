import { BridgeAgent } from './agents.js';
export declare const BRIDGE_VERSION = "0.1.0";
export declare const DEFAULT_BRIDGE_PORT = 7457;
export declare const WS_SUBPROTOCOL = "ultimate-ai-connector-acp.v1";
export interface BridgeOptions {
    /** Web origins allowed to connect, e.g. ['https://app.example.com']. Required. */
    allowOrigins: string[];
    /** Agents the page may start. */
    agents: BridgeAgent[];
    /** Default 7457; 0 picks a free port. */
    port?: number;
    /** Fixed pairing code (default: a new random one per run). */
    pairingCode?: string;
    /**
     * Folder the agents work in. Default: a new empty temporary folder per connection, deleted
     * afterwards, so a web page can never point an agent at your files.
     */
    workspace?: string;
    /**
     * Let the page pass MCP servers to the agent. Off by default: a stdio MCP server is a command
     * the agent would run on this computer.
     */
    allowMcpServers?: boolean;
    /** Largest ACP message accepted from the page (bytes). Default 32 MB (images, audio). */
    maxMessageBytes?: number;
    /**
     * How often (ms) to ping each page. A page that has not answered the previous ping is dropped and its
     * agent stopped, so a laptop that slept or changed networks does not leave agents running. Default 15000; 0 turns it off.
     */
    heartbeatMs?: number;
    log?: (message: string) => void;
}
export interface RunningBridge {
    port: number;
    /** ws://127.0.0.1:<port> */
    url: string;
    pairingCode: string;
    /** Number of agent processes running now. */
    activeAgents(): number;
    close(): Promise<void>;
}
/** Start the bridge on 127.0.0.1. It forwards ACP messages between web pages and local agents. */
export declare function startBridge(options: BridgeOptions): Promise<RunningBridge>;
/**
 * Keep agents inside the bridge's workspace: whatever folder or MCP servers the page asks for,
 * sessions run in `workspace`, and MCP servers are dropped unless allowed. Returns how many MCP
 * servers were removed.
 */
export declare function enforceSandbox(message: any, workspace: string, allowMcpServers: boolean): number;
