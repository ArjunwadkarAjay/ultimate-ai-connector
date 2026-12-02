import { expect, test, Page } from '@playwright/test';

/** Put files where WebLLM, transformers.js and wllama keep models, plus an unrelated app cache. */
async function seedRealStorage(page: Page) {
    await page.evaluate(async () => {
        const webllm = await caches.open('webllm/model');
        await webllm.put('https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC/resolve/main/params_shard_0.bin', new Response(new Uint8Array(3_000_000)));
        const tasks = await caches.open('ultimate-ai-connector/tasks');
        await tasks.put('https://huggingface.co/Xenova/whisper-base/resolve/main/onnx/encoder_model_quantized.onnx', new Response(new Uint8Array(2_000_000)));
        const app = await caches.open('app-shell');
        await app.put('https://app.example/index.html', new Response('keep me'));

        const root = await navigator.storage.getDirectory();
        const dir = await root.getDirectoryHandle('cache', { create: true });
        const name = `${'a'.repeat(40)}_qwen2.5-0.5b-instruct-q4_k_m.gguf`;
        const write = async (file: string, data: BlobPart) => {
            const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
            await w.write(data);
            await w.close();
        };
        await write(name, new Uint8Array(1_000_000));
        await write(`__metadata__${name}`, JSON.stringify({ originalURL: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf?download=true' }));
        await write('not-a-model.txt', 'x');
    });
}

async function openSystem(page: Page) {
    await page.getByTestId('tab-system').click();
    await expect(page.getByTestId('storage-panel')).toBeVisible();
}

test('lists and deletes models in real Cache Storage and OPFS, leaving the app\'s own data alone', async ({ page }) => {
    await page.goto('/');
    await seedRealStorage(page);
    await page.reload();
    await openSystem(page);

    const table = page.getByTestId('storage-table');
    await expect(table).toContainText('qwen2.5-0.5b-instruct');
    await expect(table).toContainText('llama-3.2-3b-instruct');
    await expect(table).toContainText('whisper-base');
    await expect(page.getByTestId('storage-summary')).toContainText('3 models');

    await table.locator('tr', { hasText: 'llama-3.2-3b-instruct' }).getByRole('button').click();
    await expect(page.getByTestId('storage-message')).toContainText('Freed 3 MB');
    await expect(table).not.toContainText('llama-3.2-3b-instruct');

    await page.getByTestId('storage-clear').click();
    await expect(page.getByTestId('storage-summary')).toContainText('0 models');

    const left = await page.evaluate(async () => {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('cache');
        const files: string[] = [];
        for await (const [name] of (dir as any).entries()) files.push(name);
        return { caches: await caches.keys(), files, app: await (await (await caches.open('app-shell')).match('https://app.example/index.html'))?.text() };
    });
    expect(left.caches).toEqual(['app-shell']);
    expect(left.app).toBe('keep me');
    expect(left.files).toEqual(['not-a-model.txt']);
});

test('models stay site-only by default; sharing is an explicit, remembered choice', async ({ page }) => {
    await page.goto('/');
    await openSystem(page);
    await expect(page.getByTestId('storage-summary')).toContainText('Cross-Origin Storage not available in this browser');
    expect(await page.evaluate(() => localStorage.getItem('ultimate-ai-connector.sharing'))).toBeNull();

    await page.getByTestId('sharing-shared').click();
    await expect(page.getByTestId('storage-message')).toContainText('other sites can reuse them');
    expect(await page.evaluate(() => localStorage.getItem('ultimate-ai-connector.sharing'))).toBe('shared');
    await page.getByTestId('sharing-site-only').click();
    expect(await page.evaluate(() => localStorage.getItem('ultimate-ai-connector.sharing'))).toBe('site-only');

    await page.getByTestId('storage-persist').click();
    await expect(page.getByTestId('storage-message')).toBeVisible();
});

test('detects Cross-Origin Storage when the browser provides it', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'crossOriginStorage', { value: { requestFileHandle: async () => { throw new DOMException('missing', 'NotFoundError'); } } });
    });
    await page.goto('/');
    await openSystem(page);
    await expect(page.getByTestId('storage-summary')).toContainText('Cross-Origin Storage available');
});
