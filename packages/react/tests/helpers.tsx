import { vi } from 'vitest';
import type { ReactNode } from 'react';
import {
    AbstractCapabilitiesDetector,
    AbstractInferenceEngine,
    AccountEngine,
    MemoryAccountStore,
    SmartModeEngine,
    type AccountCredential,
    type Engine,
    type GenerateResponse,
    type SmartEngineOptions,
} from '@ultimate-ai-connector/core';
import { AIProvider } from '../src/index.js';

export class FakeEngine extends AbstractInferenceEngine {
    static fail: Partial<Record<string, string>> = {};
    static replies: string[] = [];
    constructor(readonly type: Engine) {
        super();
    }
    initialize = vi.fn(async (options?: { onProgress?: (p: { progress: number; text: string }) => void }) => {
        const failure = FakeEngine.fail[this.type];
        if (failure) throw new Error(failure);
        options?.onProgress?.({ progress: 0.4, text: 'fetching' });
        this.initialized = true;
    });
    generate = vi.fn(async (text: string): Promise<GenerateResponse> => {
        const failure = FakeEngine.fail[`${this.type}:generate`];
        if (failure) throw new Error(failure);
        return { content: `${this.type}:${text}`, latency: 0, engine: this.type };
    });
    async * generateStream(text: string, options: { signal?: AbortSignal } = {}) {
        const chunks = FakeEngine.replies.length ? FakeEngine.replies : ['Hello', ' ', text];
        for (const chunk of chunks) {
            if (chunk === 'WAIT') {
                await new Promise<void>(resolve => options.signal?.addEventListener('abort', () => resolve()));
                continue;
            }
            if (chunk === 'THROW') throw new Error('stream broke');
            yield chunk;
        }
    }
    dispose = vi.fn(async () => undefined);
    clearCache = vi.fn(async () => undefined);
}

export const accountStore = { current: new MemoryAccountStore() };

export function makeEngine(options: Partial<Omit<SmartEngineOptions, 'capabilitiesDetector' | 'engineFactory'>> = {}) {
    const engineFactory = vi.fn((type: Engine) => (type === 'account'
        ? new AccountEngine({ host: { platform: 'browser', authorize: async () => new URLSearchParams() }, defaultStore: () => accountStore.current })
        : new FakeEngine(type)));
    const engine = new SmartModeEngine({
        logger: false,
        platform: 'browser',
        capabilitiesDetector: {
            getProfile: vi.fn().mockResolvedValue({ memoryGB: 8, logicalCores: 8, capabilities: { hasWebGPU: false, hasWasmSIMD: true, hasSharedArrayBuffer: true } }),
        } as unknown as AbstractCapabilitiesDetector,
        engineFactory,
        isModelCached: async () => false,
        ...options,
    });
    return { engine, engineFactory };
}

export function wrapper(engine: SmartModeEngine, consent = true) {
    return ({ children }: { children?: ReactNode }) => <AIProvider engine={engine} consent={consent}>{children}</AIProvider>;
}

/** An account provider that signs in as the next e-mail in `users`. */
export function testAccountProvider(users: string[]) {
    let n = 0;
    return {
        name: 'acme',
        displayName: 'Acme AI',
        homepage: '',
        runsIn: 'anywhere' as const,
        setup: { app: '', user: '' },
        defaultModel: 'm',
        signIn: async (): Promise<AccountCredential> => {
            const email = users[n++];
            return { provider: 'acme', kind: 'api-key', secret: email, account: { email }, savedAt: n };
        },
        createEngine: async (credential: AccountCredential) => new FakeEngine(`acct-${credential.secret}` as Engine),
    };
}

/** fetch for the local bridge: running, and paired when the code is 'good'. */
export function bridgeFetch(agents = [{ name: 'codex', displayName: 'Codex' }]) {
    return vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).endsWith('/health')) return new Response('ok');
        const code = (init?.headers as Record<string, string> | undefined)?.['X-Ultimate-AI-Connector-Pairing'];
        return code === 'good' ? new Response(JSON.stringify({ agents })) : new Response('no', { status: 401 });
    });
}
