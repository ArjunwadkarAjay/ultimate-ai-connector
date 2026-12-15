import { AddressInfo } from 'net';
import type { Server } from 'http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GenerateOptions } from '@ultimate-ai-connector/core';
import { createApp } from '../src/app.js';
import { config as baseConfig } from '../src/config.js';
import { ChatEngine, EngineManager } from '../src/engine-manager.js';

const resolvedConfig = {
    tier: 1, tierName: 'Tier 1 (Budget)', engine: 'node-native', isCloudFallback: false,
    model: { id: 'qwen2.5-1.5b-instruct', name: 'Qwen2.5 1.5B Instruct', family: 'qwen', parametersBillion: 1.54, size: '~1.1GB', nativeContextWindow: 4096, license: 'apache-2.0' },
    maxContextWindow: 4096, resolvedModelUrl: 'https://x', urlSource: 'catalog', platform: 'node', catalogVersion: 'test', warnings: [],
    device: { totalMemoryGB: 2, activeMemoryMB: 1434, logicalCores: 1, hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true },
    state: { isInitialized: true, isGenerating: false },
    performance: { estimatedTokensPerSec: 10, computePath: 'native-cpu', effectiveMemoryRequiredGB: 1.5, compatibilityPassed: true },
} as const;

function fakeEngine(overrides: Partial<ChatEngine> = {}) {
    const calls: Array<{ prompt: string; options: GenerateOptions }> = [];
    const engine: ChatEngine = {
        initialize: vi.fn(async () => undefined),
        generate: vi.fn(async (prompt: string, options: GenerateOptions) => {
            calls.push({ prompt, options });
            return { content: `reply to ${prompt}`, latency: 12.4, engine: 'node-native' as const };
        }),
        async *generateStream(prompt: string, options: GenerateOptions) {
            calls.push({ prompt, options });
            yield 'Hel';
            yield 'lo';
        },
        getResolvedConfig: () => resolvedConfig as any,
        dispose: vi.fn(async () => undefined),
        ...overrides,
    };
    return { engine, calls };
}

let server: Server | undefined;

async function start(engine?: ChatEngine, configOverrides: Partial<typeof baseConfig> = {}, ready = true) {
    const manager = new EngineManager(() => engine ?? fakeEngine().engine);
    if (ready) await manager.initialize();
    const app = createApp(manager, { ...baseConfig, ...configOverrides });
    server = app.listen(0);
    await new Promise(resolve => server!.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (path: string, body: unknown) => fetch(`${base}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { base, manager, post };
}

afterEach(async () => {
    await new Promise(resolve => (server ? server.close(resolve) : resolve(undefined)));
    server = undefined;
});

describe('health and readiness', () => {
    it('is live immediately and ready once the model is loaded', async () => {
        const { base, manager } = await start(undefined, {}, false);
        expect((await fetch(`${base}/healthz`)).status).toBe(200);
        const notReady = await fetch(`${base}/readyz`);
        expect(notReady.status).toBe(503);
        expect(await notReady.json()).toEqual({ status: 'idle' });
        expect((await fetch(`${base}/api/v1/status`)).status).toBe(503);
        expect((await fetch(`${base}/api/v1/debug/config`)).status).toBe(503);

        await manager.initialize();
        expect((await fetch(`${base}/readyz`)).status).toBe(200);
        const status = await (await fetch(`${base}/api/v1/status`)).json();
        expect(status).toMatchObject({ status: 'ready', model: { id: 'qwen2.5-1.5b-instruct', license: 'apache-2.0', source: 'catalog' }, system: { detectedMemoryGB: 2, cpuCores: 1 } });
        expect(await (await fetch(`${base}/api/v1/debug/config`)).json()).toMatchObject({ tier: 1 });
        expect(await (await fetch(`${base}/`)).json()).toMatchObject({ endpoints: { health: 'GET /healthz' } });
    });

    it('reports load failures', async () => {
        const failing = fakeEngine({ initialize: vi.fn(async () => { throw new Error('no space left'); }) }).engine;
        const { base, manager } = await start(failing, {}, false);
        await expect(manager.initialize()).rejects.toThrow('no space left');
        expect(await (await fetch(`${base}/readyz`)).json()).toEqual({ status: 'failed', error: 'no space left' });
        const chat = await fetch(`${base}/api/v1/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"message":"hi"}' });
        expect(chat.status).toBe(503);
        expect(await chat.json()).toMatchObject({ error: 'Model failed to load: no space left', state: 'failed' });
    });
});

describe('POST /api/v1/chat', () => {
    it('sends history as chat messages with the system prompt (no hand-built transcript)', async () => {
        const { engine, calls } = fakeEngine();
        const { post } = await start(engine);
        const res = await post('/api/v1/chat', {
            message: 'And now?',
            messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello!' }, { role: 'system', content: 'Use British spelling.' }],
            systemPrompt: 'You are terse.',
            documentContent: 'DOC',
            temperature: 0,
            maxTokens: 64,
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body).toMatchObject({ response: 'reply to And now?', model: 'Qwen2.5 1.5B Instruct', engine: 'node-native', latencyMs: 12 });
        expect(body.updatedHistory).toEqual([
            { role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello!' },
            { role: 'user', content: 'And now?' }, { role: 'assistant', content: 'reply to And now?' },
        ]);

        expect(calls[0].prompt).toBe('And now?');
        expect(calls[0].options.messages).toEqual([{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello!' }]);
        expect(calls[0].options.systemPrompt).toBe('You are terse.\n\nUse British spelling.\n\nReference document provided by the user:\n<document>\nDOC\n</document>');
        expect(calls[0].options).toMatchObject({ temperature: 0, maxTokens: 64, topP: 0.9 });
        expect(calls[0].options.sessionId).toBeUndefined();
    });

    it('passes effort and speed to cloud backends and returns usage and the stop reason', async () => {
        const { engine, calls } = fakeEngine({
            generate: vi.fn(async (prompt: string, options: GenerateOptions) => {
                calls.push({ prompt, options });
                return { content: 'ok', latency: 1, engine: 'http-api' as const, stopReason: 'max_tokens', usage: { inputTokens: 9, outputTokens: 64 } };
            }),
        });
        const { post } = await start(engine);
        const res = await post('/api/v1/chat', { message: 'Hi', effort: 'high', speed: 'fast' });
        expect(await res.json()).toMatchObject({ stopReason: 'max_tokens', usage: { inputTokens: 9, outputTokens: 64 } });
        expect(calls[0].options).toMatchObject({ effort: 'high', speed: 'fast' });
        expect((await post('/api/v1/chat', { message: 'Hi', effort: 'huge' })).status).toBe(400);
        expect((await post('/api/v1/chat', { message: 'Hi', speed: 'warp' })).status).toBe(400);
    });

    it('summarises long histories and keeps only recent turns', async () => {
        const { engine, calls } = fakeEngine();
        const { post } = await start(engine, { summaryThreshold: 4, retentionCount: 3 });
        const messages = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
        const res = await post('/api/v1/chat', { message: 'latest', messages, summary: 'old summary' });
        const body = await res.json();

        expect(calls).toHaveLength(2);
        expect(calls[0].prompt).toContain('Previous summary: old summary');
        expect(calls[0].prompt).toContain('user: m0');
        expect(body.updatedSummary).toBe(`reply to ${calls[0].prompt}`);
        expect(calls[1].options.messages).toEqual([{ role: 'user', content: 'm4' }, { role: 'assistant', content: 'm5' }]);
        expect(calls[1].options.systemPrompt).toContain('Summary of the earlier conversation');
    });

    it.each([
        [{}, 'Missing required field: message'],
        [{ message: '   ' }, 'Missing required field: message'],
        [{ message: 'x'.repeat(11) }, 'message exceeds 10 characters'],
        [{ message: 'hi', messages: 'nope' }, 'messages must be an array'],
        [{ message: 'hi', messages: [{ role: 'hacker', content: 'x' }] }, "messages[0] must be { role: 'user' | 'assistant' | 'system', content: string }"],
        [{ message: 'hi', messages: [{ role: 'user', content: 'x'.repeat(11) }] }, 'messages[0].content is too long'],
        [{ message: 'hi', messages: [1, 2, 3] }, 'messages exceeds 2 entries'],
        [{ message: 'hi', temperature: 5 }, 'temperature must be a number between 0 and 2'],
        [{ message: 'hi', maxTokens: 999999 }, 'maxTokens must be a number between 1 and 2048'],
        [{ message: 'hi', topP: '1' }, 'topP must be a number between 0 and 1'],
        [{ message: 'hi', systemPrompt: 42 }, 'systemPrompt must be a string'],
        [{ message: 'hi', documentContent: 'x'.repeat(21) }, 'documentContent exceeds 20 characters'],
    ])('rejects invalid input %j', async (body, error) => {
        const { post } = await start(undefined, { maxInputChars: 10, maxDocumentChars: 20, maxHistoryMessages: 2 });
        const res = await post('/api/v1/chat', body);
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error });
    });

    it('rejects malformed JSON, non-object bodies and oversized payloads', async () => {
        const { post } = await start();
        expect((await post('/api/v1/chat', '{nope')).status).toBe(400);
        expect(await (await post('/api/v1/chat', '[1]')).json()).toEqual({ error: 'Missing required field: message' });
        expect(await (await post('/api/v1/chat', 'null')).json()).toEqual({ error: 'Invalid JSON body' });
        expect((await post('/api/v1/chat', { message: 'x'.repeat(2 * 1024 * 1024) })).status).toBe(413);
    });

    it('hides internal errors from clients', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { engine } = fakeEngine({ generate: vi.fn(async () => { throw new Error('secret path /root/x'); }) });
        const { post } = await start(engine);
        const res = await post('/api/v1/chat', { message: 'hi' });
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'Generation failed' });
        error.mockRestore();
    });
});

describe('POST /api/v1/chat/stream', () => {
    const events = async (res: Response) => (await res.text()).split('\n\n').filter(Boolean).map(line => line.replace(/^data: /, ''));

    it('streams tokens then metadata then [DONE]', async () => {
        const { post } = await start();
        const res = await post('/api/v1/chat/stream', { message: 'hi' });
        expect(res.headers.get('content-type')).toContain('text/event-stream');
        const data = await events(res);
        expect(data.slice(0, 2).map(d => JSON.parse(d))).toEqual([{ content: 'Hel' }, { content: 'lo' }]);
        expect(JSON.parse(data[2]).metadata).toMatchObject({ model: 'Qwen2.5 1.5B Instruct', engine: 'node-native', updatedHistory: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello' }] });
        expect(data[3]).toBe('[DONE]');
    });

    it('validates before opening the stream', async () => {
        const { post } = await start();
        const res = await post('/api/v1/chat/stream', { message: '' });
        expect(res.status).toBe(400);
    });

    it('reports errors inside the stream', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { engine } = fakeEngine({
            async *generateStream() {
                yield 'partial';
                throw new Error('boom');
            },
        });
        const { post } = await start(engine);
        const data = await events(await post('/api/v1/chat/stream', { message: 'hi' }));
        expect(data).toEqual([JSON.stringify({ content: 'partial' }), JSON.stringify({ error: 'Generation failed' })]);
        error.mockRestore();
    });

    it('falls back to a single chunk for engines without streaming', async () => {
        const { engine } = fakeEngine({ generateStream: undefined });
        const { post } = await start(engine);
        const data = await events(await post('/api/v1/chat/stream', { message: 'hi' }));
        expect(JSON.parse(data[0])).toEqual({ content: 'reply to hi' });
    });

    it('aborts generation when the client disconnects', async () => {
        let signal: AbortSignal | undefined;
        const { engine } = fakeEngine({
            async *generateStream(_p: string, options: GenerateOptions) {
                signal = options.signal;
                yield 'first';
                await new Promise(resolve => options.signal!.addEventListener('abort', resolve));
            },
        });
        const { base } = await start(engine);
        const controller = new AbortController();
        const res = await fetch(`${base}/api/v1/chat/stream`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"message":"hi"}', signal: controller.signal,
        });
        const reader = res.body!.getReader();
        await reader.read();
        controller.abort();
        await vi.waitFor(() => expect(signal?.aborted).toBe(true));
    });
});

describe('CORS', () => {
    it('never combines a wildcard origin with credentials', async () => {
        const { base } = await start();
        const res = await fetch(`${base}/healthz`, { headers: { Origin: 'https://evil.example' } });
        expect(res.headers.get('access-control-allow-origin')).toBe('*');
        expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    });

    it('echoes only allow-listed origins', async () => {
        const { base } = await start(undefined, { allowedOrigins: ['https://app.example'] });
        const allowed = await fetch(`${base}/healthz`, { headers: { Origin: 'https://app.example' } });
        expect(allowed.headers.get('access-control-allow-origin')).toBe('https://app.example');
        expect(allowed.headers.get('access-control-allow-credentials')).toBe('true');
        const denied = await fetch(`${base}/healthz`, { headers: { Origin: 'https://evil.example' } });
        expect(denied.headers.get('access-control-allow-origin')).toBeNull();
    });
});

describe('EngineManager', () => {
    it('disposes the engine and returns to idle', async () => {
        const { engine } = fakeEngine();
        const manager = new EngineManager(() => engine);
        await manager.initialize();
        expect(manager.state).toBe('ready');
        await manager.dispose();
        expect(manager.state).toBe('idle');
        expect(engine.dispose).toHaveBeenCalled();
        expect(manager.getResolvedConfig()).toBeNull();
        await expect(manager.generate('x', {})).rejects.toThrow('Model is still loading');
    });
});

describe('TIER_MODELS', () => {
    it('parses a model per tier and rejects malformed entries', async () => {
        const { parseTierModels, parseDownloadPolicy } = await import('../src/config.js');
        expect([parseDownloadPolicy(undefined), parseDownloadPolicy(' Never '), parseDownloadPolicy('ask')]).toEqual(['auto', 'never', 'auto']);
        expect(parseTierModels(undefined)).toBeUndefined();
        expect(parseTierModels('0=smollm2-360m-instruct, 4=hf:owner/repo@abc:model.gguf')).toEqual({ 0: 'smollm2-360m-instruct', 4: 'hf:owner/repo@abc:model.gguf' });
        expect(() => parseTierModels('7=model')).toThrow(/<tier 0-4>=<model>/);
        expect(() => parseTierModels('model-without-tier')).toThrow(/TIER_MODELS/);
    });
});
