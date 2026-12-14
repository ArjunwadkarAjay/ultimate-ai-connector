import { createApp } from './app.js';
import { config } from './config.js';
import { engineManager } from './engine-manager.js';

async function main() {
    const app = createApp(engineManager, config);

    // Start listening first so /healthz answers while the model downloads; /readyz reports progress.
    const server = app.listen(config.port, config.host, () => {
        console.log(`[Server] Listening on http://${config.host}:${config.port}`);
    });

    let lastLogged = -1;
    engineManager.initialize({
        family: config.family,
        prioritizeSpeed: config.prioritizeSpeed,
        modelUrl: config.modelUrl,
        modelSha256: config.modelSha256,
        catalogUrl: config.catalogUrl,
        mirrorOrg: config.mirrorOrg,
        tierModels: config.tierModels,
        downloadPolicy: config.downloadPolicy,
        apiConfig: config.apiConfig,
        // With API_KEY set, serve from the cloud provider instead of a local model.
        forceEngine: config.apiConfig ? 'http-api' : undefined,
    }, info => {
        const pct = Math.floor(info.progress * 100);
        if (pct !== lastLogged && (pct % 10 === 0 || pct === 100)) {
            lastLogged = pct;
            console.log(`[Engine] ${pct}% ${info.text}`);
        }
    }).then(() => {
        const resolved = engineManager.getResolvedConfig();
        console.log(`[Engine] Ready: ${resolved?.model.name} (${resolved?.tierName}, ${resolved?.engine})`);
        resolved?.warnings.forEach(warning => console.warn(`[Engine] Warning: ${warning}`));
    }).catch(error => {
        console.error(`[Engine] Failed to load model: ${error instanceof Error ? error.message : error}`);
    });

    const shutdown = (signal: string) => {
        console.log(`[Server] ${signal} received, shutting down...`);
        server.close();
        engineManager.dispose().finally(() => process.exit(0));
        setTimeout(() => process.exit(1), 10_000).unref();
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
