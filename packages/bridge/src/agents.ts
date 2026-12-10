import { readFile } from 'fs/promises';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
import { AgentDetectionHost, findInstalledAgents, KNOWN_ACCOUNTS } from '@ultimate-ai-connector/core';

/** An agent the bridge can start, as shown to the web page (never the command line). */
export interface BridgeAgent {
    name: string;
    displayName: string;
    command: string;
    args: string[];
}

/** The page-facing view of an agent. */
export function publicAgent(agent: BridgeAgent) {
    return { name: agent.name, displayName: agent.displayName };
}

/** `ultimate-ai-connector-acp` from @ultimate-ai-connector/node, when it is installed next to the bridge. */
export function connectorAgents(env: Record<string, string | undefined> = process.env, resolve: (id: string) => string = createRequire(import.meta.url).resolve): BridgeAgent[] {
    let bin: string;
    try {
        // The package's main entry is dist/index.js; the agent command sits next to it.
        bin = path.join(path.dirname(resolve('@ultimate-ai-connector/node')), 'bin', 'ultimate-ai-connector-acp.js');
    } catch {
        return [];
    }
    const agents: BridgeAgent[] = [{ name: 'on-device', displayName: 'On-device models (this computer)', command: process.execPath, args: [bin] }];
    // Accounts that sign in only on this computer (ChatGPT): the page asks the agent to sign in
    // (ACP authenticate); the tokens stay in this computer's config folder.
    for (const provider of KNOWN_ACCOUNTS.filter(p => p.runsIn === 'local')) {
        agents.push({ name: provider.name, displayName: `Your ${provider.displayName} plan (sign in on this computer)`, command: process.execPath, args: [bin, '--account', provider.name] });
    }
    // Your API key, used from this computer: the key stays in your environment, never in the web page.
    const model = env.ULTIMATE_AI_CONNECTOR_BYOK_MODEL;
    if (model && env.ANTHROPIC_API_KEY) {
        agents.push({ name: 'byok', displayName: `Your Anthropic key (${model})`, command: process.execPath, args: [bin, '--byok', 'anthropic', '--model', model] });
    } else if (model && (env.OPENAI_API_KEY || env.OPENAI_BASE_URL)) {
        const provider = env.OPENAI_BASE_URL ? 'openai-compatible' : 'openai';
        const baseUrl = env.OPENAI_BASE_URL ? ['--base-url', env.OPENAI_BASE_URL] : [];
        agents.push({ name: 'byok', displayName: `Your ${env.OPENAI_BASE_URL ? 'OpenAI-compatible' : 'OpenAI'} key (${model})`, command: process.execPath, args: [bin, '--byok', provider, '--model', model, ...baseUrl] });
    }
    return agents;
}

/** Agents the user listed in ~/.config/ultimate-ai-connector/agents.json: [{ name, displayName?, command, args? }]. */
export async function configuredAgents(file = path.join(os.homedir(), '.config', 'ultimate-ai-connector', 'agents.json')): Promise<BridgeAgent[]> {
    let raw: string;
    try {
        raw = await readFile(file, 'utf8');
    } catch {
        return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error(`${file} must be a JSON array of { name, command, args }`);
    return parsed.map((entry, i) => {
        if (!entry || typeof entry.name !== 'string' || typeof entry.command !== 'string') throw new Error(`${file}[${i}] needs "name" and "command"`);
        return { name: entry.name, displayName: entry.displayName ?? entry.name, command: entry.command, args: Array.isArray(entry.args) ? entry.args.map(String) : [] };
    });
}

export interface DiscoverOptions {
    /** Only these agents (names). */
    only?: string[];
    host?: AgentDetectionHost;
    configFile?: string;
    env?: Record<string, string | undefined>;
    extra?: BridgeAgent[];
}

/** Every agent the bridge can offer: installed known agents, UltimateAIConnector, and configured ones. */
export async function discoverAgents(options: DiscoverOptions = {}): Promise<BridgeAgent[]> {
    const found = new Map<string, BridgeAgent>();
    for (const agent of await findInstalledAgents(options.host)) found.set(agent.name, agent);
    for (const agent of connectorAgents(options.env)) found.set(agent.name, agent);
    for (const agent of await configuredAgents(options.configFile)) found.set(agent.name, agent);
    for (const agent of options.extra ?? []) found.set(agent.name, agent);
    const all = [...found.values()];
    return options.only ? all.filter(agent => options.only!.includes(agent.name)) : all;
}

/** The `ultimate-ai-connector-acp` launch for an account, for `bridge login` / `bridge logout`. */
export function accountAgent(provider: string, env: Record<string, string | undefined> = process.env, resolve?: (id: string) => string): BridgeAgent | undefined {
    return connectorAgents(env, resolve).find(agent => agent.name === provider);
}
