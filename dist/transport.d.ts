/** A bidirectional ACP message stream (the SDK's `Stream`), plus how to close the transport under it. */
export interface AcpTransport {
    stream: {
        writable: WritableStream<any>;
        readable: ReadableStream<any>;
    };
    close(): void | Promise<void>;
}
/** How to reach one agent through the bridge. */
export interface BridgeAgent {
    /** The agent's name as listed by the bridge, e.g. 'opencode'. */
    name?: string;
    /** The bridge address. Default ws://127.0.0.1:7457 */
    bridgeUrl?: string;
    /** The pairing code the bridge printed (or read from a #ultimate-ai-connector-pair= link). */
    pairingCode?: string;
}
/**
 * The command that starts the bridge on the user's computer, as shown in hints and UIs. It runs the
 * latest build from GitHub (the `pkg/bridge` branch, built from main), so a new bridge needs no npm
 * release. `npx @ultimate-ai-connector/bridge` runs the npm release instead.
 */
export declare const BRIDGE_COMMAND = "npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge";
/** Where the bridge (`BRIDGE_COMMAND`) listens by default. */
export declare const DEFAULT_BRIDGE_URL = "ws://127.0.0.1:7457";
/** WebSocket subprotocol the bridge speaks; the pairing code rides along as `pair.<code>`. */
export declare const BRIDGE_SUBPROTOCOL = "ultimate-ai-connector-acp.v1";
/** A WebSocket constructor (the browser's, or `ws` in Node with an Origin header). */
export interface WebSocketLikeConstructor {
    new (url: string, protocols?: string | string[], options?: unknown): {
        readyState: number;
        send(data: string): void;
        close(code?: number, reason?: string): void;
        addEventListener(type: string, listener: (event: any) => void, options?: unknown): void;
    };
}
export interface BridgeConnectOptions {
    WebSocket?: WebSocketLikeConstructor;
    /** Extra constructor options (Node `ws`: `{ headers: { Origin } }`). */
    socketOptions?: unknown;
}
/** The pairing code from a `#ultimate-ai-connector-pair=CODE` link, if the page was opened with one. */
export declare function pairingCodeFromLocation(location?: {
    hash?: string;
} | undefined): string | undefined;
/**
 * Open an ACP connection to an agent through the local bridge. The bridge starts the agent and
 * forwards each ACP message as one WebSocket text frame.
 */
export declare function bridgeTransport(agent: BridgeAgent, options?: BridgeConnectOptions): Promise<AcpTransport>;
export interface LocalBridgeStatus {
    available: boolean;
    /** Agents the user can pick (only when the pairing code was accepted). */
    agents: Array<{
        name: string;
        displayName: string;
    }>;
    paired: boolean;
    /** Why it is not usable, in words for the user. */
    reason?: string;
}
/**
 * Is the bridge running on this computer, and which agents does it offer? Never throws, so apps
 * can call it on load to decide whether to show "use your local agent".
 */
export declare function findLocalBridge(options?: {
    bridgeUrl?: string;
    pairingCode?: string;
    fetcher?: typeof fetch;
    timeoutMs?: number;
}): Promise<LocalBridgeStatus>;
