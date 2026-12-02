import express from 'express';
import cors from 'cors';
import { config as defaultConfig, BackendConfig } from './config.js';
import { createChatRouter } from './routes/chat.js';
import { createStatusRouter } from './routes/status.js';
import { EngineManager, engineManager as defaultEngine } from './engine-manager.js';

export function createApp(engine: EngineManager = defaultEngine, config: BackendConfig = defaultConfig): express.Express {
    const app = express();
    app.disable('x-powered-by');

    const anyOrigin = config.allowedOrigins.includes('*');
    // Credentials cannot be combined with a wildcard origin, so only enable them for an explicit allow-list.
    app.use(cors(anyOrigin ? { origin: '*' } : { origin: config.allowedOrigins, credentials: true }));
    app.use(express.json({ limit: '1mb' }));

    app.use((req, res, next) => {
        const start = Date.now();
        res.on('finish', () => {
            if (req.path !== '/healthz') console.log(`${req.method} ${req.originalUrl} — ${res.statusCode} (${Date.now() - start}ms)`);
        });
        next();
    });

    const status = createStatusRouter(engine);
    app.use('/', status);
    app.use('/api/v1', createChatRouter(engine, config));
    app.use('/api/v1', status);

    app.get('/', (_req, res) => {
        res.json({
            name: 'ultimate-ai-connector Node.js backend',
            endpoints: {
                chat: 'POST /api/v1/chat',
                chatStream: 'POST /api/v1/chat/stream',
                status: 'GET /api/v1/status',
                health: 'GET /healthz',
                ready: 'GET /readyz',
            },
        });
    });

    app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
        if (err?.type === 'entity.parse.failed') return void res.status(400).json({ error: 'Invalid JSON body' });
        if (err?.type === 'entity.too.large') return void res.status(413).json({ error: 'Request body too large' });
        console.error('[Server] Unhandled error:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    });

    return app;
}

export const app = createApp();
