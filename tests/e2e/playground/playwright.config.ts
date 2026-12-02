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
