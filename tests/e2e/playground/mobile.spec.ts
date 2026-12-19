import { expect, test } from '@playwright/test';

/** Phones: the page fits the screen, every tab is reachable, and the chat starts at its top. */
test.use({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, storageState: { cookies: [], origins: [] } });

const pageWidth = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth);

test('the playground fits a phone screen, with every tab in the header and the chat at its top', async ({ page }) => {
    await page.route('https://llm.example.test/v1/models', route => route.fulfill({ json: { data: [{ id: 'test-model' }] } }));
    await page.route('https://llm.example.test/v1/chat/completions', async route => {
        // The form checks the key with one short request (not streamed), then the chat streams.
        if (!route.request().postDataJSON()?.stream) return route.fulfill({ json: { choices: [{ message: { content: 'OK' } }] } });
        const reply = '**Paris**\n\n- On the Seine\n\n```js\nconsole.log("a long line of code that must scroll inside its own block, never the page")\n```';
        await route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n` });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Only necessary' }).click();

    // The empty chat starts at its top: the title is on screen, not scrolled away.
    await expect(page.getByTestId('empty-device').getByRole('heading').first()).toBeInViewport();
    expect(await pageWidth(page)).toBe(375);

    // Every tab fits in the header (language and theme moved to the menu).
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(6);
    for (let i = 0; i < 6; i++) await expect(tabs.nth(i)).toBeInViewport();
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.locator('#menu-lang-select')).toBeVisible();
    await page.getByRole('button', { name: 'Close menu' }).click();

    // A reply with a long code line: the user's message stays on screen and the page does not widen.
    const panel = page.getByTestId('chat-sign-in');
    await panel.getByRole('button', { name: /Use an API key/ }).click();
    await panel.getByLabel('Provider').selectOption('openai-compatible');
    await panel.getByLabel('API key').fill('sk-test');
    await panel.getByLabel('Server URL').fill('https://llm.example.test/v1');
    await panel.getByLabel('Model').fill('test-model');
    await panel.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByTestId('chat-sign-in')).toHaveCount(0);
    const input = page.getByPlaceholder('Ask anything...');
    await input.fill('Capital of France?');
    await input.press('Enter');
    await expect(page.getByText('On the Seine')).toBeVisible();
    await expect(page.getByText('Capital of France?', { exact: true }).last()).toBeInViewport(); // the message (the first is the chat's title)
    expect(await pageWidth(page)).toBe(375);

    for (let i = 1; i < 6; i++) {
        await tabs.nth(i).click();
        await page.waitForTimeout(300);
        expect(await pageWidth(page), `tab ${i}`).toBe(375);
    }
});
