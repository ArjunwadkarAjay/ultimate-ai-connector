import { spawn } from 'child_process';
import { mkdtemp, rm } from 'fs/promises';
import { createServer, IncomingMessage, ServerResponse } from 'http';
import os from 'os';
import path from 'path';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { BridgeAgent, publicAgent } from './agents.js';
import { FailureLimiter, hostAllowed, newPairingCode, normaliseOrigin, originAllowed, samePairingCode } from './security.js';

export const BRIDGE_VERSION = '0.1.0';
export const DEFAULT_BRIDGE_PORT = 7457;
export const WS_SUBPROTOCOL = 'ultimate-ai-connector-acp.v1';
const PAIRING_HEADER = 'x-ultimate-ai-connector-pairing';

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
export async function startBridge(options: BridgeOptions): Promise<RunningBridge> {
    if (!options.allowOrigins?.length) throw new Error('Pass at least one --allow-origin (the web app that may use your agents)');
    const allowOrigins = options.allowOrigins.map(normaliseOrigin);
    const pairingCode = options.pairingCode ?? newPairingCode();
    const log = options.log ?? (() => undefined);
    const limiter = new FailureLimiter();
    const agents = new Map(options.agents.map(agent => [agent.name, agent]));
    const running = new Set<() => Promise<void>>();
    let port = options.port ?? DEFAULT_BRIDGE_PORT;

    const cors = (req: IncomingMessage, res: ServerResponse) => {
        const origin = req.headers.origin;
        if (origin && originAllowed(origin, allowOrigins)) {
            res.setHeader('Access-Control-Allow-Origin', normaliseOrigin(origin));
            res.setHeader('Access-Control-Allow-Headers', 'X-Ultimate-AI-Connector-Pairing');
            res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
            res.setHeader('Access-Control-Max-Age', '600');
            // Older Chrome Private Network Access preflights (Local Network Access uses a permission prompt instead).
            if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
        }
        res.setHeader('Vary', 'Origin');
    };
    const send = (res: ServerResponse, status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(body));
    };

    const server = createServer((req, res) => {
        if (!hostAllowed(req.headers.host, port)) return send(res, 403, { error: 'Host not allowed' });
        const origin = req.headers.origin;
        // Requests without Origin come from local tools (curl), not web pages; pages always send one here.
        if (origin && !originAllowed(origin, allowOrigins)) return send(res, 403, { error: `Origin ${origin} is not allowed. Start the bridge with --allow-origin ${origin}` });
        cors(req, res);
        if (req.method === 'OPTIONS') {
            res.writeHead(204);
            return res.end();
        }
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (req.method === 'GET' && url.pathname === '/health') {
            return send(res, 200, { name: 'ultimate-ai-connector-bridge', version: BRIDGE_VERSION, acpProtocolVersion: 1, pairing: 'required' });
        }
        if (req.method === 'GET' && url.pathname === '/agents') {
            if (limiter.locked()) return send(res, 429, { error: 'Too many wrong pairing codes; wait a minute' });
            if (!samePairingCode(req.headers[PAIRING_HEADER] as string | undefined, pairingCode)) {
                limiter.fail();
                return send(res, 401, { error: 'Wrong or missing pairing code (shown in the terminal running the bridge)' });
            }
            limiter.succeed();
            return send(res, 200, { agents: [...agents.values()].map(publicAgent) });
        }
        send(res, 404, { error: 'Not found' });
    });

    const wss = new WebSocketServer({
        noServer: true,
        maxPayload: options.maxMessageBytes ?? 32 * 1024 * 1024,
        handleProtocols: protocols => (protocols.has(WS_SUBPROTOCOL) ? WS_SUBPROTOCOL : false),
    });

    // Drop half-open sockets (sleep, network change): closing the socket stops its agent.
    const alive = new WeakMap<WebSocket, boolean>();
    const heartbeatMs = options.heartbeatMs ?? 15_000;
    const heartbeat = heartbeatMs > 0 ? setInterval(() => {
        for (const client of wss.clients) {
            if (alive.get(client) === false) {
                log('dropped a page that stopped answering pings');
                client.terminate();
                continue;
            }
            alive.set(client, false);
            try {
                client.ping();
            } catch {
                // already closing
            }
        }
    }, heartbeatMs) : undefined;
    heartbeat?.unref?.();

    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        const reject = (status: number, message: string) => {
            socket.end(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`);
            log(`refused a connection: ${message}`);
        };
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (url.pathname !== '/acp') return reject(404, 'Not found');
        if (!hostAllowed(req.headers.host, port)) return reject(403, 'Host not allowed');
        // WebSockets are not covered by CORS, so the Origin check here is what keeps other sites out.
        if (!originAllowed(req.headers.origin, allowOrigins)) return reject(403, `Origin ${req.headers.origin ?? '(none)'} is not allowed`);
        if (limiter.locked()) return reject(429, 'Too many wrong pairing codes; wait a minute');
        const offered = String(req.headers['sec-websocket-protocol'] ?? '').split(',').map(s => s.trim());
        const code = offered.find(p => p.startsWith('pair.'))?.slice(5) ?? url.searchParams.get('pairing');
        if (!samePairingCode(code, pairingCode)) {
            limiter.fail();
            return reject(401, 'Wrong or missing pairing code');
        }
        limiter.succeed();
        const agent = agents.get(url.searchParams.get('agent') ?? '');
        if (!agent) return reject(404, `Unknown agent "${url.searchParams.get('agent') ?? ''}". Available: ${[...agents.keys()].join(', ') || 'none'}`);
        wss.handleUpgrade(req, socket, head, ws => void connectAgent(ws, agent, req.headers.origin!));
    });

    async function connectAgent(ws: WebSocket, agent: BridgeAgent, origin: string) {
        // Listen right away: the page sends `initialize` as soon as the socket opens, possibly before
        // the agent has started. Messages wait in `queue` until the agent's stdin is ready.
        const queue: string[] = [];
        alive.set(ws, true);
        ws.on('pong', () => alive.set(ws, true));
        let deliver: ((line: string) => void) | null = null;
        let stop: () => Promise<void> = async () => undefined;
        ws.on('message', (data, isBinary) => {
            if (isBinary) return ws.close(1003, 'text frames only');
            let message: any;
            try {
                message = JSON.parse(data.toString());
            } catch {
                return ws.close(1007, 'not JSON');
            }
            if (!message || typeof message !== 'object' || Array.isArray(message)) return ws.close(1007, 'one JSON-RPC message per frame');
            const stripped = enforceSandbox(message, workspace, options.allowMcpServers ?? false);
            if (stripped) log(`removed ${stripped} MCP server(s) sent by ${origin} (start with --allow-mcp-servers to allow)`);
            const line = `${JSON.stringify(message)}\n`;
            if (deliver) deliver(line);
            else queue.push(line);
        });
        ws.on('close', () => void stop());

        const temporary = !options.workspace;
        // Decide the folder synchronously-visible to the handler above (session/new is rewritten to it).
        let workspace = options.workspace ?? '';
        if (temporary) workspace = await mkdtemp(path.join(os.tmpdir(), 'ultimate-ai-connector-bridge-'));
        if (ws.readyState !== WebSocket.OPEN) {
            if (temporary) await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
            return;
        }
        // Messages queued before the folder existed were rewritten with an empty folder: fix them now.
        for (let i = 0; i < queue.length; i++) {
            const message = JSON.parse(queue[i]);
            enforceSandbox(message, workspace, options.allowMcpServers ?? false);
            queue[i] = `${JSON.stringify(message)}\n`;
        }
        log(`${origin} started ${agent.displayName} in ${workspace}`);
        const child = spawn(agent.command, agent.args, { cwd: workspace, stdio: ['pipe', 'pipe', 'pipe'], env: process.env, shell: process.platform === 'win32' });
        let closed = false;
        stop = async () => {
            if (closed) return;
            closed = true;
            running.delete(stop);
            child.stdin?.end();
            if (child.exitCode === null && child.signalCode === null) {
                child.kill('SIGTERM');
                const timer = setTimeout(() => child.kill('SIGKILL'), 2000);
                await new Promise(resolve => child.once('exit', resolve));
                clearTimeout(timer);
            }
            if (ws.readyState === WebSocket.OPEN) ws.close(1000, 'agent stopped');
            if (temporary) await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
        };
        running.add(stop);

        child.on('error', error => {
            log(`${agent.name} could not start: ${error.message}`);
            if (ws.readyState === WebSocket.OPEN) ws.close(1011, `could not start ${agent.name}`);
            void stop();
        });
        child.on('exit', code => {
            if (!closed) log(`${agent.name} exited (${code})`);
            if (ws.readyState === WebSocket.OPEN) ws.close(code ? 1011 : 1000, `${agent.name} exited`);
            void stop();
        });
        child.stderr!.on('data', chunk => log(`${agent.name}: ${chunk.toString().trimEnd()}`));

        // Agent → page: one ACP message per line, sent as one text frame.
        let pending = '';
        child.stdout!.on('data', chunk => {
            pending += chunk.toString();
            let newline: number;
            while ((newline = pending.indexOf('\n')) >= 0) {
                const line = pending.slice(0, newline).trim();
                pending = pending.slice(newline + 1);
                if (line && ws.readyState === WebSocket.OPEN) ws.send(line);
            }
        });

        deliver = line => {
            if (child.stdin?.writable) child.stdin.write(line);
        };
        for (const line of queue.splice(0)) deliver(line);
    }

    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => resolve());
    });
    port = (server.address() as { port: number }).port;

    return {
        port,
        url: `ws://127.0.0.1:${port}`,
        pairingCode,
        activeAgents: () => running.size,
        async close() {
            if (heartbeat) clearInterval(heartbeat);
            await Promise.all([...running].map(stop => stop()));
            wss.close();
            await new Promise<void>(resolve => server.close(() => resolve()));
        },
    };
}

/**
 * Keep agents inside the bridge's workspace: whatever folder or MCP servers the page asks for,
 * sessions run in `workspace`, and MCP servers are dropped unless allowed. Returns how many MCP
 * servers were removed.
 */
export function enforceSandbox(message: any, workspace: string, allowMcpServers: boolean): number {
    const sessionMethods = ['session/new', 'session/load', 'session/resume'];
    if (!sessionMethods.includes(message.method) || !message.params || typeof message.params !== 'object') return 0;
    message.params.cwd = workspace;
    delete message.params.additionalDirectories;
    if (allowMcpServers) return 0;
    const removed = Array.isArray(message.params.mcpServers) ? message.params.mcpServers.length : 0;
    message.params.mcpServers = [];
    return removed;
}
