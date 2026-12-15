import { Router, Request, Response } from 'express';
import { parseChatRequest, prepareChatContext, ChatResponse, ValidationError } from '../chat-context.js';
import { EngineManager, EngineNotReadyError } from '../engine-manager.js';
import type { BackendConfig } from '../config.js';
import type { FinishInfo } from '@ultimate-ai-connector/core';

export function createChatRouter(engine: EngineManager, config: BackendConfig): Router {
    const router = Router();

    const handleError = (res: Response, error: unknown, label: string) => {
        if (error instanceof ValidationError) return void res.status(400).json({ error: error.message });
        if (error instanceof EngineNotReadyError) {
            res.setHeader('Retry-After', '10');
            return void res.status(503).json({ error: error.message, state: error.state });
        }
        console.error(`[${label}] Error:`, error);
        res.status(500).json({ error: 'Generation failed' });
    };

    /** Abort generation when the client disconnects. */
    const abortOnClose = (req: Request, res: Response) => {
        const controller = new AbortController();
        res.on('close', () => {
            if (!res.writableFinished) controller.abort();
        });
        return controller;
    };

    router.post('/chat', async (req: Request, res: Response) => {
        try {
            const body = parseChatRequest(req.body, config);
            const chat = await prepareChatContext(body, engine, config);
            const controller = abortOnClose(req, res);
            const result = await engine.generate(chat.message, {
                messages: chat.history,
                systemPrompt: chat.systemPrompt,
                maxTokens: body.maxTokens ?? config.defaultMaxTokens,
                temperature: body.temperature ?? 0.7,
                topP: body.topP ?? 0.9,
                ...(body.effort ? { effort: body.effort } : {}),
                ...(body.speed ? { speed: body.speed } : {}),
                signal: controller.signal,
            });
            const resolved = engine.getResolvedConfig();
            const response: ChatResponse = {
                response: result.content,
                updatedSummary: chat.updatedSummary,
                updatedHistory: [...chat.activeHistory, { role: 'assistant', content: result.content }],
                model: resolved?.model.name ?? 'unknown',
                engine: result.engine,
                latencyMs: Math.round(result.latency),
                ...(result.stopReason ? { stopReason: result.stopReason } : {}),
                ...(result.usage ? { usage: result.usage } : {}),
            };
            res.json(response);
        } catch (error) {
            handleError(res, error, 'Chat');
        }
    });

    router.post('/chat/stream', async (req: Request, res: Response) => {
        let chat;
        let body;
        try {
            body = parseChatRequest(req.body, config);
            chat = await prepareChatContext(body, engine, config);
        } catch (error) {
            return handleError(res, error, 'ChatStream');
        }

        const controller = abortOnClose(req, res);
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();

        const started = Date.now();
        let full = '';
        let finish: FinishInfo = {};
        try {
            for await (const token of engine.generateStream(chat.message, {
                messages: chat.history,
                systemPrompt: chat.systemPrompt,
                maxTokens: body.maxTokens ?? config.defaultMaxTokens,
                temperature: body.temperature ?? 0.7,
                topP: body.topP ?? 0.9,
                ...(body.effort ? { effort: body.effort } : {}),
                ...(body.speed ? { speed: body.speed } : {}),
                onFinish: info => { finish = info; },
                signal: controller.signal,
            })) {
                full += token;
                res.write(`data: ${JSON.stringify({ content: token })}\n\n`);
            }
            const resolved = engine.getResolvedConfig();
            res.write(`data: ${JSON.stringify({
                metadata: {
                    updatedSummary: chat.updatedSummary,
                    updatedHistory: [...chat.activeHistory, { role: 'assistant', content: full }],
                    model: resolved?.model.name ?? 'unknown',
                    engine: resolved?.engine ?? 'node-native',
                    latencyMs: Date.now() - started,
                    ...(finish.stopReason ? { stopReason: finish.stopReason } : {}),
                    ...(finish.usage ? { usage: finish.usage } : {}),
                },
            })}\n\n`);
            res.write('data: [DONE]\n\n');
        } catch (error) {
            const message = error instanceof EngineNotReadyError ? error.message : 'Generation failed';
            if (!(error instanceof EngineNotReadyError)) console.error('[ChatStream] Error:', error);
            res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        } finally {
            res.end();
        }
    });

    return router;
}
