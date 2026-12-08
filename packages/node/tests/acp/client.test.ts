import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import { AcpClientEngine, connectorAgentLaunch, resolveAgentLaunch, spawnAgent } from '../../src/engines/AcpClientEngine.js';
import { createNodeEngine } from '../../src/NodeEngine.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const echoAgent = { command: process.execPath, args: [path.join(here, 'fixtures/echo-agent.mjs')] };
const host = (installed: string[]) => ({ which: async (c: string) => (installed.includes(c) ? `/bin/${c}` : undefined), help: async () => '' });

describe('AcpClientEngine (Node, agent as a subprocess)', () => {
    it('is the Node engine for forceEngine "acp"', () => {
        expect(createNodeEngine('acp')).toBeInstanceOf(AcpClientEngine);
    });

    it('starts an ACP agent over stdio, streams its reply, and stops it', async () => {
        const engine = new AcpClientEngine();
        await engine.initialize({ agent: { ...echoAgent, env: { ECHO_SUFFIX: 'env passed' } } });
        expect(engine.getAgentInfo()).toMatchObject({ name: 'echo-agent', version: '1.0.0' });
        const chunks: string[] = [];
        for await (const chunk of engine.generateStream('hello', { systemPrompt: 'Be brief.' })) chunks.push(chunk);
        expect(chunks.join('')).toBe('echo: Instructions:\nBe brief. | User: hello [env passed]');
        const response = await engine.generate('again');
        expect(response.content).toBe('echo: again [env passed]');
        await engine.dispose();
    });

    it('works in a fresh temporary folder unless the app gives one', async () => {
        const engine = new AcpClientEngine();
        await engine.initialize({ agent: echoAgent });
        const reply = (await engine.generate('where')).content;
        expect(reply).toMatch(/ultimate-ai-connector-agent-/);
        await engine.dispose();
        const chosen = new AcpClientEngine();
        await chosen.initialize({ agent: { ...echoAgent, cwd: '/srv/project', keepSession: true } });
        await chosen.dispose();
    });

    it('explains agents that are missing, unknown or crash', async () => {
        await expect(resolveAgentLaunch({ name: 'opencode' }, host([]))).rejects.toThrow('OpenCode is not installed on this computer. To use it: npm install -g opencode-ai');
        await expect(resolveAgentLaunch({ name: 'cursor' }, host([]))).rejects.toThrow('Unknown agent "cursor". Known: opencode, claude, codex, gemini, copilot, pi, on-device, byok');
        await expect(resolveAgentLaunch({}, host([]))).rejects.toThrow('agent needs a `name`');
        expect(await resolveAgentLaunch({ name: 'copilot', args: ['--model', 'x'] }, host(['copilot']))).toEqual({ command: 'copilot', args: ['--acp', '--model', 'x'] });
        expect(await resolveAgentLaunch({ name: 'on-device', args: ['--family', 'qwen'] })).toEqual(connectorAgentLaunch(['--family', 'qwen']));
        expect((await resolveAgentLaunch({ name: 'byok' })).args.slice(1)).toEqual(['--byok']);
        await expect(spawnAgent({ command: '/definitely/not/an-agent' })).rejects.toThrow(/Could not start \/definitely\/not\/an-agent/);
        const crashing = new AcpClientEngine();
        await expect(crashing.initialize({ agent: { ...echoAgent, args: [...echoAgent.args, 'crash'] } })).rejects.toThrow(/Could not start .*exited with code 3: agent: not logged in/);
    });

    it('talks to ultimate-ai-connector itself over ACP (agent ↔ agent)', async () => {
        const engine = new AcpClientEngine();
        await engine.initialize({ agent: { command: process.execPath, args: [path.join(here, 'fixtures/fake-ultimate-ai-connector-agent.mjs')], keepSession: true } });
        expect(engine.getAgentInfo()).toMatchObject({ name: 'ultimate-ai-connector', title: 'Fake agent' });
        expect((await engine.generate('one two')).content).toBe('history=0 ONE TWO ');
        expect((await engine.generate('three')).content).toBe('history=2 THREE ');
        await engine.dispose();
    });
});
