import { defineConfig, devices } from '@playwright/test';

/**
 * Drives the built Pages site (run `pnpm site` first) the way GitHub Pages serves it: under
 * /ultimate-ai-connector/examples/ and without COOP/COEP headers, so coi-serviceworker is exercised too.
 */
export default defineConfig({
    testDir: '.',
    testMatch: '*.spec.ts',
    timeout: 120_000,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: {
        baseURL: 'http://localhost:5180/ultimate-ai-connector/examples/',
        trace: 'off',
        // The privacy notice is answered (preferences allowed); apps.spec.ts tests the notice itself on a first visit.
        storageState: { cookies: [], origins: [{ origin: 'http://localhost:5180', localStorage: [{ name: 'uac:privacy', value: '{"preferences":true,"history":false,"decidedAt":1}' }] }] },
        ...devices['Desktop Chrome'],
        permissions: ['microphone', 'clipboard-read', 'clipboard-write'],
        launchOptions: {
            ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
            args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
        },
    },
    webServer: {
        command: 'node tests/apps/serve.mjs',
        cwd: '../..',
        url: 'http://localhost:5180/ultimate-ai-connector/examples/',
        reuseExistingServer: !process.env.CI,
    },
});
