import { describe, expect, it, vi } from 'vitest';
import * as acp from '@agentclientprotocol/sdk';
import { connectorConfigOptions, createConnectorAgent, promptText, AgentEngine } from '../../src/acp/ConnectorAcpAgent.js';

function fakeEngine(overrides: Partial<AgentEngine> = {}) {
    const calls: Array<{ text: string; messages: unknown[]; system?: string }> = [];
    const engine: AgentEngine = {
        async *generateStream(text, options = {}) {
            calls.push({ text, messages: [...(options.messages ?? [])], system: options.systemPrompt });
            for (const word of ['Hello', ' there']) {
                if (options.signal?.aborted) return;
                await new Promise(r => setTimeout(r, 5));
                yield word;
            }
        },
        transcribe: vi.fn(async () => ({ text: ' what is this ' })),
        caption: vi.fn(async () => 'a red bicycle'),
        ...overrides,
    };
    return { engine, calls };
}

async function talk(engine: AgentEngine, work: (ctx: any) => Promise<any>, options = {}) {
    const agentApp = await createConnectorAgent(engine, { systemPrompt: 'Be kind.', ...options });
    const updates: any[] = [];
    const client = acp.client({ name: 'test' }).onNotification(acp.methods.client.session.update, async ({ params }) => { updates.push(params.update); });
    const result = await client.connectWith(agentApp, async ctx => {
        await ctx.request(acp.methods.agent.initialize, { protocolVersion: 1, clientCapabilities: {} });
        return work(ctx);
    });
    return { result, updates };
}

describe('ultimate-ai-connector as an ACP agent', () => {
    it('announces what it accepts', async () => {
        const { result } = await talk(fakeEngine().engine, ctx => ctx.request(acp.methods.agent.initialize, { protocolVersion: 1, clientCapabilities: {} }));
        expect(result).toEqual({
            protocolVersion: 1,
            agentCapabilities: { loadSession: false, promptCapabilities: { image: true, audio: true, embeddedContext: true } },
            agentInfo: { name: 'ultimate-ai-connector', title: 'ultimate-ai-connector', version: '0.1.0' },
            authMethods: [],
        });
        const textOnly = await talk({ generateStream: fakeEngine().engine.generateStream }, ctx => ctx.request(acp.methods.agent.initialize, { protocolVersion: 1, clientCapabilities: {} }));
        expect(textOnly.result.agentCapabilities.promptCapabilities).toEqual({ image: false, audio: false, embeddedContext: true });
    });

    it('streams the reply and keeps the conversation per session', async () => {
        const { engine, calls } = fakeEngine();
        const out: string[] = [];
        await talk(engine, async ctx => {
            const session = await ctx.buildSession('/work').start();
            const done1 = session.prompt('hi');
            out.push(await session.readText());
            expect((await done1).stopReason).toBe('end_turn');
            const done2 = session.prompt('and again');
            out.push(await session.readText());
            await done2;
        });
        expect(out).toEqual(['Hello there', 'Hello there']);
        expect(calls.map(c => c.text)).toEqual(['hi', 'and again']);
        expect(calls[1].messages).toEqual([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello there' }]);
        expect(calls[0].system).toBe('Be kind.');
    });

    it('offers session settings, applies them to later prompts and shares model choices across sessions', async () => {
        const { engine, calls } = fakeEngine();
        const chosen: Array<[string, string | boolean]> = [];
        const optionsSeen: any[] = [];
        const wrapped: AgentEngine = { ...engine, generateStream: (text, options) => { optionsSeen.push(options); return engine.generateStream(text, options); } };
        const { result } = await talk(wrapped, async ctx => {
            const first = await ctx.request(acp.methods.agent.session.new, { cwd: '/work', mcpServers: [] });
            const second = await ctx.request(acp.methods.agent.session.new, { cwd: '/work', mcpServers: [] });
            const ids = first.configOptions.map((o: any) => o.id);
            const set = (sessionId: string, configId: string, value: string) => ctx.request(acp.methods.agent.session.setConfigOption, { sessionId, configId, value });
            const afterModel = await set(first.sessionId, 'model', first.configOptions[0].options[1].value);
            await set(first.sessionId, 'response-length', 'detailed');
            await set(first.sessionId, 'creativity', 'focused');
            await expect(set(first.sessionId, 'creativity', 'nope')).rejects.toBeTruthy();
            await expect(set('missing', 'creativity', 'focused')).rejects.toBeTruthy();
            const secondOptions = await set(second.sessionId, 'creativity', 'balanced');
            await ctx.request(acp.methods.agent.session.prompt, { sessionId: first.sessionId, prompt: [{ type: 'text', text: 'hi' }] });
            return { ids, modelAfter: afterModel.configOptions.find((o: any) => o.id === 'model').currentValue, secondModel: secondOptions.configOptions.find((o: any) => o.id === 'model').currentValue, picked: first.configOptions[0].options[1].value };
        }, { onConfigOption: async (id: string, value: string | boolean) => { chosen.push([id, value]); } });
        expect(result.ids).toEqual(expect.arrayContaining(['model', 'response-length', 'creativity']));
        expect(result.secondModel).toBe(result.picked);
        expect(chosen[0][0]).toBe('model');
        expect(optionsSeen[0]).toMatchObject({ maxTokens: 2048, temperature: 0.3 });
        expect(calls).toHaveLength(1);
    });

    it('cancels a running turn', async () => {
        const slow: AgentEngine = {
            async *generateStream(_text, options = {}) {
                for (let i = 0; i < 100; i++) {
                    if (options.signal?.aborted) return;
                    await new Promise(r => setTimeout(r, 5));
                    yield `${i} `;
                }
            },
        };
        const { result } = await talk(slow, async ctx => {
            const session = await ctx.buildSession('/w').start();
            const done = session.prompt('count');
            await session.nextUpdate();
            await ctx.notify(acp.methods.agent.session.cancel, { sessionId: session.sessionId });
            return done;
        });
        expect(result.stopReason).toBe('cancelled');
    });

    it('captions images, transcribes audio and reads attached files before answering', async () => {
        const { engine, calls } = fakeEngine();
        const { updates } = await talk(engine, async ctx => {
            const session = await ctx.buildSession('/w').start();
            const done = session.prompt([
                { type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgo=' },
                { type: 'audio', mimeType: 'audio/wav', data: Buffer.from('RIFF').toString('base64') },
                { type: 'resource', resource: { uri: 'file:///notes.md', text: 'Buy milk' } },
                { type: 'resource', resource: { uri: 'file:///photo.bin', blob: 'AAAA', mimeType: 'application/octet-stream' } },
                { type: 'resource_link', uri: 'file:///src/app.ts', name: 'app.ts' },
            ]);
            await session.readText();
            return done;
        });
        expect(engine.caption).toHaveBeenCalledWith('data:image/png;base64,iVBORw0KGgo=');
        expect(engine.transcribe).toHaveBeenCalledWith(Uint8Array.from(Buffer.from('RIFF')));
        expect(calls[0].text).toBe([
            'Image 1 shows: a red bicycle',
            'File file:///notes.md:\nBuy milk',
            'Attached file file:///photo.bin (application/octet-stream), not readable as text.',
            'Referenced file: file:///src/app.ts (app.ts)',
        ].join('\n\n') + '\n\nwhat is this');
        expect(updates.filter(u => u.sessionUpdate === 'agent_thought_chunk').map(u => u.content.text)).toEqual(['Looking at image 1…\n', 'Transcribing audio…\n']);
    });

    it('reports model download progress as thoughts while the first prompt waits', async () => {
        const progress: { listener?: (info: { progress: number; text: string }) => void } = {};
        const engine: AgentEngine = {
            async *generateStream() {
                progress.listener?.({ progress: 0.5, text: 'Downloading Qwen2.5' });
                progress.listener?.({ progress: 0.5, text: 'Downloading Qwen2.5' });
                progress.listener?.({ progress: 1, text: 'Model ready' });
                yield 'ok';
            },
        };
        const { updates } = await talk(engine, async ctx => {
            const session = await ctx.buildSession('/w').start();
            const done = session.prompt('hi');
            await session.readText();
            return done;
        }, { progress });
        expect(updates.filter(u => u.sessionUpdate === 'agent_thought_chunk').map(u => u.content.text)).toEqual(['Downloading Qwen2.5 50%\n', 'Model ready 100%\n']);
        expect(progress.listener).toBeUndefined();
    });

    it('fails clearly for unknown sessions, unsupported media and engine errors', async () => {
        const log = vi.fn();
        const broken: AgentEngine = { async *generateStream() { throw new Error('model failed to load'); } };
        await talk(broken, async ctx => {
            await expect(ctx.request(acp.methods.agent.session.prompt, { sessionId: 'nope', prompt: [{ type: 'text', text: 'x' }] })).rejects.toThrow();
            const session = await ctx.buildSession('/w').start();
            await expect(session.prompt('x')).rejects.toThrow(/model failed to load/);
            await expect(session.prompt([{ type: 'image', mimeType: 'image/png', data: 'AA==' }])).rejects.toThrow(/cannot read images/);
            await expect(session.prompt([{ type: 'audio', mimeType: 'audio/wav', data: 'AA==' }])).rejects.toThrow(/cannot listen to audio/);
        }, { log });
        expect(log).toHaveBeenCalledWith('prompt failed: model failed to load');
    });

    it('asks a question about a shared file when no text is given', async () => {
        expect(await promptText([{ type: 'resource_link', uri: 'file:///a.txt' }, { type: 'unknown' }], fakeEngine().engine)).toBe('Referenced file: file:///a.txt\n\nDescribe what was shared.');
        expect(await promptText([{ type: 'text', text: 'plain' }], fakeEngine().engine)).toBe('plain');
    });
});

describe('cloud settings and context over ACP', () => {
    it('offers the provider\'s models, reasoning effort and speed for a key, and passes them on', async () => {
        const { engine } = fakeEngine();
        const optionsSeen: any[] = [];
        const wrapped: AgentEngine = {
            ...engine,
            getContextWindow: () => 1000,
            async *generateStream(text, options) {
                optionsSeen.push(options);
                yield* engine.generateStream(text, options);
                options?.onFinish?.({ stopReason: 'end', usage: { inputTokens: 40, outputTokens: 2 } });
            },
        };
        const configOptions = connectorConfigOptions({ model: 'gpt-a', effort: 'high' }, { cloud: true, models: [{ id: 'gpt-b', name: 'GPT B' }] });
        expect(configOptions.map(option => option.id)).toEqual(['model', 'effort', 'speed', 'response-length', 'creativity']);
        expect(configOptions[0].options.map(option => option.value)).toEqual(['gpt-a', 'gpt-b']);
        expect(configOptions[1]).toMatchObject({ category: 'thought_level', currentValue: 'high' });

        const { updates } = await talk(wrapped, async ctx => {
            const session = await ctx.buildSession('/work').start();
            await ctx.request(acp.methods.agent.session.setConfigOption, { sessionId: session.sessionId, configId: 'speed', value: 'fast' });
            const done = session.prompt('hi');
            await session.readText();
            await done;
            await ctx.request(acp.methods.agent.session.setConfigOption, { sessionId: session.sessionId, configId: 'effort', value: 'auto' });
            const again = session.prompt('more');
            await session.readText();
            await again;
        }, { configOptions });
        expect(optionsSeen[0]).toMatchObject({ effort: 'high', speed: 'fast' });
        expect(optionsSeen[1]).not.toHaveProperty('effort');
        expect(updates.filter(update => update.sessionUpdate === 'usage_update')).toContainEqual(expect.objectContaining({ used: 42, size: 1000 }));
    });

    it('without a model list, offers the configured model, and an unknown effort becomes the default', () => {
        const options = connectorConfigOptions({ model: 'claude-x', effort: 'ultra' }, { cloud: true });
        expect(options[0].options).toEqual([{ value: 'claude-x', name: 'claude-x (configured)' }]);
        expect(options[1].currentValue).toBe('auto');
        expect(connectorConfigOptions({}, { cloud: true }).map(option => option.id)).toEqual(['effort', 'speed', 'response-length', 'creativity']);
    });

    it('drops the oldest turns of a session when the next would not fit the context window', async () => {
        const { engine, calls } = fakeEngine();
        const small: AgentEngine = { ...engine, getContextWindow: () => 1060 };
        await talk(small, async ctx => {
            const session = await ctx.buildSession('/work').start();
            for (const text of ['one', 'two', 'x'.repeat(40)]) {
                const done = session.prompt(text);
                await session.readText();
                await done;
            }
        });
        // 1024 tokens stay free for the reply: the third turn only fits without the first.
        expect(calls[2].messages.map((m: any) => m.content)).toEqual(['two', 'Hello there']);
    });
});
