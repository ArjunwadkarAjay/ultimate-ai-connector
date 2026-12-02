/** ultimate-ai-connector served over ACP (ultimate-ai-connector-acp) with a real model, used through the ACP client engine. */
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import { NodeEngine } from '@ultimate-ai-connector/node';

const enabled = process.env.ULTIMATE_AI_CONNECTOR_E2E_INFERENCE === '1';
const bin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../packages/node/dist/bin/ultimate-ai-connector-acp.js'); // built: pnpm build:libs
const cacheDir = path.join(os.tmpdir(), 'ultimate-ai-connector-real-models');

describe.skipIf(!enabled)('ACP with a real model', () => {
    it('ultimate-ai-connector-acp answers through forceEngine "acp", keeping the conversation', async () => {
        const ai = new NodeEngine({ logger: false, forceEngine: 'acp', agent: { command: process.execPath, args: [bin, '--model', 'smollm2-135m-instruct', '--cache-dir', cacheDir], keepSession: true } });
        await ai.initialize();
        const first = await ai.generate('Name three colours.');
        expect(first.content.trim().length).toBeGreaterThan(0);
        const second = await ai.generate('One more.');
        expect(second.content.trim().length).toBeGreaterThan(0);
        expect(ai.getResolvedConfig()).toMatchObject({ engine: 'acp' });
        await ai.dispose();
    }, 600_000);
});
