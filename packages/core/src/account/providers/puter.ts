import { AbstractInferenceEngine, type GenerateOptions, type GenerateResponse, type InitializeOptions } from '../../engine.js';
import { ApiRequestError, openAIMessages } from '../../engines/HttpApiEngine.js';
import { AccountSetupError, SignInCancelledError, SignInRequiredError } from '../errors.js';
import type { AccountConfig, AccountCredential, AccountProvider, SignInContext, SignInHost } from '../types.js';

export const PUTER_SCRIPT_URL = 'https://js.puter.com/v2/';

/** The parts of Puter.js used here. */
export interface PuterSdk {
    auth: {
        signIn(options?: { request_auth?: boolean }): Promise<unknown>;
        signOut(): Promise<void> | void;
        isSignedIn(): boolean;
        getUser(): Promise<{ uuid?: string; username?: string; email?: string }>;
    };
    ai: {
        chat(messages: Array<{ role: string; content: string }>, options?: Record<string, unknown>): Promise<any>;
        listModels?(): Promise<Array<{ id: string; name?: string }>>;
    };
}

function puterSdk(): PuterSdk | undefined {
    return (globalThis as { puter?: PuterSdk }).puter;
}

/**
 * Providers that ship their own browser SDK: load it, let it sign the user in and keep the session,
 * and run requests through it. Same contract as the OAuth providers.
 */
export abstract class SdkProvider implements AccountProvider {
    abstract readonly name: string;
    abstract readonly displayName: string;
    abstract readonly homepage: string;
    abstract readonly setup: AccountProvider['setup'];
    abstract readonly defaultModel: string;
    readonly runsIn = 'browser' as const;
    protected abstract readonly scriptUrl: string;

    protected async load(host?: SignInHost): Promise<void> {
        if (!host?.loadScript) throw new AccountSetupError(this.name, `${this.displayName} sign-in runs in a web page (it uses ${this.displayName}'s own sign-in window).`);
        await host.loadScript(this.scriptUrl);
    }

    abstract signIn(context: SignInContext): Promise<AccountCredential>;
    abstract createEngine(credential: AccountCredential, config: AccountConfig, host?: SignInHost): Promise<AbstractInferenceEngine>;
}

/**
 * Puter: users sign in with a Puter account, which pays for their AI use after a free allowance
 * ("user pays"). Puter.js keeps the session; this app never sees a key.
 */
export class PuterProvider extends SdkProvider {
    readonly name = 'puter';
    readonly displayName = 'Puter';
    readonly homepage = 'https://docs.puter.com/user-pays-model/';
    readonly defaultModel = '';
    readonly setup = {
        app: 'Nothing to register. Puter.js is loaded from js.puter.com when the user signs in.',
        user: 'A Puter account (free to create). Usage beyond Puter\'s free allowance is paid by the user to Puter.',
    };
    protected readonly scriptUrl = PUTER_SCRIPT_URL;

    async signIn(context: SignInContext): Promise<AccountCredential> {
        await this.load(context.host);
        const puter = puterSdk();
        if (!puter) throw new AccountSetupError(this.name, 'Puter.js did not load.');
        try {
            await puter.auth.signIn();
        } catch (error) {
            const code = (error as { error?: string })?.error;
            if (code === 'auth_window_closed') throw new SignInCancelledError(this.displayName);
            if (code === 'popup_blocked') throw new AccountSetupError(this.name, 'The browser blocked Puter\'s sign-in window: call signIn() from a click or tap.');
            throw new Error(`Puter sign-in failed: ${(error as { msg?: string })?.msg ?? (error as Error)?.message ?? code ?? error}`);
        }
        const user = await puter.auth.getUser().catch(() => undefined);
        return {
            provider: this.name,
            kind: 'sdk-session',
            account: user ? { id: user.uuid, name: user.username, email: user.email } : undefined,
            savedAt: Date.now(),
        };
    }

    async signOut(): Promise<void> {
        await puterSdk()?.auth.signOut();
    }

    async listModels(): Promise<Array<{ id: string; name: string }>> {
        const models = await puterSdk()?.ai.listModels?.() ?? [];
        return models.map(m => ({ id: m.id, name: m.name ?? m.id }));
    }

    async createEngine(_credential: AccountCredential, config: AccountConfig, host?: SignInHost): Promise<AbstractInferenceEngine> {
        await this.load(host);
        const puter = puterSdk();
        // Puter.js keeps its own session; a saved sign-in from an earlier visit may have ended.
        if (!puter?.auth.isSignedIn()) throw new SignInRequiredError(this.displayName);
        const engine = new PuterChatEngine(puter, config.model ?? (this.defaultModel || undefined));
        await engine.initialize();
        return engine;
    }
}

/** Text generation through Puter.js (`puter.ai.chat`), streamed. */
export class PuterChatEngine extends AbstractInferenceEngine {
    constructor(private readonly puter: PuterSdk, private readonly model?: string) {
        super();
    }

    async initialize(_options?: InitializeOptions): Promise<void> {
        this.initialized = true;
    }

    async generate(text: string, options: GenerateOptions = {}): Promise<GenerateResponse> {
        const start = Date.now();
        let content = '';
        for await (const chunk of this.generateStream(text, options)) content += chunk;
        return { content, latency: Date.now() - start, engine: 'account' };
    }

    async *generateStream(text: string, options: GenerateOptions = {}): AsyncGenerator<string, void, unknown> {
        const request: Record<string, unknown> = { stream: true, ...(this.model ? { model: this.model } : {}), ...(options.signal ? { signal: options.signal } : {}) };
        if (options.maxTokens && options.maxTokens > 0) request.max_tokens = options.maxTokens;
        if (options.temperature !== undefined) request.temperature = options.temperature;
        let stream: AsyncIterable<any>;
        try {
            stream = await this.puter.ai.chat(openAIMessages(text, options), request);
        } catch (error) {
            throw puterError(error);
        }
        try {
            for await (const part of stream) {
                if (part?.type === 'error') throw new ApiRequestError(`Puter AI error: ${part.message ?? 'unknown error'}`);
                if (typeof part?.text === 'string' && (part.type === undefined || part.type === 'text')) yield part.text;
            }
        } catch (error) {
            throw error instanceof ApiRequestError ? error : puterError(error);
        }
    }

    async dispose(): Promise<void> {
        this.initialized = false;
    }

    async clearCache(): Promise<void> {
        return;
    }
}

function puterError(error: unknown): Error {
    if ((error as { name?: string })?.name === 'AbortError') return error as Error;
    const e = error as { message?: string; msg?: string; code?: string; error?: string };
    const code = e?.code ?? e?.error;
    return new ApiRequestError(`Puter AI error${code ? ` (${code})` : ''}: ${e?.message ?? e?.msg ?? String(error)}`);
}
