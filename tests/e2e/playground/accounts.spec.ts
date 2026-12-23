import { spawn, ChildProcess } from 'child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { expect, Page, test } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '../../..');
const BRIDGE_BIN = path.join(REPO, 'packages/bridge/dist/bin.js');
const SIGNIN_AGENT = path.join(REPO, 'packages/bridge/tests/fixtures/signin-agent.mjs');
const hasBridge = existsSync(BRIDGE_BIN) && existsSync(SIGNIN_AGENT);

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };

async function chooseAccount(page: Page, provider: string) {
    await page.goto('/');
    await page.getByTestId('connection-account').click();
    await page.getByTestId('account-provider').selectOption(provider);
}

async function chat(page: Page, text: string) {
    const input = page.getByPlaceholder('Ask anything...');
    await input.fill(text);
    await input.press('Enter');
}

/** Record whether each window.open ran inside a click handler (window.event is set only while an event is dispatched), as Safari requires. */
async function watchPopupTiming(page: Page) {
    await page.addInitScript(() => {
        const open = window.open.bind(window);
        (window as any).__opens = [];
        window.open = (...args: Parameters<typeof window.open>) => {
            (window as any).__opens.push((window as any).event?.type ?? 'outside-event');
            return open(...args);
        };
    });
}

/** OpenRouter's consent page, approved at once, and its API. */
async function mockOpenRouter(page: Page) {
    await page.context().route('https://openrouter.ai/auth?**', route => route.fulfill({
        contentType: 'text/html',
        body: `<script>const u = new URL(location.href); location.replace(u.searchParams.get('callback_url') + '?code=e2e-code&state=' + u.searchParams.get('state'));</script>`,
    }));
    await page.context().route('https://openrouter.ai/api/v1/auth/keys', route => route.fulfill({ status: 200, headers: CORS, json: { key: 'sk-or-e2e', user_id: 'user_e2e' } }));
}

test.describe('sign-in window opens inside the click (Safari blocks it otherwise)', () => {
    test('from the sidebar', async ({ page }) => {
        await watchPopupTiming(page);
        await mockOpenRouter(page);
        await chooseAccount(page, 'openrouter');
        const popup = page.waitForEvent('popup');
        await page.getByTestId('connect-area').getByRole('button', { name: 'Continue with OpenRouter' }).click();
        await (await popup).waitForEvent('close');
        await expect(page.getByText(/Connected: account:openrouter/).first()).toBeVisible();
        expect(await page.evaluate(() => (window as any).__opens)).toEqual(['click']);
    });

    test('from the sign-in panel in the chat', async ({ page }) => {
        await watchPopupTiming(page);
        await mockOpenRouter(page);
        await page.goto('/');
        const popup = page.waitForEvent('popup');
        await page.getByTestId('chat-sign-in').getByRole('button', { name: /Continue with OpenRouter/ }).click();
        await (await popup).waitForEvent('close');
        await expect(page.getByTestId('chat-sign-in')).toHaveCount(0);
        expect(await page.evaluate(() => (window as any).__opens)).toEqual(['click']);
    });
});

test.describe('sign in with your account', () => {
    test('OpenRouter: one-click sign-in in a popup, then chats on the user\'s credits', async ({ page }) => {
        let exchanged: any;
        let auth = '';
        // OpenRouter's consent page, approved at once: it sends the popup back to the callback.
        await page.context().route('https://openrouter.ai/auth?**', route => route.fulfill({
            contentType: 'text/html',
            body: `<script>const u = new URL(location.href); location.replace(u.searchParams.get('callback_url') + '?code=e2e-code&state=' + u.searchParams.get('state'));</script>`,
        }));
        await page.context().route('https://openrouter.ai/api/v1/auth/keys', async route => {
            if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
            exchanged = route.request().postDataJSON();
            await route.fulfill({ status: 200, headers: CORS, json: { key: 'sk-or-e2e', user_id: 'user_e2e' } });
        });
        await page.context().route('https://openrouter.ai/api/v1/chat/completions', async route => {
            if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
            auth = route.request().headers()['authorization'];
            const sse = ['Paid ', 'by ', 'your credits'].map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
            await route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'text/event-stream' }, body: sse });
        });

        await chooseAccount(page, 'openrouter');
        await expect(page.getByTestId('account-setup')).toContainText('Nothing to register');
        const popup = page.waitForEvent('popup');
        await page.getByTestId('connect-area').getByRole('button', { name: 'Continue with OpenRouter' }).click();
        await (await popup).waitForEvent('close');
        await expect(page.getByText(/Connected: account:openrouter/).first()).toBeVisible();
        expect(exchanged).toMatchObject({ code: 'e2e-code', code_challenge_method: 'S256' });
        expect(exchanged.code_verifier.length).toBeGreaterThan(42);

        await chat(page, 'hi');
        await expect(page.getByText('Paid by your credits')).toBeVisible();
        expect(auth).toBe('Bearer sk-or-e2e');

        // Remembered on this device: a reload connects without a popup.
        await page.reload();
        await chooseAccount(page, 'openrouter');
        let popups = 0;
        page.on('popup', () => popups++);
        await page.getByTestId('connect-area').getByRole('button', { name: 'Continue with OpenRouter' }).click();
        await expect(page.getByText(/Connected: account:openrouter/).first()).toBeVisible();
        expect(popups).toBe(0);

        await page.getByTestId('account-sign-out').click();
        const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
        expect(stored).not.toContain('sk-or-e2e');
    });

    test('Puter: signs in with Puter.js and chats through it', async ({ page }) => {
        await page.context().route('https://js.puter.com/v2/', route => route.fulfill({
            contentType: 'application/javascript',
            body: `window.puter = {
                auth: {
                    signedIn: false,
                    async signIn() { this.signedIn = true; return {}; },
                    async signOut() { this.signedIn = false; },
                    isSignedIn() { return this.signedIn; },
                    async getUser() { return { uuid: 'p-1', username: 'ada' }; },
                },
                ai: {
                    async chat(messages, options) {
                        window.__puterCall = { messages, options };
                        return (async function* () { yield { type: 'text', text: 'Hello from ' }; yield { type: 'text', text: 'Puter' }; })();
                    },
                },
            };`,
        }));
        await chooseAccount(page, 'puter');
        await page.getByTestId('connect-area').getByRole('button', { name: 'Continue with Puter' }).click();
        await expect(page.getByText(/Connected: account:puter/).first()).toBeVisible();
        await chat(page, 'hi');
        await expect(page.getByText('Hello from Puter')).toBeVisible();
        const call = await page.evaluate(() => (window as any).__puterCall);
        expect(call.options).toMatchObject({ stream: true });
        expect(call.messages.at(-1)).toEqual({ role: 'user', content: 'hi' });
    });

    test.describe('ChatGPT through the bridge', () => {
        test.skip(!hasBridge, 'needs the bridge built: pnpm build:libs');
        let bridge: ChildProcess | undefined;
        test.afterEach(() => {
            bridge?.kill('SIGINT');
            bridge = undefined;
        });

        test('asks the bridge to sign in on the computer, then chats on the plan', async ({ page, baseURL }) => {
            const home = mkdtempSync(path.join(os.tmpdir(), 'bridge-home-'));
            mkdirSync(path.join(home, '.config', 'ultimate-ai-connector'), { recursive: true });
            writeFileSync(path.join(home, '.config', 'ultimate-ai-connector', 'agents.json'), JSON.stringify([{ name: 'chatgpt', displayName: 'ChatGPT (test)', command: process.execPath, args: [SIGNIN_AGENT] }]));
            let log = '';
            bridge = spawn(process.execPath, [BRIDGE_BIN, '--allow-origin', new URL(baseURL!).origin, '--port', '7462', '--pairing-code', 'E2E2-TEST', '--agents', 'chatgpt'], { env: { ...process.env, HOME: home, USERPROFILE: home } });
            bridge.stdout!.on('data', d => (log += d));
            bridge.stderr!.on('data', d => (log += d));
            await expect.poll(() => log, { timeout: 15_000 }).toContain('Pairing code: E2E2-TEST');

            await chooseAccount(page, 'chatgpt');
            await expect(page.getByTestId('account-bridge')).toContainText('npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge login chatgpt');
            await page.getByTestId('account-pairing').fill('E2E2-TEST');
            await page.getByTestId('account-bridge-url').fill('ws://127.0.0.1:7462');
            await page.getByTestId('connect-area').getByRole('button', { name: 'Continue with ChatGPT' }).click();
            await expect(page.getByText(/Connected: account:chatgpt/).first()).toBeVisible({ timeout: 20_000 });
            await expect(page.getByTestId('account-sign-out')).toHaveText('Sign out (plan-user@example.com)');
            await chat(page, 'hello plan');
            await expect(page.getByText(/plan says: .*hello plan/).first()).toBeVisible();
        });
    });
});
