/**
 * npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin https://app.example.com
 * (or npx @ultimate-ai-connector/bridge, the npm release)
 *
 * Lets that web app use an AI agent installed on this computer (OpenCode, Claude Code, Codex,
 * Gemini CLI, Copilot CLI, Pi, or ultimate-ai-connector) over the Agent Client Protocol.
 */
import { spawn } from 'child_process';
import { BRIDGE_COMMAND } from '@ultimate-ai-connector/core';
import { accountAgent, discoverAgents } from './agents.js';
import { DEFAULT_BRIDGE_PORT, startBridge } from './server.js';
import { normaliseOrigin } from './security.js';

export interface BridgeCliOptions {
    allowOrigins: string[];
    port: number;
    agents?: string[];
    workspace?: string;
    allowMcpServers: boolean;
    pairingCode?: string;
}

const HELP = `Usage: ${BRIDGE_COMMAND} --allow-origin <https://your-app> [options]
       ${BRIDGE_COMMAND} login chatgpt     Sign in with your ChatGPT plan on this computer
       ${BRIDGE_COMMAND} logout chatgpt    Sign out

Lets a web app you trust use an AI agent installed on this computer.

Options:
  --allow-origin <origin>   Web app allowed to connect (repeat for more). Required.
  --port <n>                Port on 127.0.0.1 (default ${DEFAULT_BRIDGE_PORT}).
  --agents a,b              Offer only these agents (default: every one found).
  --workspace <dir>         Folder agents may work in (default: a new empty temporary folder per connection).
  --allow-mcp-servers       Let the page give agents MCP servers (they can run commands; off by default).
  --pairing-code <code>     Use this pairing code instead of a random one.
  --help                    Show this help.

Agents found automatically: OpenCode, Claude Code, Codex, Gemini CLI, Copilot CLI, Pi (when installed),
on-device models (with @ultimate-ai-connector/node), "byok" (set ULTIMATE_AI_CONNECTOR_BYOK_MODEL plus ANTHROPIC_API_KEY or
OPENAI_API_KEY / OPENAI_BASE_URL), and any listed in ~/.config/ultimate-ai-connector/agents.json.`;

export function parseBridgeCli(argv: string[]): BridgeCliOptions | 'help' {
    const options: BridgeCliOptions = { allowOrigins: [], port: DEFAULT_BRIDGE_PORT, allowMcpServers: false };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const value = () => {
            const next = argv[++i];
            if (!next || next.startsWith('--')) throw new Error(`${arg} needs a value`);
            return next;
        };
        switch (arg) {
            case '--help':
            case '-h':
                return 'help';
            case '--allow-origin':
                options.allowOrigins.push(normaliseOrigin(value()));
                break;
            case '--port': {
                const port = Number(value());
                if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be 0-65535');
                options.port = port;
                break;
            }
            case '--agents':
                options.agents = value().split(',').map(s => s.trim()).filter(Boolean);
                break;
            case '--workspace':
                options.workspace = value();
                break;
            case '--allow-mcp-servers':
                options.allowMcpServers = true;
                break;
            case '--pairing-code':
                options.pairingCode = value();
                break;
            default:
                throw new Error(`Unknown option ${arg}. Run with --help.`);
        }
    }
    if (options.allowOrigins.length === 0) throw new Error('Pass --allow-origin <https://your-app>: the web app that may use your agents.');
    return options;
}

/**
 * `login <provider>` / `logout <provider>`: sign in or out of an account that runs on this computer
 * (ChatGPT), in the terminal. Web pages can also ask for the sign-in through the bridge.
 */
export async function runAccountCommand(action: 'login' | 'logout', provider: string | undefined, run: (command: string, args: string[]) => Promise<number> = runInherited): Promise<number> {
    if (!provider) throw new Error(`Usage: ${BRIDGE_COMMAND} ${action} chatgpt`);
    const agent = accountAgent(provider);
    if (!agent) throw new Error(`"${provider}" is not an account that signs in on this computer, or @ultimate-ai-connector/node is not installed next to the bridge.`);
    return run(agent.command, [...agent.args, `--${action}`]);
}

/** Run a command with this terminal attached; resolves with its exit code. */
export function runInherited(command: string, args: string[]): Promise<number> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { stdio: 'inherit' });
        child.once('error', reject);
        child.once('exit', code => resolve(code ?? 1));
    });
}

export async function runBridgeCli(argv: string[] = process.argv.slice(2), print: (line: string) => void = line => console.log(line)): Promise<() => Promise<void>> {
    if (argv[0] === 'login' || argv[0] === 'logout') {
        const code = await runAccountCommand(argv[0], argv[1]);
        if (code !== 0) process.exitCode = code;
        return async () => undefined;
    }
    const parsed = parseBridgeCli(argv);
    if (parsed === 'help') {
        print(HELP);
        return async () => undefined;
    }
    const agents = await discoverAgents({ only: parsed.agents });
    if (agents.length === 0) {
        print('No ACP agents found. Install one (for example: npm install -g opencode-ai), or install @ultimate-ai-connector/node for the on-device agent.');
    }
    const bridge = await startBridge({
        allowOrigins: parsed.allowOrigins,
        agents,
        port: parsed.port,
        workspace: parsed.workspace,
        allowMcpServers: parsed.allowMcpServers,
        pairingCode: parsed.pairingCode,
        log: message => print(`· ${message}`),
    });
    print(`ultimate-ai-connector bridge on ${bridge.url} for ${parsed.allowOrigins.join(', ')}`);
    print(`Agents: ${agents.map(a => `${a.displayName} (${a.name})`).join(', ') || 'none'}`);
    print(`Pairing code: ${bridge.pairingCode}`);
    print(`Or open: ${parsed.allowOrigins[0]}/#ultimate-ai-connector-pair=${bridge.pairingCode}`);
    print(parsed.workspace ? `Agents work in ${parsed.workspace}` : 'Agents work in a new empty folder per connection (use --workspace to choose one).');
    print('Your browser may ask to allow this site to reach apps on your device: allow it. Press Ctrl+C to stop.');
    return () => bridge.close();
}
