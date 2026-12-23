import { spawn, ChildProcess } from 'child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { expect, Page, test } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The bridge is a package of this repository: build it first (`pnpm build:libs`). */
const REPO = path.resolve(here, '../../..');
const BRIDGE_BIN = path.join(REPO, 'packages/bridge/dist/bin.js');
const ECHO_AGENT = path.join(REPO, 'packages/bridge/tests/fixtures/echo-agent.mjs');
const hasBridge = existsSync(BRIDGE_BIN) && existsSync(ECHO_AGENT);

/** The sidebar shows the four connections at once; picking one shows only its settings. */
async function chooseBackend(page: Page, connection: 'http-api' | 'acp') {
    await page.goto('/');
    await page.getByTestId(`connection-${connection}`).click();
    await expect(page.getByTestId(`connection-${connection}`)).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('device-settings')).toHaveCount(0);
}

async function chat(page: Page, text: string) {
    const input = page.getByPlaceholder('Ask anything...');
    await input.fill(text);
    await input.press('Enter');
}

test.describe('bring your own key', () => {
    test('streams from an OpenAI-compatible server with the user\'s key, which is sent only there and never saved', async ({ page }) => {
        let seen: { auth?: string; body?: any } = {};
        // The chat controls list the server's models (GET /models).
        await page.route('https://llm.example.test/v1/models', route => route.fulfill({ json: { data: [{ id: 'test-model' }, { id: 'test-model-mini' }] } }));
        await page.route('https://llm.example.test/v1/chat/completions', async route => {
            seen = { auth: route.request().headers()['authorization'], body: route.request().postDataJSON() };
            const sse = ['Hello', ' from', ' your key'].map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
            await route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' }, body: sse });
        });
        await chooseBackend(page, 'http-api');
        await page.getByTestId('byok-provider').selectOption('openai-compatible');
        await page.getByTestId('byok-base-url').fill('https://llm.example.test/v1');
        await page.getByTestId('byok-model').fill('test-model');
        await page.getByTestId('byok-key').fill('sk-user-123');
        await page.getByRole('button', { name: 'Connect', exact: true }).click();
        await expect(page.getByText(/Connected: openai-compatible:test-model/).first()).toBeVisible();
        await chat(page, 'hi');
        await expect(page.getByText('Hello from your key')).toBeVisible();
        expect(seen.auth).toBe('Bearer sk-user-123');
        expect(seen.body).toMatchObject({ model: 'test-model', stream: true });
        const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
        expect(stored).not.toContain('sk-user-123'); // not remembered unless the user ticks the box
    });

    test('explains a provider that blocks browser requests', async ({ page }) => {
        await page.route('https://blocked.example.test/**', route => route.abort('failed'));
        await chooseBackend(page, 'http-api');
        await page.getByTestId('byok-provider').selectOption('openai-compatible');
        await page.getByTestId('byok-base-url').fill('https://blocked.example.test/v1');
        await page.getByTestId('byok-model').fill('m');
        await page.getByRole('button', { name: 'Connect', exact: true }).click();
        await chat(page, 'hi');
        await expect(page.getByText(/Some providers do not accept requests from browsers \(CORS\)/).first()).toBeVisible();
    });
});

test.describe('your local agent through the bridge', () => {
    test.skip(!hasBridge, 'needs the bridge built: pnpm build:libs');
    let bridge: ChildProcess | undefined;
    let log = '';

    async function startBridge(allowOrigin: string, port: number) {
        const home = mkdtempSync(path.join(os.tmpdir(), 'bridge-home-'));
        mkdirSync(path.join(home, '.config', 'ultimate-ai-connector'), { recursive: true });
        writeFileSync(path.join(home, '.config', 'ultimate-ai-connector', 'agents.json'), JSON.stringify([{ name: 'echo', displayName: 'Echo agent', command: process.execPath, args: [ECHO_AGENT] }]));
        log = '';
        bridge = spawn(process.execPath, [BRIDGE_BIN, '--allow-origin', allowOrigin, '--port', String(port), '--pairing-code', 'E2E1-TEST', '--agents', 'echo'], { env: { ...process.env, HOME: home, USERPROFILE: home } });
        bridge.stdout!.on('data', d => (log += d));
        bridge.stderr!.on('data', d => (log += d));
        await expect.poll(() => log, { timeout: 15_000 }).toContain('Pairing code: E2E1-TEST');
    }

    test.afterEach(async () => {
        bridge?.kill('SIGINT');
        bridge = undefined;
    });

    test('pairs, lists the agent, and chats with it from the page', async ({ page, baseURL }) => {
        await startBridge(new URL(baseURL!).origin, 7459);
        await chooseBackend(page, 'acp');
        await expect(page.getByTestId('bridge-command')).toHaveText(`npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge --allow-origin ${new URL(baseURL!).origin}`);
        await page.getByTestId('bridge-url').fill('ws://127.0.0.1:7459');
        await page.getByTestId('bridge-pairing').fill('e2e1-test');
        await page.getByTestId('bridge-check').click();
        await expect(page.getByTestId('bridge-status')).toHaveText('Connected to the bridge: 1 agent(s) available.');
        await expect(page.getByTestId('bridge-agent')).toHaveValue('echo');
        await page.getByRole('button', { name: 'Connect', exact: true }).click();
        await expect(page.getByText(/Connected: agent:echo/).first()).toBeVisible();
        await chat(page, 'hello from the page');
        await expect(page.getByText(/echo: .*hello from the page/).first()).toBeVisible();
        expect(log).toMatch(/started Echo agent in .*ultimate-ai-connector-bridge-/);
    });

    test('refuses sites the bridge was not started for', async ({ page }) => {
        await startBridge('https://some-other-app.example', 7460);
        await chooseBackend(page, 'acp');
        await page.getByTestId('bridge-url').fill('ws://127.0.0.1:7460');
        await page.getByTestId('bridge-pairing').fill('E2E1-TEST');
        await page.getByTestId('bridge-check').click();
        // The bridge stays invisible to other sites, so the page can only list the possible reasons.
        await expect(page.getByTestId('bridge-status')).toContainText('it was started for a different site');
    });

    test('asks for the right pairing code', async ({ page, baseURL }) => {
        await startBridge(new URL(baseURL!).origin, 7461);
        await chooseBackend(page, 'acp');
        await page.getByTestId('bridge-url').fill('ws://127.0.0.1:7461');
        await page.getByTestId('bridge-pairing').fill('WRONG-CODE');
        await page.getByTestId('bridge-check').click();
        await expect(page.getByTestId('bridge-status')).toHaveText('The pairing code was not accepted.');
    });
});
