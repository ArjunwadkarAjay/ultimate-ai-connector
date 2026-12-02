import { expect, test } from '@playwright/test';

// Downloads a ~145MB model from huggingface.co and runs it with WASM in a Web Worker.
// Enabled with ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1 (CI nightly / manual) because it needs network access.
const MODEL_URL = 'https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q8_0.gguf';

test.skip(process.env.ULTIMATE_AI_CONNECTOR_E2E_INFERENCE !== '1', 'set ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1 to run real in-browser inference');

test('generates text with the WASM engine in a real browser', async ({ page }) => {
    test.setTimeout(10 * 60_000);
    await page.goto('/');
    await expect(page.locator('#status')).toHaveText('ready');
    const result = await page.evaluate(url => window.ultimateAiConnectorInfer(url, 'Say hello.'), MODEL_URL);
    expect(result.engine).toBe('wasm');
    expect(result.content.trim().length).toBeGreaterThan(0);
});
