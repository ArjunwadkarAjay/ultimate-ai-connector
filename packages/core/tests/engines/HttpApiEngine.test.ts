import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anthropicMessages, ApiRequestError, geminiContents, HttpApiEngine, openAIMessages, readSse } from '../../src/engines/HttpApiEngine.js';
import type { ApiConfig } from '../../src/engine.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sse = (lines: string[], chunkSplit = 7) => {
    const text = lines.join('\n') + '\n';
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({
        start(controller) {
            // Deliver in small chunks to exercise buffering across reads.
            for (let i = 0; i < text.length; i += chunkSplit) controller.enqueue(encoder.encode(text.slice(i, i + chunkSplit)));
            controller.close();
        },
    }), { status: 200 });
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function engineFor(apiConfig: Partial<ApiConfig>) {
    const engine = new HttpApiEngine();
    await engine.initialize({ apiConfig: { provider: 'openai', apiKey: 'sk-test', modelName: 'model-x', ...apiConfig } as ApiConfig });
    return engine;
}

async function collect(stream: AsyncGenerator<string>) {
    const out: string[] = [];
    for await (const chunk of stream) out.push(chunk);
    return out;
}

const history = {
    systemPrompt: 'Be brief.',
    messages: [{ role: 'user' as const, content: 'hi' }, { role: 'assistant' as const, content: 'hello' }, { role: 'system' as const, content: 'Extra rule.' }],
};

describe('HttpApiEngine initialization', () => {
    it('requires apiConfig, apiKey and modelName', async () => {
        await expect(new HttpApiEngine().initialize({})).rejects.toThrow('ApiConfig is required');
        await expect(new HttpApiEngine().initialize({ apiConfig: { provider: 'openai', apiKey: '' } })).rejects.toThrow('apiKey is required');
        await expect(new HttpApiEngine().initialize({ apiConfig: { provider: 'gemini', apiKey: 'k' } })).rejects.toThrow(/modelName is required for provider "gemini"/);
        await expect(new HttpApiEngine().initialize({ apiConfig: { provider: 'custom', apiKey: 'k', modelName: 'm' } })).rejects.toThrow(/baseUrl is required/);
    });

    it('initializes, disposes and has no cache to clear', async () => {
        const engine = await engineFor({});
        expect(engine.isInitialized()).toBe(true);
        await engine.clearCache();
        await engine.dispose();
        expect(engine.isInitialized()).toBe(false);
        await expect(engine.generate('x', {})).rejects.toThrow('not initialized');
        await expect(collect(engine.generateStream('x', {}))).rejects.toThrow('not initialized');
    });

    it('rejects unknown providers', async () => {
        const engine = await engineFor({ provider: 'mystery' as any });
        await expect(engine.generate('x', {})).rejects.toThrow('Unsupported provider: mystery');
        await expect(collect(engine.generateStream('x', {}))).rejects.toThrow('Unsupported provider for streaming: mystery');
    });
});

describe('OpenAI-compatible providers', () => {
    it.each([
        ['openai', undefined, 'https://api.openai.com/v1/chat/completions'],
        ['grok', undefined, 'https://api.x.ai/v1/chat/completions'],
        ['custom', 'http://localhost:11434/v1/', 'http://localhost:11434/v1/chat/completions'],
    ] as const)('%s posts chat messages to the right endpoint', async (provider, baseUrl, url) => {
        fetchMock.mockResolvedValue(json({ choices: [{ message: { content: 'hello' } }] }));
        const engine = await engineFor({ provider, baseUrl });
        const controller = new AbortController();
        const result = await engine.generate('next', { ...history, temperature: 0, maxTokens: 10, signal: controller.signal });

        expect(result).toMatchObject({ content: 'hello', engine: 'http-api' });
        const [calledUrl, init] = fetchMock.mock.calls[0];
        expect(calledUrl).toBe(url);
        expect(init.headers.Authorization).toBe('Bearer sk-test');
        expect(init.signal).toBe(controller.signal);
        const body = JSON.parse(init.body);
        expect(body).toMatchObject({ model: 'model-x', temperature: 0, max_tokens: 10, stream: false });
        expect(body.messages).toEqual([
            { role: 'system', content: 'Be brief.' }, { role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' },
            { role: 'system', content: 'Extra rule.' }, { role: 'user', content: 'next' },
        ]);
    });

    it('returns empty content for unexpected payloads and omits non-positive maxTokens', async () => {
        fetchMock.mockResolvedValue(json({}));
        const engine = await engineFor({});
        expect((await engine.generate('x', { maxTokens: -1 })).content).toBe('');
        expect(JSON.parse(fetchMock.mock.calls[0][1].body).max_tokens).toBeUndefined();
    });

    it('surfaces HTTP and network errors', async () => {
        const engine = await engineFor({});
        fetchMock.mockResolvedValueOnce(new Response('bad key', { status: 401 }));
        await expect(engine.generate('x', {})).rejects.toThrow('API generation failed: OpenAI/Grok API Error (401): bad key');
        fetchMock.mockRejectedValueOnce(new Error('ECONNRESET'));
        await expect(engine.generate('x', {})).rejects.toThrow(/API generation failed: Could not reach api\.openai\.com: ECONNRESET\.$/);
        fetchMock.mockResolvedValueOnce(new Response('slow down', { status: 429 }));
        await expect(collect(engine.generateStream('x', {}))).rejects.toThrow('API streaming failed: OpenAI/Grok API Error (429): slow down');
    });

    it('streams deltas across chunk boundaries and stops at [DONE]', async () => {
        fetchMock.mockResolvedValue(sse([
            'data: {"choices":[{"delta":{"content":"Hel"}}]}',
            '',
            'data: {"choices":[{"delta":{}}]}',
            'data: not-json',
            'data: {"choices":[{"delta":{"content":"lo"}}]}',
            'data: [DONE]',
            'data: {"choices":[{"delta":{"content":"ignored"}}]}',
        ]));
        const engine = await engineFor({});
        expect(await collect(engine.generateStream('x', {}))).toEqual(['Hel', 'lo']);
        expect(JSON.parse(fetchMock.mock.calls[0][1].body).stream).toBe(true);
    });

    it('accepts SSE lines without a space after "data:" and keeps a last line with no newline', async () => {
        const encoder = new TextEncoder();
        fetchMock.mockResolvedValue(new Response(new ReadableStream({
            start(controller) {
                controller.enqueue(encoder.encode('data:{"choices":[{"delta":{"content":"a"}}]}\n'));
                controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"b"}}]}'));
                controller.close();
            },
        }), { status: 200 }));
        expect(await collect((await engineFor({})).generateStream('x', {}))).toEqual(['a', 'b']);
    });

    it('raises errors a provider sends inside the stream', async () => {
        fetchMock.mockResolvedValue(sse(['data: {"choices":[{"delta":{"content":"par"}}]}', 'data: {"error":{"message":"Provider returned error","code":502}}']));
        const error = await collect((await engineFor({ provider: 'custom', baseUrl: 'https://openrouter.ai/api/v1' })).generateStream('x', {})).catch(e => e);
        expect(error).toBeInstanceOf(ApiRequestError);
        expect(error).toMatchObject({ status: 502, message: 'API streaming failed: OpenAI/Grok API Error (stream): Provider returned error' });
    });

    it('explains rejected keys and rate limits, and keeps the status for apps', async () => {
        const engine = await engineFor({});
        fetchMock.mockResolvedValueOnce(new Response('{"error":"invalid_api_key"}', { status: 401 }));
        const unauthorized = await engine.generate('x', {}).catch(e => e);
        expect(unauthorized).toBeInstanceOf(ApiRequestError);
        expect(unauthorized.status).toBe(401);
        expect(unauthorized.message).toMatch(/The API key was rejected: check that it is correct and still active\.$/);
        fetchMock.mockResolvedValueOnce(new Response('busy', { status: 429, headers: { 'retry-after': '20' } }));
        const limited = await collect(engine.generateStream('x', {})).catch(e => e);
        expect(limited).toMatchObject({ status: 429, retryAfterSeconds: 20 });
        expect(limited.message).toMatch(/Rate limited by OpenAI\/Grok; retry after 20s\.$/);
        fetchMock.mockResolvedValueOnce(new Response('forbidden', { status: 403 }));
        await expect(engine.generate('x', {})).rejects.toThrow('not allowed to use this model');
    });

    it('fails clearly when the response has no body', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
        await expect(collect((await engineFor({})).generateStream('x', {}))).rejects.toThrow(/ReadableStream not supported/);
    });
});

describe('Anthropic', () => {
    it('sends system prompts in the system field and requires max_tokens', async () => {
        fetchMock.mockResolvedValue(json({ content: [{ type: 'text', text: 'bonjour' }] }));
        const engine = await engineFor({ provider: 'anthropic', baseUrl: 'https://proxy.example/' });
        const result = await engine.generate('next', { ...history, stop: 'END', topK: 5 });
        expect(result.content).toBe('bonjour');
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://proxy.example/v1/messages');
        expect(init.headers['x-api-key']).toBe('sk-test');
        expect(init.headers['anthropic-version']).toBe('2023-06-01');
        const body = JSON.parse(init.body);
        expect(body).toMatchObject({ model: 'model-x', max_tokens: 4096, stop_sequences: ['END'], top_k: 5, system: 'Be brief.\n\nExtra rule.' });
        expect(body.messages).toEqual([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }, { role: 'user', content: 'next' }]);
    });

    it('streams text deltas', async () => {
        fetchMock.mockResolvedValue(sse([
            'event: message_start',
            'data: {"type":"message_start"}',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}',
            'data: {broken',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":" there"}}',
            'data: [DONE]',
        ]));
        const engine = await engineFor({ provider: 'anthropic' });
        expect(await collect(engine.generateStream('x', { stop: ['a'] }))).toEqual(['Hi', ' there']);
        expect(fetchMock.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages');
    });

    it('surfaces errors and handles empty payloads', async () => {
        const engine = await engineFor({ provider: 'anthropic' });
        fetchMock.mockResolvedValueOnce(json({}));
        expect((await engine.generate('x', {})).content).toBe('');
        fetchMock.mockResolvedValueOnce(new Response('overloaded', { status: 529 }));
        await expect(engine.generate('x', {})).rejects.toThrow('Anthropic API Error (529): overloaded');
        fetchMock.mockResolvedValueOnce(new Response('nope', { status: 400 }));
        await expect(collect(engine.generateStream('x', {}))).rejects.toThrow('Anthropic API Error (400)');
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
        await expect(collect(engine.generateStream('x', {}))).rejects.toThrow(/ReadableStream not supported/);
    });

    it('joins every text block and skips thinking blocks', async () => {
        fetchMock.mockResolvedValue(json({ content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'one ' }, { type: 'text', text: 'two' }], stop_reason: 'end_turn' }));
        expect((await (await engineFor({ provider: 'anthropic' })).generate('x', {})).content).toBe('one two');
    });

    it('turns a refusal into an error instead of an empty reply', async () => {
        const engine = await engineFor({ provider: 'anthropic' });
        fetchMock.mockResolvedValueOnce(json({ content: [], stop_reason: 'refusal' }));
        await expect(engine.generate('x', {})).rejects.toThrow('the model declined this request');
        fetchMock.mockResolvedValueOnce(sse([
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"I"}}',
            'data: {"type":"message_delta","delta":{"stop_reason":"refusal"}}',
        ]));
        await expect(collect(engine.generateStream('x', {}))).rejects.toThrow('the model declined this request');
    });

    it('raises errors that arrive after the stream started', async () => {
        fetchMock.mockResolvedValue(sse([
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hal"}}',
            'event: error',
            'data: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
        ]));
        const error = await collect((await engineFor({ provider: 'anthropic' })).generateStream('x', {})).catch(e => e);
        expect(error).toMatchObject({ status: 529, message: 'API streaming failed: Anthropic API Error (stream): overloaded_error: Overloaded' });
    });
});

describe('Gemini', () => {
    it('sends the API key in a header, never in the URL', async () => {
        fetchMock.mockResolvedValue(json({ candidates: [{ content: { parts: [{ text: 'hola' }] } }] }));
        const engine = await engineFor({ provider: 'gemini', modelName: 'gemini-x' });
        const result = await engine.generate('next', { ...history, responseFormat: { type: 'json_object' }, stop: ['x'] });
        expect(result.content).toBe('hola');
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
        expect(url).not.toContain('sk-test');
        expect(init.headers['x-goog-api-key']).toBe('sk-test');
        const body = JSON.parse(init.body);
        expect(body.systemInstruction).toEqual({ parts: [{ text: 'Be brief.\n\nExtra rule.' }] });
        expect(body.contents).toEqual([
            { role: 'user', parts: [{ text: 'hi' }] }, { role: 'model', parts: [{ text: 'hello' }] }, { role: 'user', parts: [{ text: 'next' }] },
        ]);
        expect(body.generationConfig).toMatchObject({ responseMimeType: 'application/json', stopSequences: ['x'] });
    });

    it('streams SSE candidates', async () => {
        fetchMock.mockResolvedValue(sse([
            'data: {"candidates":[{"content":{"parts":[{"text":"Bon"},{"text":"jour"}]}}]}',
            'data: {"candidates":[]}',
            'data: {"candidates":[{"content":{"parts":[{"text":"!"}]}}]}',
        ], 13));
        const engine = await engineFor({ provider: 'gemini', baseUrl: 'https://gemini-proxy.example/v1beta/' });
        expect(await collect(engine.generateStream('x', {}))).toEqual(['Bonjour', '!']);
        expect(fetchMock.mock.calls[0][0]).toBe('https://gemini-proxy.example/v1beta/models/model-x:streamGenerateContent?alt=sse');
    });

    it('surfaces errors and handles empty payloads', async () => {
        const engine = await engineFor({ provider: 'gemini' });
        fetchMock.mockResolvedValueOnce(json({}));
        expect((await engine.generate('x', {})).content).toBe('');
        fetchMock.mockResolvedValueOnce(new Response('quota', { status: 500 }));
        await expect(engine.generate('x', {})).rejects.toThrow('Gemini API Error (500): quota');
        fetchMock.mockResolvedValueOnce(new Response('bad', { status: 403 }));
        await expect(collect(engine.generateStream('x', {}))).rejects.toThrow('Gemini API Error (403)');
    });
});

describe('message helpers', () => {
    it('work without a system prompt or history', () => {
        expect(openAIMessages('q', {})).toEqual([{ role: 'user', content: 'q' }]);
        expect(anthropicMessages('q', {})).toEqual({ messages: [{ role: 'user', content: 'q' }] });
        expect(geminiContents('q', {})).toEqual({ contents: [{ role: 'user', parts: [{ text: 'q' }] }] });
    });

    it('readSse flushes a final line without a trailing newline', async () => {
        const encoder = new TextEncoder();
        const response = new Response(new ReadableStream({
            start(controller) {
                controller.enqueue(encoder.encode('data: {"a":1}'));
                controller.close();
            },
        }));
        const events = [];
        for await (const event of readSse(response)) events.push(event);
        expect(events).toEqual([{ a: 1 }]);
    });
});

describe('bring your own key: compatible servers, headers and browser calls', () => {
    it('talks to any OpenAI-compatible server, with or without a key, and adds custom headers', async () => {
        const engine = new HttpApiEngine();
        await engine.initialize({ apiConfig: { provider: 'openai-compatible', baseUrl: 'http://localhost:11434/v1/', modelName: 'llama3.2', headers: { 'X-Title': 'My app' } } });
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: 'hi' } }] })));
        expect((await engine.generate('x', {})).content).toBe('hi');
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('http://localhost:11434/v1/chat/completions');
        expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'X-Title': 'My app' }); // no key → no Authorization
    });

    it('talks to any Anthropic-compatible server', async () => {
        const engine = new HttpApiEngine();
        await engine.initialize({ apiConfig: { provider: 'anthropic-compatible', baseUrl: 'https://gateway.example.com', apiKey: 'k', modelName: 'claude-x' } });
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ text: 'hello' }] })));
        expect((await engine.generate('x', {})).content).toBe('hello');
        expect(fetchMock.mock.calls[0][0]).toBe('https://gateway.example.com/v1/messages');
        expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ 'x-api-key': 'k', 'anthropic-version': '2023-06-01' });
        expect(fetchMock.mock.calls[0][1].headers['anthropic-dangerous-direct-browser-access']).toBeUndefined(); // not a browser
    });

    it('requires a base URL for compatible providers and a key for the providers\' own APIs', async () => {
        await expect(new HttpApiEngine().initialize({ apiConfig: { provider: 'anthropic-compatible', modelName: 'm' } })).rejects.toThrow('ApiConfig.baseUrl is required for the "anthropic-compatible" provider');
        await expect(new HttpApiEngine().initialize({ apiConfig: { provider: 'openai', modelName: 'm' } })).rejects.toThrow('ApiConfig.apiKey is required');
    });

    it('in a browser, opts in to Anthropic CORS and explains blocked requests', async () => {
        vi.stubGlobal('window', {});
        vi.stubGlobal('document', {});
        try {
            const engine = new HttpApiEngine();
            await engine.initialize({ apiConfig: { provider: 'anthropic', apiKey: 'user-key', modelName: 'claude-x' } });
            fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ text: 'ok' }] })));
            await engine.generate('x', {});
            expect(fetchMock.mock.calls[0][1].headers['anthropic-dangerous-direct-browser-access']).toBe('true');
            fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
            await expect(engine.generate('x', {})).rejects.toThrow(/Could not reach api\.anthropic\.com: Failed to fetch\. Some providers do not accept requests from browsers \(CORS\)/);
            const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' });
            fetchMock.mockRejectedValueOnce(aborted);
            await expect(engine.generate('x', {})).rejects.toThrow('API generation failed: aborted');
        } finally {
            vi.unstubAllGlobals();
            vi.stubGlobal('fetch', fetchMock);
        }
    });
});
