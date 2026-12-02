import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium, expect, test as base } from '@playwright/test';
import { buildCases } from '../../apps/playground/src/bench/cases';

export const RESULTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bench-results');
const throttle = Number(process.env.ULTIMATE_AI_CONNECTOR_BENCH_CPU_THROTTLE ?? 1) || 1;
const only = process.env.ULTIMATE_AI_CONNECTOR_BENCH_ONLY?.split(',').map(s => s.trim()).filter(Boolean);

/**
 * Each case runs in a fresh, normal browser profile on disk, as a real visitor's browser would.
 * Playwright's default contexts behave like private windows: Chromium keeps their storage in memory
 * and refuses files over ~1 GB, which made the 1.1 GB tier-2 model fail with a "quota" error.
 */
const test = base.extend({
    context: async ({ launchOptions, channel, headless, viewport, userAgent, deviceScaleFactor, baseURL }, use) => {
        const dir = mkdtempSync(path.join(os.tmpdir(), 'ultimate-ai-connector-bench-'));
        const context = await chromium.launchPersistentContext(dir, { ...launchOptions, channel, headless, viewport, userAgent, deviceScaleFactor, baseURL });
        await use(context);
        await context.close();
        rmSync(dir, { recursive: true, force: true });
    },
});

// Superset of cases; each test asks the page whether this machine can run it.
const cases = buildCases({ hasWebGPU: true }).filter(c => !only || only.some(o => c.id.startsWith(o) || c.category === o || c.modelId === o));


test.beforeAll(async ({ browser }) => {
    // Runs again whenever Playwright restarts the worker (after a failure), so only (re)write machine.json;
    // results.jsonl is reset once in setup.ts.
    const page = await browser.newPage();
    await page.goto('/');
    await page.waitForFunction(() => (window as any).ultimateAiConnectorBench);
    const machine = await page.evaluate(t => (window as any).ultimateAiConnectorBench.machine(t), throttle);
    writeFileSync(path.join(RESULTS_DIR, 'machine.json'), JSON.stringify({ ...machine, date: new Date().toISOString() }, null, 2));
    await page.close();
});

for (const benchCase of cases) {
    test(`${benchCase.category} · ${benchCase.modelId} · ${benchCase.device} · tiers ${benchCase.tiers.join(',')}`, async ({ page }) => {
        await page.goto('/');
        await page.waitForFunction(() => (window as any).ultimateAiConnectorBench);
        if (throttle > 1) {
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
        }
        page.on('console', message => {
            if (message.type() === 'error') console.log(`[page] ${message.text()}`);
        });

        const result = await page.evaluate(
            ([id, cpuThrottle, inputsBaseUrl]) => (window as any).ultimateAiConnectorBench.runCase(id, { cpuThrottle, inputsBaseUrl }),
            [benchCase.id, throttle, process.env.ULTIMATE_AI_CONNECTOR_BENCH_INPUTS] as const,
        );
        appendFileSync(path.join(RESULTS_DIR, 'results.jsonl'), `${JSON.stringify(result)}\n`);
        test.info().annotations.push({ type: 'metrics', description: JSON.stringify(result.metrics) });

        test.skip(result.status === 'skipped', result.reason);
        expect(result.reason, 'model failed to load or run').toBeUndefined();
        expect(result.failures, 'performance budget or correctness check').toEqual([]);
        expect(result.status).toBe('passed');
    });
}
