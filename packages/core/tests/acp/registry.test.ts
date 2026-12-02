import { mkdtempSync, writeFileSync, chmodSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { findInstalledAgents, getKnownAgent, KNOWN_AGENTS, nodeDetectionHost, resolveKnownAgent } from '../../src/index.js';

const host = (installed: string[], help: Record<string, string> = {}) => ({
    which: async (command: string) => (installed.includes(command) ? `/usr/bin/${command}` : undefined),
    help: async (command: string) => help[command] ?? '',
});

describe('known ACP agents', () => {
    it('covers the agents users ask for, each with install help', () => {
        expect(KNOWN_AGENTS.map(a => a.name)).toEqual(['opencode', 'claude', 'codex', 'gemini', 'copilot', 'pi']);
        for (const agent of KNOWN_AGENTS) expect(agent.install.length).toBeGreaterThan(10);
        expect(getKnownAgent('OpenCode')!.displayName).toBe('OpenCode');
        expect(getKnownAgent('nope')).toBeUndefined();
    });

    it('prefers an installed adapter, else the pinned official adapter when the agent CLI is installed', async () => {
        expect(await resolveKnownAgent(getKnownAgent('claude')!, host(['claude-agent-acp', 'claude', 'npx']))).toMatchObject({ command: 'claude-agent-acp', args: [] });
        expect(await resolveKnownAgent(getKnownAgent('claude')!, host(['claude', 'npx']))).toMatchObject({ command: 'npx', args: ['-y', '@agentclientprotocol/claude-agent-acp@0.107.0'] });
        expect(await resolveKnownAgent(getKnownAgent('claude')!, host(['npx']))).toBeUndefined(); // no Claude Code login on this machine
        expect(await resolveKnownAgent(getKnownAgent('codex')!, host(['codex']))).toBeUndefined(); // needs npx too
    });

    it('picks the Gemini CLI flag its version supports', async () => {
        expect((await resolveKnownAgent(getKnownAgent('gemini')!, host(['gemini'], { gemini: '  --acp  Starts the agent in ACP mode' })))!.args).toEqual(['--acp']);
        expect((await resolveKnownAgent(getKnownAgent('gemini')!, host(['gemini'], { gemini: '--experimental-acp' })))!.args).toEqual(['--experimental-acp']);
    });

    it('lists what is installed', async () => {
        const found = await findInstalledAgents(host(['opencode', 'copilot']));
        expect(found).toEqual([
            { name: 'opencode', displayName: 'OpenCode', command: 'opencode', args: ['acp'] },
            { name: 'copilot', displayName: 'GitHub Copilot CLI', command: 'copilot', args: ['--acp'] },
        ]);
    });

    it('finds real executables on PATH and reads --help', async () => {
        const dir = mkdtempSync(path.join(os.tmpdir(), 'acp-path-'));
        const bin = path.join(dir, 'opencode');
        writeFileSync(bin, '#!/bin/sh\necho "usage: opencode acp"\n');
        chmodSync(bin, 0o755);
        const real = await nodeDetectionHost({ PATH: dir });
        expect(await real.which('opencode')).toBe(bin);
        expect(await real.which('missing-agent')).toBeUndefined();
        expect(await real.which(bin)).toBe(bin);
        expect(await real.which('/nope/agent')).toBeUndefined();
        expect(await real.help(bin)).toContain('usage: opencode acp');
        expect(await findInstalledAgents(real)).toEqual([{ name: 'opencode', displayName: 'OpenCode', command: 'opencode', args: ['acp'] }]);
    });
});
