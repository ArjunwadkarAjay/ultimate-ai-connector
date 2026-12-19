import { expect, Page, test } from '@playwright/test';

// A first visit: no privacy choice yet.
test.use({ storageState: { cookies: [], origins: [] } });

/** Connect with a mocked OpenAI-compatible server, so a chat needs no model download. */
async function connect(page: Page) {
    // The chat controls list the server's models (GET /models).
    await page.route('https://llm.example.test/v1/models', route => route.fulfill({ json: { data: [{ id: 'test-model' }, { id: 'test-model-mini' }] } }));
    await page.route('https://llm.example.test/v1/chat/completions', async route => {
        const sse = ['Hello', ' from', ' the mock'].map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
        await route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' }, body: sse });
    });
    await page.goto('/');
    await page.getByTestId('connection-http-api').click();
    await page.getByTestId('byok-provider').selectOption('openai-compatible');
    await page.getByTestId('byok-base-url').fill('https://llm.example.test/v1');
    await page.getByTestId('byok-model').fill('test-model');
    await page.getByTestId('byok-key').fill('sk-test');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByText(/Connected: openai-compatible:test-model/).first()).toBeVisible();
}

async function send(page: Page, text: string) {
    const input = page.getByPlaceholder('Ask anything...');
    await input.fill(text);
    await input.press('Enter');
}

test.describe('empty screen', () => {
    test('changes with the selected connection', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByTestId('empty-device')).toBeVisible();
        for (const [connection, key] of [['http-api', 'http'], ['account', 'account'], ['acp', 'acp']] as const) {
            await page.getByTestId(`connection-${connection}`).click();
            await expect(page.getByTestId(`empty-${key}`)).toBeVisible();
        }
    });
});

test.describe('saved chats', () => {
    test('saves nothing until the user allows saved chats', async ({ page }) => {
        await connect(page);
        await page.getByRole('button', { name: 'Only necessary' }).click();
        await send(page, 'private question');
        await expect(page.getByText(/Generated in/)).toBeVisible();
        await page.getByTestId('history-toggle').click();
        await expect(page.getByText('Saved chats are off.', { exact: false })).toBeVisible();
        await expect(page.getByTestId('history-open')).toHaveCount(0);
    });

    test('saves a chat in this browser, reopens it after a reload, deletes and clears', async ({ page }) => {
        await connect(page);
        await page.getByRole('button', { name: 'Accept all' }).click();
        await send(page, 'first question');
        await expect(page.getByText('Hello from the mock')).toBeVisible();

        await expect(page.getByText(/Generated in/)).toBeVisible();
        // Saving to IndexedDB finishes just after the reply: wait until History lists it, so the reload cannot beat the save.
        await page.getByTestId('history-toggle').click();
        await expect(page.getByTestId('history-open')).toHaveCount(1);

        // Saved: reload, then open it from History (no connection needed to read it).
        await page.reload();
        await page.getByTestId('history-toggle').click();
        await expect(page.getByTestId('history-open')).toHaveCount(1);
        await page.getByTestId('history-open').click();
        await expect(page.getByText('first question').first()).toBeVisible();
        await expect(page.getByText('Hello from the mock')).toBeVisible();

        // A second chat is its own entry.
        await page.getByTestId('new-chat').click();
        await expect(page.getByText('Hello from the mock')).toHaveCount(0);
        await page.getByTestId('history-toggle').click();
        await expect(page.getByTestId('history-open')).toHaveCount(1);

        // Clear everything, with a confirmation.
        await page.getByTestId('history-clear').click();
        await page.getByTestId('history-clear-confirm').click();
        await expect(page.getByTestId('history-open')).toHaveCount(0);
    });
});

test.describe('sign-in panel in the chat', () => {
    test('connects the chat from the sign-in panel with an API key', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('uac:privacy', '{"preferences":true,"history":true,"decidedAt":1}'));
        // The chat controls list the server's models (GET /models).
        await page.route('https://llm.example.test/v1/models', route => route.fulfill({ json: { data: [{ id: 'test-model' }, { id: 'test-model-mini' }] } }));
        await page.route('https://llm.example.test/v1/chat/completions', async route => {
            // The form checks the key with one short request (not streamed), then the chat streams.
            if (!route.request().postDataJSON()?.stream) {
                return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, json: { choices: [{ message: { content: 'OK' } }] } });
            }
            const sse = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Hi from the panel' } }] })}\n\ndata: [DONE]\n\n`;
            await route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' }, body: sse });
        });
        await page.goto('/');
        const panel = page.getByTestId('chat-sign-in');
        await expect(panel.getByRole('heading', { name: 'Choose how to use AI' })).toBeVisible();
        await panel.getByRole('button', { name: /Use an API key/ }).click();
        await panel.getByLabel('Provider').selectOption('openai-compatible');
        await panel.getByLabel('API key').fill('sk-test');
        await panel.getByLabel('Server URL').fill('https://llm.example.test/v1');
        await panel.getByLabel('Model').fill('m');
        await panel.getByRole('button', { name: 'Connect' }).click();
        await expect(page.getByTestId('chat-sign-in')).toHaveCount(0);
        await expect(page.getByTestId('connection-http-api')).toHaveAttribute('aria-checked', 'true');
        await send(page, 'hello');
        await expect(page.getByText('Hi from the panel')).toBeVisible();
    });
});

test.describe('look and language', () => {
    test('remembers theme, dark mode and language, and translates the page', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'teal'); // teal by default
        await page.getByRole('button', { name: 'Accept all' }).click(); // preferences are saved only with consent
        await page.getByRole('radio', { name: 'Rose' }).click();
        await page.getByRole('radio', { name: 'Dark' }).click();
        await page.locator('#lang-select').selectOption('es');
        await expect(page.getByRole('tab', { name: /Asistente/ })).toBeVisible();
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'rose');
        await expect(page.locator('html')).toHaveClass(/dark/);
        await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    });
});
