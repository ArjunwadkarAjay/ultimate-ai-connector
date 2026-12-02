import { defineConfig, devices } from '@playwright/test';

/**
 * Real-model performance benchmarks for every tier × category, driven through the playground's
 * Bench tab. Downloads models on first run (needs network).
 *
 *   pnpm bench                                   # this machine, headless Chromium
 *   ULTIMATE_AI_CONNECTOR_BENCH_CPU_THROTTLE=4 pnpm bench    # emulate a slow phone CPU (reported, never failed)
 *   ULTIMATE_AI_CONNECTOR_BENCH_CHANNEL=chrome HEADED=1 pnpm bench   # your installed Chrome with its real GPU
 *   ULTIMATE_AI_CONNECTOR_BENCH_ONLY=text,embeddings pnpm bench      # subset by category or case id
 */
const channel = process.env.ULTIMATE_AI_CONNECTOR_BENCH_CHANNEL;

export default defineConfig({
    testDir: '.',
    testMatch: '*.spec.ts',
    timeout: 20 * 60_000,
    workers: 1,
    fullyParallel: false,
    retries: 0,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    globalSetup: './setup.ts',
    globalTeardown: './report.ts',
    use: {
        baseURL: 'http://localhost:5175',
        trace: 'off',
        ...devices['Desktop Chrome'],
        ...(channel ? { channel } : {}),
        headless: !process.env.HEADED,
        launchOptions: {
            ...(process.env.PW_CHROMIUM_PATH && !channel ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
            // Precise memory numbers, and WebGPU where the platform allows it.
            args: ['--enable-blink-features=ForceEagerMeasureMemory', '--enable-unsafe-webgpu', '--enable-features=Vulkan'],
        },
    },
    webServer: {
        command: 'pnpm --filter playground exec vite --port 5175 --strictPort',
        cwd: '../..',
        url: 'http://localhost:5175',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
    },
});
