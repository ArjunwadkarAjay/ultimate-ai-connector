import { defineConfig } from 'vitest/config';
import path from 'path';

/** Real models, real downloads (needs network). Run with: ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1 vitest run -c vitest.real.config.ts */
export default defineConfig({
    resolve: {
        alias: {
            '@ultimate-ai-connector/core': path.resolve(__dirname, './packages/core/src/index.ts'),
            '@ultimate-ai-connector/node': path.resolve(__dirname, './packages/node/src/index.ts'),
        },
    },
    test: {
        include: ['tests/real/**/*.real.test.ts'],
        environment: 'node',
        testTimeout: 15 * 60_000,
        hookTimeout: 15 * 60_000,
        fileParallelism: false,
    },
});
