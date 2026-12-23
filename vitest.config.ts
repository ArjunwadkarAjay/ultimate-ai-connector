import { defineConfig } from 'vitest/config';
import path from 'path';

// Tests import the packages from source, so they run without building.
const alias = {
    '@ultimate-ai-connector/core': path.resolve(__dirname, './packages/core/src/index.ts'),
    '@ultimate-ai-connector/bridge-client': path.resolve(__dirname, './packages/bridge-client/src/index.ts'),
    '@ultimate-ai-connector/browser': path.resolve(__dirname, './packages/browser/src/index.ts'),
    '@ultimate-ai-connector/node': path.resolve(__dirname, './packages/node/src/index.ts'),
    '@ultimate-ai-connector/react': path.resolve(__dirname, './packages/react/src/index.ts'),
};

export default defineConfig({
    test: {
        globals: true,
        projects: [
            { resolve: { alias }, test: { name: 'core', environment: 'node', include: ['packages/core/tests/**/*.test.ts', 'packages/sdk/tests/**/*.test.ts'], exclude: ['packages/core/tests/tasks/**'] } },
            { resolve: { alias }, test: { name: 'tasks', environment: 'node', include: ['packages/core/tests/tasks/**/*.test.ts'] } },
            { resolve: { alias }, test: { name: 'browser', environment: 'happy-dom', include: ['packages/browser/tests/**/*.test.ts'] } },
            { resolve: { alias }, test: { name: 'node', environment: 'node', include: ['packages/node/tests/**/*.test.ts'] } },
            { resolve: { alias }, esbuild: { jsx: 'automatic' }, test: { name: 'react', environment: 'happy-dom', include: ['packages/react/tests/**/*.test.tsx'] } },
            { resolve: { alias }, test: { name: 'bridge-client', environment: 'node', include: ['packages/bridge-client/tests/**/*.test.ts'] } },
            { resolve: { alias }, test: { name: 'bridge', environment: 'node', include: ['packages/bridge/tests/**/*.test.ts'] } },
            { resolve: { alias }, test: { name: 'backend', environment: 'node', include: ['apps/nodejs-backend/tests/**/*.test.ts'] } },
            { resolve: { alias }, test: { name: 'apps', environment: 'happy-dom', include: ['apps/*/src/**/*.test.ts', 'apps/shared/**/*.test.ts'] } },
            { test: { name: 'scripts', environment: 'node', include: ['scripts/**/*.test.mjs'] } },
        ],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json-summary', 'html', 'lcov'],
            include: [
                'packages/core/src/**/*.ts',
                'packages/browser/src/**/*.ts',
                'packages/node/src/**/*.ts',
                'packages/bridge/src/**/*.ts',
                'packages/bridge-client/src/**/*.ts',
                'packages/react/src/**/*.{ts,tsx}',
                'apps/nodejs-backend/src/**/*.ts',
            ],
            exclude: [
                '**/*.d.ts',
                '**/index.ts',
                '**/bin.ts',
                '**/bin/*.ts',
                'packages/core/src/catalog/defaultCatalog.ts',
                'packages/core/src/utils/AbstractCapabilitiesDetector.ts', // types + abstract class
                // Run only inside a real Web Worker / GPU: covered by the Playwright suites in tests/e2e.
                'packages/browser/src/engines/workers/**',
                'packages/browser/src/engines/native-browser-providers/**',
                'packages/browser/src/engines/HttpApiEngine.ts', // re-export only
                'packages/browser/src/utils/BrowserCapabilitiesDetector.ts', // re-export only
            ],
            // Ratchet: raise these as coverage improves; CI fails if coverage drops below them.
            thresholds: {
                'packages/core/src/**': { lines: 90, branches: 85, functions: 85, statements: 90 },
                'packages/core/src/utils/SmartRouter.ts': { lines: 95, branches: 90, functions: 90, statements: 95 },
                'packages/core/src/utils/SmartModeEngine.ts': { lines: 95, branches: 90, functions: 90, statements: 95 },
                'packages/core/src/catalog/**': { lines: 95, branches: 95, functions: 95, statements: 95 },
                'packages/core/src/engines/HttpApiEngine.ts': { lines: 95, branches: 80, functions: 95, statements: 95 },
                'packages/core/src/utils/TaskRouter.ts': { lines: 95, branches: 90, functions: 95, statements: 95 },
                'packages/core/src/utils/BrowserCapabilitiesDetector.ts': { lines: 95, branches: 85, functions: 95, statements: 95 },
                'packages/core/src/storage/**': { lines: 95, branches: 90, functions: 75, statements: 95 },
                'packages/core/src/tasks/engines/**': { lines: 95, branches: 85, functions: 95, statements: 95 },
                'packages/browser/src/utils/sharedModelLoader.ts': { lines: 95, branches: 90, functions: 95, statements: 95 },
                'packages/node/src/**': { lines: 90, branches: 80, functions: 90, statements: 90 },
                'packages/node/src/utils/**': { lines: 90, branches: 85, functions: 90, statements: 90 },
                'packages/node/src/engines/NodeNativeEngine.ts': { lines: 95, branches: 85, functions: 90, statements: 95 },
                'packages/bridge/src/**': { lines: 90, branches: 80, functions: 85, statements: 90 },
                'packages/react/src/**': { lines: 90, branches: 75, functions: 85, statements: 90 },
                'apps/nodejs-backend/src/**': { lines: 90, branches: 80, functions: 90, statements: 90 },
            },
        },
    },
});
