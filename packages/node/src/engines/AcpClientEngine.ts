import { spawn } from 'child_process';
import { mkdtemp } from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable, Writable } from 'stream';
import {
    AcpEngine,
    AcpTransport,
    AgentConfig,
    AgentDetectionHost,
    AgentLaunch,
    getKnownAgent,
    KNOWN_AGENTS,
    loadAcpSdk,
    resolveKnownAgent,
} from '@ultimate-ai-connector/core';

/** The `ultimate-ai-connector-acp` command of this package, run with the current Node binary. */
export function connectorAgentLaunch(args: string[] = []): AgentLaunch {
    const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'ultimate-ai-connector-acp.js');
    return { command: process.execPath, args: [bin, ...args] };
}

/**
 * How to start the agent: an explicit command, ultimate-ai-connector itself ('on-device' or 'byok'), or a known
 * agent found on this machine. Throws with install help when it is missing.
 */
export async function resolveAgentLaunch(agent: AgentConfig, host?: AgentDetectionHost): Promise<AgentLaunch> {
    if (agent.command) return { command: agent.command, args: agent.args ?? [] };
    if (!agent.name) throw new Error('agent needs a `name` (e.g. "opencode") or a `command`');
    if (agent.name === 'on-device') return connectorAgentLaunch(agent.args ?? []);
    if (agent.name === 'byok') return connectorAgentLaunch(['--byok', ...(agent.args ?? [])]);
    const known = getKnownAgent(agent.name);
    if (!known) {
        throw new Error(`Unknown agent "${agent.name}". Known: ${KNOWN_AGENTS.map(a => a.name).join(', ')}, on-device, byok; or pass { command, args } for any ACP agent.`);
    }
    const found = await resolveKnownAgent(known, host);
    if (!found) throw new Error(`${known.displayName} is not installed on this computer. To use it: ${known.install}.`);
    return { command: found.command, args: [...found.args, ...(agent.args ?? [])] };
}

/** Start an ACP agent as a subprocess and talk to it over stdio (newline-delimited JSON-RPC). */
export async function spawnAgent(agent: AgentConfig, host?: AgentDetectionHost): Promise<AcpTransport & { pid?: number }> {
    const launch = await resolveAgentLaunch(agent, host);
    const acp = await loadAcpSdk();
    const child = spawn(launch.command, launch.args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, ...agent.env },
        shell: process.platform === 'win32',
    });
    let stderr = '';
    child.stderr!.on('data', chunk => {
        stderr = (stderr + chunk.toString()).slice(-4000);
    });
    await new Promise<void>((resolve, reject) => {
        child.once('spawn', () => resolve());
        child.once('error', error => reject(new Error(`Could not start ${launch.command}: ${error.message}`)));
    });
    const exited = new Promise<number | null>(resolve => child.once('exit', code => resolve(code)));
    // An agent that dies at start (bad login, wrong flag) should say why, not leave a hanging request.
    exited.then(code => {
        if (code && stderr.trim()) process.emitWarning(`ACP agent ${launch.command} exited with code ${code}: ${stderr.trim().split('\n').slice(-3).join(' | ')}`);
    });
    const stream = acp.ndJsonStream(
        Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>,
        Readable.toWeb(child.stdout!) as unknown as ReadableStream<Uint8Array>,
    );
    return {
        stream,
        pid: child.pid,
        async diagnostics() {
            // The stream can fail a moment before the process reports its exit and last stderr lines.
            await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 500))]);
            const tail = stderr.trim().split('\n').slice(-3).join(' | ');
            const status = child.exitCode !== null ? `exited with code ${child.exitCode}` : child.signalCode ? `stopped by ${child.signalCode}` : '';
            return [status, tail].filter(Boolean).join(': ') || undefined;
        },
        async close() {
            child.stdin?.end();
            if (child.exitCode === null) child.kill('SIGTERM');
            const timer = setTimeout(() => child.exitCode === null && child.kill('SIGKILL'), 2000);
            await exited;
            clearTimeout(timer);
        },
    };
}

/** A fresh folder per session, so an agent cannot touch the app's files unless you pass `agent.cwd`. */
async function temporaryWorkspace(): Promise<string> {
    return mkdtemp(path.join(os.tmpdir(), 'ultimate-ai-connector-agent-'));
}

/** forceEngine 'acp' in Node: any ACP agent started as a subprocess. */
export class AcpClientEngine extends AcpEngine {
    constructor(host?: AgentDetectionHost) {
        super(agent => spawnAgent(agent, host), temporaryWorkspace);
    }
}
