import { describe, expect, it, vi } from 'vitest';
import { AcpEngine, permissionOutcome, promptBlocks } from '../../src/index.js';
import { fakeAgent } from './fakeAgent.js';

describe('promptBlocks', () => {
    it('sends plain text as-is, and labels instructions and earlier turns', () => {
        expect(promptBlocks('Hi')).toEqual([{ type: 'text', text: 'Hi' }]);
        expect(promptBlocks('And now?', {
            systemPrompt: 'Be brief.',
            messages: [{ role: 'system', content: 'Use English.' }, { role: 'user', content: 'Hello' }, { role: 'assistant', content: 'Hi!' }, { role: 'user', content: '  ' }],
        })).toEqual([
            { type: 'text', text: 'Instructions:\nBe brief.\n\nUse English.' },
            { type: 'text', text: 'Conversation so far:\nUser: Hello\n\nAssistant: Hi!' },
            { type: 'text', text: 'User: And now?' },
        ]);
    });
});

describe('AcpEngine (Agent Client Protocol v1)', () => {
    it('signs in and out through the agent (ACP authenticate / logout)', async () => {
        const agent = fakeAgent({ authMethod: 'chatgpt' });
        const engine = new AcpEngine(agent.transport, () => '/work');
        await engine.initialize({ agent: { name: 'fake' } });
        expect(engine.getAgentInfo()).toMatchObject({ authMethods: [{ id: 'chatgpt', name: 'Sign in' }], meta: { signedIn: false } });
        expect(await engine.authenticate()).toEqual({ signedIn: true });
        expect(agent.seen.authenticated).toEqual(['chatgpt']);
        await engine.logout();
        expect(agent.seen.logouts).toBe(1);
        await engine.dispose();

        const plain = fakeAgent();
        const other = new AcpEngine(plain.transport, () => '/work');
        await other.initialize({ agent: { name: 'fake' } });
        await expect(other.authenticate()).rejects.toThrow(/offers no sign-in method/);
        await other.dispose();
    });

    it('initialises, streams the agent\'s message chunks and reports the agent', async () => {
        const agent = fakeAgent({ reply: t => ['Hello ', 'from ', `the agent (${t})`] });
        const onUpdate = vi.fn();
        const onProgress = vi.fn();
        const engine = new AcpEngine(agent.transport, () => '/work');
        await engine.initialize({ agent: { name: 'fake', onUpdate }, onProgress });
        expect(agent.seen.initialize).toMatchObject({ protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'ultimate-ai-connector' } });
        expect(engine.getAgentInfo()).toEqual({ name: 'fake-agent', title: 'Fake Agent', version: '1.2.3', protocolVersion: 1, promptCapabilities: { image: true }, authMethods: [], meta: undefined });
        expect(onProgress).toHaveBeenLastCalledWith({ progress: 1, text: 'Connected to Fake Agent' });

        const chunks: string[] = [];
        for await (const chunk of engine.generateStream('ping')) chunks.push(chunk);
        expect(chunks).toEqual(['Hello ', 'from ', 'the agent (ping)']);
        expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ sessionUpdate: 'agent_thought_chunk' }));
        expect(engine.getLastStopReason()).toBe('end_turn');
        expect(agent.seen.sessions[0]).toEqual({ cwd: '/work', mcpServers: [] });

        const response = await engine.generate('pong', { systemPrompt: 'Be brief.' });
        expect(response).toMatchObject({ content: 'Hello from the agent (Instructions:\nBe brief.\nUser: pong)', engine: 'acp' });
        expect(engine.getLastMetrics()!.totalTokens).toBeGreaterThan(0);
        expect(agent.seen.sessions).toHaveLength(2); // stateless by default: one session per call
        await engine.dispose();
        expect(agent.closed()).toBe(1);
        expect(engine.isInitialized()).toBe(false);
    });

    it('keeps one session when asked, so the agent holds the conversation', async () => {
        const agent = fakeAgent();
        const engine = new AcpEngine(agent.transport);
        await engine.initialize({ agent: { name: 'fake', keepSession: true, cwd: '/project', mcpServers: [{ name: 'files', command: '/usr/bin/mcp-files', args: [], env: [] }] } });
        await engine.generate('one', { messages: [{ role: 'user', content: 'ignored: the agent has the history' }] });
        await engine.generate('two');
        expect(agent.seen.sessions).toEqual([{ cwd: '/project', mcpServers: [{ name: 'files', command: '/usr/bin/mcp-files', args: [], env: [] }] }]);
        expect(agent.seen.prompts[0]).toEqual([{ type: 'text', text: 'one' }]);
    });

    it('cancels the turn when the caller aborts', async () => {
        const agent = fakeAgent({ reply: () => Array.from({ length: 50 }, (_, i) => `${i} `), delayMs: 5 });
        const engine = new AcpEngine(agent.transport);
        await engine.initialize({ agent: { name: 'fake' } });
        const controller = new AbortController();
        const chunks: string[] = [];
        for await (const chunk of engine.generateStream('go', { signal: controller.signal })) {
            chunks.push(chunk);
            if (chunks.length === 3) controller.abort();
        }
        expect(agent.seen.cancels).toBe(1);
        expect(engine.getLastStopReason()).toBe('cancelled');
        expect(chunks.length).toBeLessThan(50);

        const already = new AbortController();
        already.abort();
        for await (const _ of engine.generateStream('go', { signal: already.signal })) { /* drain */ }
        expect(agent.seen.cancels).toBe(2);
    });

    it('refuses permission requests by default, and lets the app approve them', async () => {
        const denied = fakeAgent({ askPermission: true });
        const engine = new AcpEngine(denied.transport);
        await engine.initialize({ agent: { name: 'fake' } });
        await engine.generate('edit please');
        expect(denied.seen.permission).toEqual({ outcome: { outcome: 'selected', optionId: 'deny' } });

        const allowed = fakeAgent({ askPermission: true });
        const onPermissionRequest = vi.fn(async () => 'allow');
        const approving = new AcpEngine(allowed.transport);
        await approving.initialize({ agent: { name: 'fake', onPermissionRequest } });
        await approving.generate('edit please');
        expect(onPermissionRequest).toHaveBeenCalledWith(expect.objectContaining({ title: 'Edit file', kind: 'edit', options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }] }));
        expect(allowed.seen.permission).toEqual({ outcome: { outcome: 'selected', optionId: 'allow' } });

        const bogus = fakeAgent({ askPermission: true });
        const invalid = new AcpEngine(bogus.transport);
        await invalid.initialize({ agent: { name: 'fake', onPermissionRequest: () => 'not-an-option' } });
        await invalid.generate('edit please');
        expect(bogus.seen.permission).toEqual({ outcome: { outcome: 'selected', optionId: 'deny' } });
    });

    it('refuses with the reject option the agent offers, and cancels only when there is none', () => {
        expect(permissionOutcome([{ optionId: 'a', kind: 'allow_once' }, { optionId: 'never', kind: 'reject_always' }, { optionId: 'no', kind: 'reject_once' }], undefined)).toEqual({ outcome: { outcome: 'selected', optionId: 'no' } });
        expect(permissionOutcome([{ optionId: 'a', kind: 'allow_once' }, { optionId: 'never', kind: 'reject_always' }], undefined)).toEqual({ outcome: { outcome: 'selected', optionId: 'never' } });
        expect(permissionOutcome([{ optionId: 'a', kind: 'allow_once' }], 'missing')).toEqual({ outcome: { outcome: 'cancelled' } });
        expect(permissionOutcome([{ optionId: 'a', kind: 'allow_once' }], 'a')).toEqual({ outcome: { outcome: 'selected', optionId: 'a' } });
    });

    it('turns a refusal into an error and keeps max_tokens as the stop reason', async () => {
        const refusing = new AcpEngine(fakeAgent({ stopReason: 'refusal', reply: () => [] }).transport);
        await refusing.initialize({ agent: { name: 'fake' } });
        await expect(refusing.generate('bad')).rejects.toThrow('fake-agent refused to answer this prompt');
        const long = new AcpEngine(fakeAgent({ stopReason: 'max_tokens' }).transport);
        await long.initialize({ agent: { name: 'fake' } });
        await long.generate('x');
        expect(long.getLastStopReason()).toBe('max_tokens');
    });

    it('explains setup problems', async () => {
        await expect(new AcpEngine(fakeAgent().transport).initialize({})).rejects.toThrow("forceEngine 'acp' needs `agent`");
        const wrongVersion = new AcpEngine(fakeAgent({ protocolVersion: 2 }).transport);
        await expect(wrongVersion.initialize({ agent: { name: 'v2-agent' } })).rejects.toThrow('Could not start v2-agent over ACP: fake-agent speaks ACP version 2; ultimate-ai-connector supports version 1');
        const broken = new AcpEngine(async () => { throw new Error('spawn opencode ENOENT'); });
        await expect(broken.initialize({ agent: { command: 'opencode' } })).rejects.toThrow('spawn opencode ENOENT');
        await expect(new AcpEngine(fakeAgent().transport).generateStream('x').next()).rejects.toThrow('ACP engine not initialized');
        const idle = new AcpEngine(fakeAgent().transport);
        await idle.clearCache();
        await idle.dispose(); // nothing to close
    });
});
