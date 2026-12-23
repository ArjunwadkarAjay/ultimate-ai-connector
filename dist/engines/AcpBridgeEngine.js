import { AcpEngine, bridgeTransport } from '@ultimate-ai-connector/core';
/**
 * forceEngine 'acp' in browsers: the AI agent on the user's computer (OpenCode, Claude Code,
 * Codex, Gemini CLI, Copilot CLI, Pi, ultimate-ai-connector…) reached through the local bridge the user starts
 * with `npx @ultimate-ai-connector/bridge --allow-origin <your site>`. Sessions run in the bridge's sandbox
 * folder, so the folder sent from here is ignored.
 */
export class AcpBridgeEngine extends AcpEngine {
    constructor() {
        super(agent => bridgeTransport(agent), () => '/');
    }
}
//# sourceMappingURL=AcpBridgeEngine.js.map