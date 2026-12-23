/**
 * Known ACP agents and how to start them. Prefer a binary the user already installed; otherwise use
 * the official adapter, pinned to a reviewed version, but only when the agent's own CLI is installed
 * (that is where the user's login lives). Detection runs only in Node (the bridge or a Node app).
 */
export const KNOWN_AGENTS = [
    {
        name: 'opencode',
        displayName: 'OpenCode',
        install: 'npm install -g opencode-ai (then run `opencode auth login`)',
        homepage: 'https://opencode.ai',
        candidates: [{ command: 'opencode', args: ['acp'] }],
    },
    {
        name: 'claude',
        displayName: 'Claude Code',
        install: 'install Claude Code and sign in (`claude`), or npm install -g @agentclientprotocol/claude-agent-acp',
        homepage: 'https://github.com/agentclientprotocol/claude-agent-acp',
        candidates: [
            { command: 'claude-agent-acp', args: [] },
            { command: 'npx', args: ['-y', '@agentclientprotocol/claude-agent-acp@0.107.0'], requires: 'claude' },
        ],
    },
    {
        name: 'codex',
        displayName: 'Codex',
        install: 'npm install -g @openai/codex (then `codex login`), or npm install -g @agentclientprotocol/codex-acp',
        homepage: 'https://github.com/agentclientprotocol/codex-acp',
        candidates: [
            { command: 'codex-acp', args: [] },
            { command: 'npx', args: ['-y', '@agentclientprotocol/codex-acp@2.6.0'], requires: 'codex' },
        ],
    },
    {
        name: 'gemini',
        displayName: 'Gemini CLI',
        install: 'npm install -g @google/gemini-cli (then run `gemini` once to sign in)',
        homepage: 'https://geminicli.com/docs/cli/acp-mode/',
        candidates: [
            { command: 'gemini', args: ['--acp'], helpIncludes: '--acp' },
            { command: 'gemini', args: ['--experimental-acp'] },
        ],
    },
    {
        name: 'copilot',
        displayName: 'GitHub Copilot CLI',
        install: 'npm install -g @github/copilot (then `copilot` to sign in)',
        homepage: 'https://github.com/github/copilot-cli',
        candidates: [{ command: 'copilot', args: ['--acp'] }],
    },
    {
        name: 'pi',
        displayName: 'Pi',
        install: 'install the pi coding agent, then npm install -g pi-acp',
        homepage: 'https://github.com/svkozak/pi-acp',
        candidates: [
            { command: 'pi-acp', args: [] },
            { command: 'npx', args: ['-y', 'pi-acp@0.0.34'], requires: 'pi' },
        ],
    },
];
export function getKnownAgent(name) {
    return KNOWN_AGENTS.find(agent => agent.name === name.toLowerCase());
}
/** How to start a known agent on this machine, or undefined when it is not installed. */
export async function resolveKnownAgent(agent, host) {
    const h = host ?? await nodeDetectionHost();
    for (const candidate of agent.candidates) {
        if (!await h.which(candidate.requires ?? candidate.command))
            continue;
        if (candidate.requires && !await h.which(candidate.command))
            continue;
        if (candidate.helpIncludes && !(await h.help(candidate.command)).includes(candidate.helpIncludes))
            continue;
        return { name: agent.name, displayName: agent.displayName, command: candidate.command, args: [...candidate.args] };
    }
    return undefined;
}
/** Every known agent installed on this machine. */
export async function findInstalledAgents(host) {
    const h = host ?? await nodeDetectionHost();
    const found = await Promise.all(KNOWN_AGENTS.map(agent => resolveKnownAgent(agent, h)));
    return found.filter((agent) => Boolean(agent));
}
/** The default host: PATH lookup and `--help` via Node built-ins (imported only when used). */
export async function nodeDetectionHost(env = globalThis.process?.env ?? {}) {
    const fsName = 'node:fs/promises';
    const pathName = 'node:path';
    const cpName = 'node:child_process';
    const fs = await import(/* @vite-ignore */ fsName);
    const path = await import(/* @vite-ignore */ pathName);
    const cp = await import(/* @vite-ignore */ cpName);
    const windows = globalThis.process?.platform === 'win32';
    const extensions = windows ? (env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];
    return {
        async which(command) {
            if (command.includes('/') || command.includes('\\')) {
                return fs.access(command).then(() => command, () => undefined);
            }
            for (const dir of (env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
                for (const ext of extensions) {
                    const candidate = path.join(dir, command + ext);
                    try {
                        await fs.access(candidate, 1 /* X_OK */);
                        return candidate;
                    }
                    catch {
                        // keep looking
                    }
                }
            }
            return undefined;
        },
        help(command) {
            return new Promise(resolve => {
                cp.execFile(command, ['--help'], { timeout: 5000, env: env, shell: windows }, (_error, stdout, stderr) => resolve(`${stdout ?? ''}${stderr ?? ''}`));
            });
        },
    };
}
//# sourceMappingURL=registry.js.map