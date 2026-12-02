import { Router, Request, Response } from 'express';
import os from 'os';
import type { EngineManager } from '../engine-manager.js';

export function createStatusRouter(engine: EngineManager): Router {
    const router = Router();

    /** Liveness: the process is up. */
    router.get('/healthz', (_req: Request, res: Response) => {
        res.json({ status: 'ok' });
    });

    /** Readiness: a model is loaded and requests can be served. */
    router.get('/readyz', (_req: Request, res: Response) => {
        const ready = engine.state === 'ready';
        res.status(ready ? 200 : 503).json({ status: engine.state, ...(engine.error ? { error: engine.error } : {}) });
    });

    router.get('/status', (_req: Request, res: Response) => {
        const resolved = engine.getResolvedConfig();
        if (!resolved) {
            res.status(503).json({ status: engine.state, message: engine.error ?? 'Model is still loading.' });
            return;
        }
        const memory = process.memoryUsage();
        res.json({
            status: engine.state,
            router: { tier: resolved.tierName, engine: resolved.engine, maxContextWindow: resolved.maxContextWindow, warnings: resolved.warnings },
            model: {
                id: resolved.model.id,
                name: resolved.model.name,
                family: resolved.model.family,
                parametersBillion: resolved.model.parametersBillion,
                size: resolved.model.size,
                license: resolved.model.license,
                contextWindow: resolved.model.nativeContextWindow,
                source: resolved.urlSource,
                catalogVersion: resolved.catalogVersion,
            },
            system: {
                detectedMemoryGB: +resolved.device.totalMemoryGB.toFixed(2),
                hostMemoryGB: +(os.totalmem() / 1024 ** 3).toFixed(2),
                freeMemoryGB: +(os.freemem() / 1024 ** 3).toFixed(2),
                allocatedForModelMB: Math.round(resolved.performance.effectiveMemoryRequiredGB * 1024),
                cpuCores: resolved.device.logicalCores,
                platform: os.platform(),
                arch: os.arch(),
            },
            process: {
                heapUsedMB: +(memory.heapUsed / 1024 ** 2).toFixed(1),
                rssMB: +(memory.rss / 1024 ** 2).toFixed(1),
            },
        });
    });

    router.get('/debug/config', (_req: Request, res: Response) => {
        const resolved = engine.getResolvedConfig();
        if (!resolved) {
            res.status(503).json({ status: engine.state });
            return;
        }
        res.json(resolved);
    });

    return router;
}
