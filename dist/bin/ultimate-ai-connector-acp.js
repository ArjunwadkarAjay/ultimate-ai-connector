#!/usr/bin/env node
import { runAgentCli } from '../acp/cli.js';
runAgentCli().catch(error => {
    process.stderr.write(`[ultimate-ai-connector-acp] ${error?.stack ?? error}\n`);
    process.exit(1);
});
//# sourceMappingURL=ultimate-ai-connector-acp.js.map