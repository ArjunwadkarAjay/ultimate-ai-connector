/** A bidirectional ACP message stream (the SDK's `Stream`), plus how to close the transport under it. */
export interface AcpTransport {
    stream: { writable: WritableStream<any>; readable: ReadableStream<any> };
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
export const BRIDGE_COMMAND = 'npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge';

/** Where the bridge (`BRIDGE_COMMAND`) listens by default. */
export const DEFAULT_BRIDGE_URL = 'ws://127.0.0.1:7457';
/** WebSocket subprotocol the bridge speaks; the pairing code rides along as `pair.<code>`. */
export const BRIDGE_SUBPROTOCOL = 'ultimate-ai-connector-acp.v1';

const START_HINT = `Start it on this computer with: ${BRIDGE_COMMAND} --allow-origin <this site>`;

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
export function pairingCodeFromLocation(location: { hash?: string } | undefined = (globalThis as any).location): string | undefined {
    const match = /(?:^#|&)ultimate-ai-connector-pair=([A-Za-z0-9-]+)/.exec(location?.hash ?? '');
    return match?.[1];
}

function httpBase(bridgeUrl: string): string {
    return bridgeUrl.replace(/^ws(s?):/i, 'http$1:').replace(/\/+$/, '');
}

/**
 * Open an ACP connection to an agent through the local bridge. The bridge starts the agent and
 * forwards each ACP message as one WebSocket text frame.
 */
export function bridgeTransport(agent: BridgeAgent, options: BridgeConnectOptions = {}): Promise<AcpTransport> {
    const WebSocketImpl = options.WebSocket ?? (globalThis as any).WebSocket as WebSocketLikeConstructor | undefined;
    if (!WebSocketImpl) return Promise.reject(new Error('WebSocket is not available here'));
    if (!agent.name) return Promise.reject(new Error('Through the bridge, choose an agent by name, e.g. { name: "opencode" }'));
    const pairing = agent.pairingCode ?? pairingCodeFromLocation();
    if (!pairing) return Promise.reject(new Error('Enter the pairing code shown by the ultimate-ai-connector bridge (agent.pairingCode)'));
    const base = (agent.bridgeUrl ?? DEFAULT_BRIDGE_URL).replace(/\/+$/, '');
    const url = `${base}/acp?agent=${encodeURIComponent(agent.name)}`;

    return new Promise((resolve, reject) => {
        const socket = new WebSocketImpl(url, [BRIDGE_SUBPROTOCOL, `pair.${pairing.trim().toUpperCase()}`], options.socketOptions);
        let opened = false;
        let controller!: ReadableStreamDefaultController<any>;
        const readable = new ReadableStream<any>({ start: c => { controller = c; } });
        const writable = new WritableStream<any>({
            write(message) {
                if (socket.readyState !== 1) throw new Error('The bridge connection is closed');
                socket.send(JSON.stringify(message));
            },
            close() {
                socket.close(1000);
            },
        });
        socket.addEventListener('open', () => {
            opened = true;
            resolve({ stream: { readable, writable }, close: () => socket.close(1000) });
        });
        socket.addEventListener('message', event => {
            try {
                controller.enqueue(JSON.parse(typeof event.data === 'string' ? event.data : String(event.data)));
            } catch {
                // ignore non-JSON frames
            }
        });
        socket.addEventListener('error', () => {
            if (!opened) reject(new Error(`Could not connect to the ultimate-ai-connector bridge at ${base} (not running, wrong pairing code, this site not allowed, or the browser blocked local access). ${START_HINT}`));
        });
        socket.addEventListener('close', event => {
            if (!opened) reject(new Error(`The ultimate-ai-connector bridge refused the connection${event?.reason ? `: ${event.reason}` : ''}. ${START_HINT}`));
            try {
                controller.close();
            } catch {
                // already closed
            }
        });
    });
}

export interface LocalBridgeStatus {
    available: boolean;
    /** Agents the user can pick (only when the pairing code was accepted). */
    agents: Array<{ name: string; displayName: string }>;
    paired: boolean;
    /** Why it is not usable, in words for the user. */
    reason?: string;
}

/**
 * Is the bridge running on this computer, and which agents does it offer? Never throws, so apps
 * can call it on load to decide whether to show "use your local agent".
 */
export async function findLocalBridge(options: { bridgeUrl?: string; pairingCode?: string; fetcher?: typeof fetch; timeoutMs?: number } = {}): Promise<LocalBridgeStatus> {
    const base = httpBase(options.bridgeUrl ?? DEFAULT_BRIDGE_URL);
    const fetcher = options.fetcher ?? globalThis.fetch;
    const pairing = options.pairingCode ?? pairingCodeFromLocation();
    const timeout = <T>(work: Promise<T>) => Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), options.timeoutMs ?? 2000))]);
    try {
        const health = await timeout(fetcher(`${base}/health`));
        if (!health.ok) return { available: false, paired: false, agents: [], reason: health.status === 403 ? 'The bridge is running but does not allow this site. Restart it with --allow-origin for this site.' : `The bridge answered ${health.status}.` };
    } catch {
        // A bridge started for other sites answers without CORS headers (so other sites cannot even
        // tell it is running), which the browser reports exactly like a bridge that is not running.
        return { available: false, paired: false, agents: [], reason: `Cannot reach the ultimate-ai-connector bridge: it is not running, it was started for a different site, or the browser blocked access to this computer. ${START_HINT}` };
    }
    if (!pairing) return { available: true, paired: false, agents: [], reason: 'Enter the pairing code shown by the bridge.' };
    try {
        const response = await timeout(fetcher(`${base}/agents`, { headers: { 'X-Ultimate-AI-Connector-Pairing': pairing } }));
        if (!response.ok) return { available: true, paired: false, agents: [], reason: response.status === 429 ? 'Too many wrong codes; wait a minute.' : 'The pairing code was not accepted.' };
        const body = await response.json();
        return { available: true, paired: true, agents: body.agents ?? [] };
    } catch (error) {
        return { available: true, paired: false, agents: [], reason: `Could not list agents: ${(error as Error)?.message ?? error}` };
    }
}
