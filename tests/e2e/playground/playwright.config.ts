import { defineConfig, devices } from '@playwright/test';

/** Drives the real playground app (apps/playground) in Chromium. */
export default defineConfig({
    testDir: '.',
    testMatch: '*.spec.ts',
    timeout: 90_000,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: {
        baseURL: 'http://localhost:5174',
        trace: 'off',
        // Start with the privacy notice already answered, so it does not cover the page; chats.spec.ts tests the notice itself.
        storageState: { cookies: [], origins: [{ origin: 'http://localhost:5174', localStorage: [{ name: 'uac:privacy', value: '{"preferences":true,"history":true,"decidedAt":1}' }] }] },
        ...devices['Desktop Chrome'],
        launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
    },
    webServer: {
        command: 'pnpm --filter playground exec vite --port 5174 --strictPort',
        cwd: '../../..',
        url: 'http://localhost:5174',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
    },
});
