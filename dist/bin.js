#!/usr/bin/env node
import { runBridgeCli } from './cli.js';
runBridgeCli().then(stop => {
    const shutdown = () => void stop().finally(() => process.exit(0));
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}).catch(error => {
    console.error(`ultimate-ai-connector-bridge: ${error?.message ?? error}`);
    process.exit(1);
});
//# sourceMappingURL=bin.js.map