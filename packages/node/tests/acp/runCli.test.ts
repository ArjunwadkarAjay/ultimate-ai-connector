import { describe, expect, it, vi } from 'vitest';
import * as acp from '@agentclientprotocol/sdk';
import { runAgentCli } from '../../src/acp/cli.js';
import type { NodeEngine, NodeEngineOptions } from '../../src/NodeEngine.js';

/** A stand-in for NodeEngine that records the options it was made with. */
function fakeEngines() {
    const made: Array<{ options: NodeEngineOptions; engine: any }> = [];
    let gate: Promise<void> | null = null;
    const createEngine = (options: NodeEngineOptions) => {
        const id = made.length;
        const engine = {
            async *generateStream(text: string) {
                options.onProgress?.({ progress: 1, text: 'ready' });
                yield `engine${id}:`;
                if (gate) await gate;
                yield text;
            },
            transcribe: vi.fn(async () => ({ text: 'spoken' })),
            caption: vi.fn(async () => 'a picture'),
            dispose: vi.fn(async () => undefined),
            initialize: vi.fn(async () => undefined),
            isSignedIn: () => true,
            getAccount: () => ({ email: 'u@example.com' }),
            signIn: vi.fn(async () => ({ email: 'u@example.com' })),
            signOut: vi.fn(async () => undefined),
        };
        made.push({ options, engine });
        return engine as unknown as NodeEngine;
    };
    return { made, createEngine, hold: () => { let open!: () => void; gate = new Promise(r => { open = r; }); return () => { gate = null; open(); }; } };
}

/** Run the CLI with an in-memory ACP client doing `work`. */
async function runWith(argv: string[], work: (ctx: any) => Promise<void>, engines = fakeEngines(), env: Record<string, string | undefined> = {}) {
    const log = vi.fn();
    await runAgentCli(argv, {
        createEngine: engines.createEngine,
        log,
        env,
        serve: async agent => {
            await acp.client({ name: 'test' }).connectWith(agent, async ctx => {
                await ctx.request(acp.methods.agent.initialize, { protocolVersion: 1, clientCapabilities: {} });
                await work(ctx);
            });
        },
    });
    return { log, ...engines };
}

describe('runAgentCli', () => {
    it('exits with code 2 and the reason for a bad option', async () => {
        const log = vi.fn();
        const exit = vi.fn() as unknown as (code: number) => never;
        await runAgentCli(['--nope'], { log, exit, createEngine: fakeEngines().createEngine });
        expect(exit).toHaveBeenCalledWith(2);
        expect(log.mock.calls[0][0]).toMatch(/Unknown option --nope/);
    });

    it('serves prompts from the on-device engine and swaps it when the client picks another model', async () => {
        const engines = fakeEngines();
        const replies: string[] = [];
        const { made, log } = await runWith(['--family', 'qwen', '--task-model', 'speech-to-text=whisper-tiny'], async ctx => {
            const session = await ctx.buildSession('/work').start();
            const first = session.prompt('hi');
            replies.push(await session.readText());
            await first;

            const set = (configId: string, value: string) => ctx.request(acp.methods.agent.session.setConfigOption, { sessionId: session.sessionId, configId, value });
            // A turn keeps the engine it started on; the old engine is disposed once that turn ends.
            const release = engines.hold();
            const running = session.prompt('long');
            await new Promise(r => setTimeout(r, 20));
            await set('model', 'smollm2-360m-instruct');
            expect(engines.made[0].engine.dispose).not.toHaveBeenCalled();
            release();
            replies.push(await session.readText());
            await running;
            expect(engines.made[0].engine.dispose).toHaveBeenCalled();

            await set('task:speech-to-text', 'auto');
            await set('model', 'auto');
            await set('creativity', 'focused');
            const third = session.prompt('again');
            replies.push(await session.readText());
            await third;
        }, engines);
        expect(replies[0]).toBe('engine0:hi');
        expect(replies[1]).toBe('engine0:long');
        expect(made[0].options).toMatchObject({ family: 'qwen', tasks: { 'speech-to-text': { model: 'whisper-tiny' } } });
        expect(made[1].options).toMatchObject({ model: 'smollm2-360m-instruct', family: undefined });
        expect(made[2].options.tasks).toEqual({});
        expect(made.at(-1)!.options).toMatchObject({ model: undefined, family: 'qwen' });
        expect(replies[2]).toBe(`engine${made.length - 1}:again`);
        expect(made.at(-1)!.engine.dispose).toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith('ready (on-device)');
    });

    it('keeps one engine for a key, where model choices belong to the provider', async () => {
        const { made, log } = await runWith(['--byok', 'openai', '--model', 'gpt-x'], async ctx => {
            const session = await ctx.buildSession('/work').start();
            await ctx.request(acp.methods.agent.session.setConfigOption, { sessionId: session.sessionId, configId: 'creativity', value: 'creative' });
        }, fakeEngines(), { OPENAI_API_KEY: 'sk' });
        expect(made).toHaveLength(1);
        expect(made[0].options).toMatchObject({ forceEngine: 'http-api', apiConfig: { apiKey: 'sk', modelName: 'gpt-x' } });
        expect(log).toHaveBeenCalledWith('ready (ultimate-ai-connector (openai))');
    });

    it('offers account sign-in in --account mode, and signs in from the terminal with --login', async () => {
        const { made } = await runWith(['--account', 'openrouter'], async ctx => {
            const init = await ctx.request(acp.methods.agent.initialize, { protocolVersion: 1, clientCapabilities: {} });
            expect(init.authMethods.map((m: { id: string }) => m.id)).toEqual(['openrouter']);
        });
        expect(made[0].engine.initialize).toHaveBeenCalled();

        const engines = fakeEngines();
        const serve = vi.fn();
        const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        await runAgentCli(['--account', 'openrouter', '--login'], { createEngine: engines.createEngine, serve, log: vi.fn() });
        stderr.mockRestore();
        expect(engines.made[0].engine.signIn).toHaveBeenCalled();
        expect(serve).not.toHaveBeenCalled();
    });
});
