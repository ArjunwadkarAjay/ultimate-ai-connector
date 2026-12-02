import { expect, test, Page } from '@playwright/test';
import { applyDeviceStubs, BROWSER_DEVICES, BrowserDeviceCase } from '../../fixtures/device-matrix';

/** Spoof the hardware signals browsers expose, before any page script runs. */
async function emulate(page: Page, device: BrowserDeviceCase) {
    await page.addInitScript({ content: `(${applyDeviceStubs.toString()})(${JSON.stringify(device)}, Navigator.prototype);` });
}

test.describe('device matrix in real Chromium', () => {
    for (const device of BROWSER_DEVICES) {
        test(`${device.name} → tier ${device.expect.tier}, ${device.expect.modelId} on ${device.expect.engine}`, async ({ page }) => {
            await emulate(page, device);
            await page.goto('/');
            await expect(page.locator('#status')).toHaveText('ready');
            const config: any = await page.evaluate(() => window.ultimateAiConnectorProbe());
            expect(config.tier).toBe(device.expect.tier);
            expect(config.model.id).toBe(device.expect.modelId);
            expect(config.engine).toBe(device.expect.engine);
            expect(config.device.totalMemoryGB).toBe(device.deviceMemory ?? 4);
            if (device.expect.mlcModelId) expect(config.resolvedModelUrl).toBe(device.expect.mlcModelId);
            expect(config.performance.compatibilityPassed).toBe(true);
        });
    }
});

test('real browser capabilities are detected and the page is cross-origin isolated', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#status')).toHaveText('ready');
    const env: any = await page.evaluate(() => window.ultimateAiConnectorEnvironment());
    // COOP/COEP headers are required for SharedArrayBuffer, which multi-threaded WASM inference needs.
    expect(env.crossOriginIsolated).toBe(true);
    expect(env.profile.capabilities.hasSharedArrayBuffer).toBe(true);
    expect(env.profile.capabilities.hasWasmSIMD).toBe(true);
    expect(env.profile.memoryGB).toBeGreaterThan(0);
    expect(env.profile.logicalCores).toBeGreaterThan(0);

    const config: any = await page.evaluate(() => window.ultimateAiConnectorProbe());
    expect([0, 1, 2, 3, 4]).toContain(config.tier);
    expect(config.resolvedModelUrl).toBeTruthy();
});
