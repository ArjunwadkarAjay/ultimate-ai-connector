import { expect, test, Page } from '@playwright/test';
import { applyDeviceStubs, BROWSER_DEVICES, BrowserDeviceCase } from '../../fixtures/device-matrix';

const device = (name: string) => BROWSER_DEVICES.find(d => d.name.startsWith(name))!;

async function openStudio(page: Page, d?: BrowserDeviceCase) {
    if (d) await page.addInitScript({ content: `(${applyDeviceStubs.toString()})(${JSON.stringify(d)}, Navigator.prototype);` });
    await page.goto('/');
    await page.getByTestId('tab-studio').click();
    await expect(page.getByTestId('support-table')).toBeVisible({ timeout: 30_000 });
}

const supported = (page: Page, task: string) => page.getByTestId(`support-${task}`).getAttribute('data-supported');

test('every task panel renders and the support table covers all modalities', async ({ page }) => {
    await openStudio(page);
    for (const task of ['speech-to-text', 'text-to-speech', 'embeddings', 'image-to-text', 'image-text-to-text', 'image-classification', 'object-detection', 'text-to-image', 'video-to-text']) {
        await expect(page.getByTestId(`panel-${task}`)).toBeVisible();
        await expect(page.getByTestId(`support-${task}`)).toBeVisible();
    }
    await expect(page.getByTestId('support-text-to-video')).toHaveAttribute('data-supported', 'false');
    await expect(page.getByTestId('support-text-to-music')).toHaveAttribute('data-supported', 'false');
});

test('a gaming PC can generate images on-device; a phone cannot and is told why', async ({ browser }) => {
    const pc = await browser.newPage();
    await openStudio(pc, device('gaming PC'));
    expect(await supported(pc, 'text-to-image')).toBe('true');
    await expect(pc.getByTestId('support-text-to-image')).toContainText('Janus-Pro 1B on webgpu');
    await expect(pc.getByTestId('support-speech-to-text')).toContainText('Whisper Small on webgpu');

    const phone = await browser.newPage();
    await openStudio(phone, device('low-end phone'));
    expect(await supported(phone, 'text-to-image')).toBe('false');
    await expect(phone.getByTestId('support-text-to-image')).toContainText('needs WebGPU');
    await expect(phone.getByTestId('support-speech-to-text')).toContainText('Whisper Tiny on wasm');
    await expect(phone.getByTestId('support-embeddings')).toContainText('all-MiniLM-L6-v2');
});

test('image generation explains why it is unavailable instead of failing silently', async ({ page }) => {
    await openStudio(page, device('desktop without WebGPU'));
    await page.getByTestId('panel-text-to-image').getByRole('button', { name: 'Generate' }).click();
    await expect(page.getByTestId('error-text-to-image')).toContainText('needs WebGPU');
});

test('a failed model download is reported in the panel', async ({ page }) => {
    test.skip(process.env.ULTIMATE_AI_CONNECTOR_E2E_INFERENCE === '1', 'only meaningful when the model host is unreachable');
    await page.route(/huggingface\.co|hf\.co/, route => route.abort());
    await openStudio(page);
    await page.getByTestId('panel-embeddings').getByRole('button', { name: 'Rank documents' }).click();
    await expect(page.getByTestId('error-embeddings')).not.toBeEmpty({ timeout: 60_000 });
});

test('a custom Hugging Face model can be chosen per task', async ({ page }) => {
    await page.route(/huggingface\.co|hf\.co/, route => route.abort());
    await openStudio(page);
    await page.getByTestId('model-embeddings').fill('not a valid model');
    await page.getByTestId('panel-embeddings').getByRole('button', { name: 'Rank documents' }).click();
    await expect(page.getByTestId('error-embeddings')).toContainText('is not a task-catalog id, a Hugging Face repo, a folder URL or a local folder');
});

test.describe('real models (ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1)', () => {
    test.skip(process.env.ULTIMATE_AI_CONNECTOR_E2E_INFERENCE !== '1', 'downloads real models from huggingface.co');
    test.setTimeout(15 * 60_000);

    test('embeddings rank the relevant document first', async ({ page }) => {
        await openStudio(page);
        await page.getByTestId('panel-embeddings').getByRole('button', { name: 'Rank documents' }).click();
        // A realistic search: the answer shares few words with the question; a keyword match would pick the first line.
        await expect(page.getByTestId('embeddings-output').locator('li').first()).toContainText('Forgot password', { timeout: 5 * 60_000 });
        await expect(page.getByTestId('config-embeddings')).toContainText('licence');
    });

    test('text-to-speech produces audio that speech-to-text understands', async ({ page }) => {
        await openStudio(page);
        await page.getByTestId('panel-text-to-speech').locator('textarea').fill('Hello world.');
        await page.getByTestId('panel-text-to-speech').getByRole('button', { name: 'Speak' }).click();
        const audio = page.getByTestId('tts-output');
        await expect(audio).toBeVisible({ timeout: 5 * 60_000 });
        // Feed the generated WAV back into speech recognition.
        const wav = await audio.evaluate(async (el: HTMLAudioElement) => Array.from(new Uint8Array(await (await fetch(el.src)).arrayBuffer())));
        await page.getByTestId('stt-file').setInputFiles({ name: 'speech.wav', mimeType: 'audio/wav', buffer: Buffer.from(wav) });
        await expect(page.getByTestId('stt-output')).toContainText(/hello/i, { timeout: 5 * 60_000 });
    });
});

test('the Bench tab lists every tier × category case and skips what this machine cannot run', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('tab-bench').click();
    await expect(page.getByTestId('bench-machine')).toContainText('tier', { timeout: 30_000 });
    const rows = page.locator('[data-testid^="bench-row-"]');
    expect(await rows.count()).toBeGreaterThanOrEqual(20);
    // Headless Chromium has only a software WebGPU adapter, so GPU cases are skipped with the reason.
    await expect(page.getByTestId('bench-row-text-to-image:janus-pro-1b:webgpu')).toHaveAttribute('data-status', 'skipped');
    await expect(page.getByTestId('bench-row-text-to-image:janus-pro-1b:webgpu')).toContainText('needs hardware WebGPU');
    await expect(page.getByTestId('bench-row-embeddings:all-minilm-l6-v2:wasm')).toHaveAttribute('data-status', 'pending');
    await expect(page.getByTestId('bench-run-all')).toBeEnabled();
});
