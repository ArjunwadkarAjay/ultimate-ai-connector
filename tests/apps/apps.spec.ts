import { expect, Page, test } from '@playwright/test';

const INFERENCE = !!process.env.ULTIMATE_AI_CONNECTOR_E2E_INFERENCE;

/** Block the model hosts, so tests are fast and prove the apps fail gracefully offline. */
async function blockModelHosts(page: Page) {
    await page.context().route(/huggingface\.co|hf\.co|cdn-lfs|xethub/, route => route.abort());
}

/**
 * Open an app and wait until it is settled: on the first visit coi-serviceworker reloads the page
 * once to turn on cross-origin isolation, and code run during that reload is lost.
 */
async function openApp(page: Page, path: string) {
    await page.goto(path);
    await expect.poll(() => page.evaluate(() => window.crossOriginIsolated).catch(() => false), { timeout: 30_000 }).toBe(true);
    await page.waitForLoadState('load');
}

/** A small, valid PNG drawn in the page (no fixture files). */
async function png(page: Page, width: number, height: number): Promise<Buffer> {
    const base64 = await page.evaluate(async ([w, h]) => {
        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext('2d')!;
        const gradient = ctx.createLinearGradient(0, 0, w, h);
        gradient.addColorStop(0, '#e33');
        gradient.addColorStop(1, '#33e');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fff';
        ctx.fillRect(w / 4, h / 4, w / 2, h / 8);
        const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
        let binary = '';
        bytes.forEach(b => (binary += String.fromCharCode(b)));
        return btoa(binary);
    }, [width, height]);
    return Buffer.from(base64, 'base64');
}

/** 1.5 s of 16 kHz mono WAV: a 440 Hz tone. */
function wav(seconds = 1.5, rate = 16000): Buffer {
    const n = Math.round(seconds * rate);
    const buffer = Buffer.alloc(44 + n * 2);
    buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + n * 2, 4); buffer.write('WAVE', 8);
    buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36); buffer.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), 44 + i * 2);
    return buffer;
}

test.describe('landing page', () => {
    test('links every app', async ({ page }) => {
        await page.goto('./');
        await expect(page.getByRole('heading', { name: 'Examples' })).toBeVisible();
        for (const [name, path] of [['Image upscaler', 'image-upscaler/'], ['Voice to text', 'voice-to-text/'], ['Feature playground', 'playground/']]) {
            await expect(page.getByRole('link', { name: new RegExp(name) })).toHaveAttribute('href', `./${path}`);
        }
    });

    test('apps become cross-origin isolated through the service worker (as on GitHub Pages)', async ({ page }) => {
        await openApp(page, './voice-to-text/');
        // coi-serviceworker registers, then reloads the page once with COOP/COEP applied.
        await expect.poll(() => page.evaluate(() => window.crossOriginIsolated).catch(() => false), { timeout: 30_000 }).toBe(true);
    });
});

test.describe('privacy notice and the default look', () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    for (const app of ['image-upscaler', 'voice-to-text']) {
        test(`${app}: teal by default; keeps preferences only after consent`, async ({ page }) => {
            await blockModelHosts(page);
            await openApp(page, `./${app}/`);
            const html = page.locator('html');
            await expect(html).toHaveAttribute('data-theme', 'teal');
            const notice = page.getByTestId('privacy-notice');
            await expect(notice).toBeVisible();

            // "Only necessary": choices work for this visit but are not saved.
            await notice.getByRole('button', { name: 'Only necessary' }).click();
            await expect(notice).toHaveCount(0);
            await page.locator('[data-theme-pick="rose"]').click();
            await page.reload();
            await expect(html).toHaveAttribute('data-theme', 'teal');
            await expect(page.getByTestId('privacy-notice')).toHaveCount(0);

            // Allow preferences from the shield button: the current look is kept from now on.
            await page.locator('[data-theme-pick="rose"]').click();
            await page.locator('#pref-privacy').click();
            await page.getByTestId('privacy-notice').getByRole('switch').check();
            await page.getByTestId('privacy-notice').getByRole('button', { name: 'Save choices' }).click();
            await page.reload();
            await expect(html).toHaveAttribute('data-theme', 'rose');
        });
    }

    test('tooltips explain the options in the chosen language', async ({ page }) => {
        await blockModelHosts(page);
        await openApp(page, './voice-to-text/');
        await page.getByTestId('privacy-notice').getByRole('button', { name: 'Accept all' }).click();
        const tip = page.locator('[data-i18n-tip="askDownloadsTip"]');
        await expect(tip).toHaveAttribute('aria-label', /asked first/);
        await page.locator('#pref-lang').selectOption('fr');
        await expect(tip).toHaveAttribute('aria-label', /demande avant/);
    });
});

test.describe('preferences (language, colour theme, appearance)', () => {
    for (const app of ['image-upscaler', 'voice-to-text']) {
        test(`${app}: switches language, theme and mode, and remembers them`, async ({ page }) => {
            await blockModelHosts(page);
            await openApp(page, `./${app}/`);
            const html = page.locator('html');
            await expect(html).toHaveAttribute('lang', 'en');
            const heading = await page.locator('h1').textContent();

            await page.locator('#pref-lang').selectOption('es');
            await expect(html).toHaveAttribute('lang', 'es');
            await expect(page.locator('h1')).not.toHaveText(heading!);
            await expect(page.getByTestId('plan')).toContainText(/Este dispositivo/, { timeout: 30_000 });

            await page.locator('[data-theme-pick="green"]').click();
            await expect(html).toHaveAttribute('data-theme', 'green');
            await page.locator('[data-mode-pick="dark"]').click();
            await expect(html).toHaveAttribute('data-mode', 'dark');
            const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
            expect(bg).toBe('rgb(14, 16, 21)');
            await page.locator('[data-mode-pick="light"]').click();
            expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(246, 247, 249)');

            await page.reload();
            await expect(html).toHaveAttribute('lang', 'es');
            await expect(html).toHaveAttribute('data-theme', 'green');
            await expect(html).toHaveAttribute('data-mode', 'light');
        });
    }
});

test.describe('image upscaler', () => {
    test('shows the model this device would use, without downloading it', async ({ page }) => {
        await blockModelHosts(page);
        await openApp(page, './image-upscaler/');
        await expect(page.getByTestId('plan')).toContainText(/This device: .*Swin2SR.* on (GPU|CPU)/i, { timeout: 30_000 });
        await page.getByTestId('model').selectOption('swin2sr-realworld-x4');
        await expect(page.getByTestId('plan')).toContainText(/x4|4×|real/i, { timeout: 30_000 });
    });

    test('rejects files that are not images', async ({ page }) => {
        await openApp(page, './image-upscaler/');
        await page.getByTestId('file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
        await expect(page.getByTestId('status')).toHaveText('Please choose an image file.');
    });

    test('reports a clear error when the model cannot be downloaded', async ({ page }) => {
        test.skip(INFERENCE, 'network allowed in inference mode');
        await blockModelHosts(page);
        await openApp(page, './image-upscaler/');
        await page.getByTestId('file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await png(page, 64, 48) });
        await expect(page.getByTestId('status')).toContainText('64×48');
        await page.getByTestId('run').click();
        await expect(page.getByTestId('status')).toHaveClass(/error/, { timeout: 60_000 });
        await expect(page.getByTestId('download')).toBeHidden();
    });

    test('upscales a real image (downloads the model)', async ({ page }) => {
        test.skip(!INFERENCE, 'set ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1');
        test.setTimeout(600_000);
        await openApp(page, './image-upscaler/');
        await page.getByTestId('model').selectOption('swin2sr-lightweight-x2');
        await page.getByTestId('file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await png(page, 64, 48) });
        await page.getByTestId('run').click();
        await expect(page.getByTestId('download')).toBeVisible({ timeout: 540_000 });
        await expect(page.getByTestId('sizes')).toContainText('128×96');
    });
});

test.describe('every model loads and works (downloads each model)', () => {
    const upscalers: Array<[string, string]> = [['swin2sr-lightweight-x2', '128×96'], ['swin2sr-classical-x2', '128×96'], ['swin2sr-realworld-x4', '256×192']];
    for (const [model, size] of upscalers) {
        test(`image upscaler: ${model}`, async ({ page }) => {
            test.skip(!INFERENCE, 'set ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1');
            test.setTimeout(900_000);
            await openApp(page, './image-upscaler/');
            await page.getByTestId('model').selectOption(model);
            await page.getByTestId('file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await png(page, 64, 48) });
            await page.getByTestId('run').click();
            await expect(page.getByTestId('download')).toBeVisible({ timeout: 840_000 });
            await expect(page.getByTestId('sizes')).toContainText(size);
        });
    }
    for (const model of ['whisper-tiny', 'whisper-base', 'whisper-small', 'moonshine-base']) {
        test(`voice to text: ${model}`, async ({ page }) => {
            test.skip(!INFERENCE, 'set ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1');
            test.setTimeout(900_000);
            await openApp(page, './voice-to-text/');
            await page.getByTestId('model').selectOption(model);
            await page.getByTestId('file').setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(3) });
            await expect(page.getByTestId('srt')).toBeVisible({ timeout: 840_000 });
            await expect(page.getByTestId('status')).toContainText('real time');
        });
    }
});

test.describe('voice to text', () => {
    test('shows the speech model this device would use', async ({ page }) => {
        await blockModelHosts(page);
        await openApp(page, './voice-to-text/');
        await expect(page.getByTestId('plan')).toContainText(/This device: .*(Whisper|Moonshine)/i, { timeout: 30_000 });
        await page.getByTestId('model').selectOption('moonshine-base');
        await expect(page.getByTestId('plan')).toContainText('English only', { timeout: 30_000 });
    });

    test('decodes an upload and reports a clear error when the model cannot be downloaded', async ({ page }) => {
        test.skip(INFERENCE, 'network allowed in inference mode');
        await blockModelHosts(page);
        await openApp(page, './voice-to-text/');
        await page.getByTestId('file').setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav() });
        await expect(page.getByTestId('status')).toHaveClass(/error/, { timeout: 60_000 });
        await expect(page.getByTestId('srt')).toBeHidden();
    });

    test('asks before downloading when the switch is on, and nothing downloads when declined', async ({ page }) => {
        const modelRequests: string[] = [];
        await page.context().route(/huggingface\.co|hf\.co|cdn-lfs|xethub/, route => {
            modelRequests.push(route.request().url());
            return route.abort();
        });
        await openApp(page, './voice-to-text/');
        await expect(page.getByTestId('ask-downloads')).not.toBeChecked();
        await page.getByTestId('ask-downloads').check();
        await page.getByTestId('file').setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav() });
        const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('Download an AI model?', { timeout: 30_000 });
        await expect(dialog).toContainText(/Whisper|Moonshine/i);
        await dialog.getByRole('button', { name: 'Not now' }).click();
        await expect(page.getByTestId('status')).toHaveText('Download cancelled. Nothing was downloaded.');
        expect(modelRequests).toEqual([]);
        // The choice is remembered.
        await page.reload();
        await expect(page.getByTestId('ask-downloads')).toBeChecked();
    });

    test('rejects recordings that are too short', async ({ page }) => {
        await openApp(page, './voice-to-text/');
        await page.getByTestId('file').setInputFiles({ name: 'blip.wav', mimeType: 'audio/wav', buffer: wav(0.02) });
        await expect(page.getByTestId('status')).toHaveText('The recording is too short.');
    });

    test('records from the microphone', async ({ page }) => {
        await blockModelHosts(page);
        await openApp(page, './voice-to-text/');
        await page.getByTestId('record').click();
        await expect(page.getByTestId('record')).toHaveText('■ Stop');
        await page.waitForTimeout(1200);
        await page.getByTestId('record').click();
        await expect(page.getByTestId('record')).toHaveText('● Record');
        await expect(page.getByTestId('status')).not.toHaveText(/Recording/, { timeout: 30_000 });
    });

    test('transcribes real audio and offers subtitles (downloads the model)', async ({ page }) => {
        test.skip(!INFERENCE, 'set ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1');
        test.setTimeout(600_000);
        await openApp(page, './voice-to-text/');
        await page.getByTestId('model').selectOption('whisper-tiny');
        await page.getByTestId('file').setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav(3) });
        await expect(page.getByTestId('srt')).toBeVisible({ timeout: 540_000 });
        await expect(page.getByTestId('status')).toContainText('real time');
    });
});
