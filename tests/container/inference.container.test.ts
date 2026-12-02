/**
 * End-to-end inference inside a 2GB / 2 CPU container: starts the example backend, waits for the
 * real model download + load, and checks a real chat completion. Needs network access to
 * huggingface.co, so it only runs when ULTIMATE_AI_CONNECTOR_E2E_INFERENCE=1 (CI nightly / manual).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { dockerAvailable, REPO_ROOT } from './docker.js';

const enabled = process.env.ULTIMATE_AI_CONNECTOR_E2E_INFERENCE === '1' && dockerAvailable();
const NAME = 'ultimate-ai-connector-inference-e2e';
const PORT = 3999;
// Smallest catalog model (~145MB) keeps the test fast while exercising the full stack.
const MODEL_URL = 'https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q8_0.gguf?download=true';

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs: number): Promise<T> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
        const value = await fn().catch(() => undefined);
        if (value !== undefined) return value;
        await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error(`Timed out after ${timeoutMs}ms`);
}

describe.skipIf(!enabled)('real inference in a 2GB container', () => {
    it('serves a chat completion from the example backend', async () => {
        spawnSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' });
        execFileSync('docker', [
            'run', '-d', '--name', NAME, '--memory=2g', '--memory-swap=2g', '--cpus=2',
            '-p', `${PORT}:3000`, '-v', `${REPO_ROOT}:${REPO_ROOT}:ro`, '-w', `${REPO_ROOT}/apps/nodejs-backend`,
            '-e', `MODEL_URL=${MODEL_URL}`, '-e', 'ULTIMATE_AI_CONNECTOR_CACHE_DIR=/tmp/models',
            process.env.ULTIMATE_AI_CONNECTOR_TEST_IMAGE ?? 'node:22-slim', 'node', 'dist/index.js',
        ]);
        try {
            const base = `http://127.0.0.1:${PORT}`;
            await waitFor(async () => ((await fetch(`${base}/healthz`)).ok ? true : undefined), 60_000);
            await waitFor(async () => {
                const ready = await (await fetch(`${base}/readyz`)).json();
                if (ready.status === 'failed') throw new Error(ready.error);
                return ready.status === 'ready' ? true : undefined;
            }, 10 * 60_000);

            const status = await (await fetch(`${base}/api/v1/status`)).json();
            expect(status.system.detectedMemoryGB).toBeCloseTo(2, 1);

            const chat = await (await fetch(`${base}/api/v1/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: 'Reply with one word: what colour is the sky?', maxTokens: 16, temperature: 0 }),
            })).json();
            expect(typeof chat.response).toBe('string');
            expect(chat.response.trim().length).toBeGreaterThan(0);
            expect(chat.engine).toBe('node-native');
        } catch (error) {
            console.error(execFileSync('docker', ['logs', NAME], { encoding: 'utf8' }));
            throw error;
        } finally {
            spawnSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' });
        }
    }, 15 * 60_000);
});
