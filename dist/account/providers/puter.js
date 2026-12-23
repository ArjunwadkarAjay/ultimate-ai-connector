import { AbstractInferenceEngine } from '../../engine.js';
import { ApiRequestError, openAIMessages } from '../../engines/HttpApiEngine.js';
import { AccountSetupError, SignInCancelledError, SignInRequiredError } from '../errors.js';
export const PUTER_SCRIPT_URL = 'https://js.puter.com/v2/';
function puterSdk() {
    return globalThis.puter;
}
/**
 * Providers that ship their own browser SDK: load it, let it sign the user in and keep the session,
 * and run requests through it. Same contract as the OAuth providers.
 */
export class SdkProvider {
    runsIn = 'browser';
    async load(host) {
        if (!host?.loadScript)
            throw new AccountSetupError(this.name, `${this.displayName} sign-in runs in a web page (it uses ${this.displayName}'s own sign-in window).`);
        await host.loadScript(this.scriptUrl);
    }
}
/**
 * Puter: users sign in with a Puter account, which pays for their AI use after a free allowance
 * ("user pays"). Puter.js keeps the session; this app never sees a key.
 */
export class PuterProvider extends SdkProvider {
    name = 'puter';
    displayName = 'Puter';
    homepage = 'https://docs.puter.com/user-pays-model/';
    defaultModel = '';
    setup = {
        app: 'Nothing to register. Puter.js is loaded from js.puter.com when the user signs in.',
        user: 'A Puter account (free to create). Usage beyond Puter\'s free allowance is paid by the user to Puter.',
    };
    scriptUrl = PUTER_SCRIPT_URL;
    async signIn(context) {
        await this.load(context.host);
        const puter = puterSdk();
        if (!puter)
            throw new AccountSetupError(this.name, 'Puter.js did not load.');
        try {
            await puter.auth.signIn();
        }
        catch (error) {
            const code = error?.error;
            if (code === 'auth_window_closed')
                throw new SignInCancelledError(this.displayName);
            if (code === 'popup_blocked')
                throw new AccountSetupError(this.name, 'The browser blocked Puter\'s sign-in window: call signIn() from a click or tap.');
            throw new Error(`Puter sign-in failed: ${error?.msg ?? error?.message ?? code ?? error}`);
        }
        const user = await puter.auth.getUser().catch(() => undefined);
        return {
            provider: this.name,
            kind: 'sdk-session',
            account: user ? { id: user.uuid, name: user.username, email: user.email } : undefined,
            savedAt: Date.now(),
        };
    }
    async signOut() {
        await puterSdk()?.auth.signOut();
    }
    async listModels() {
        const models = await puterSdk()?.ai.listModels?.() ?? [];
        return models.map(m => ({ id: m.id, name: m.name ?? m.id }));
    }
    async createEngine(_credential, config, host) {
        await this.load(host);
        const puter = puterSdk();
        // Puter.js keeps its own session; a saved sign-in from an earlier visit may have ended.
        if (!puter?.auth.isSignedIn())
            throw new SignInRequiredError(this.displayName);
        const engine = new PuterChatEngine(puter, config.model ?? (this.defaultModel || undefined));
        await engine.initialize();
        return engine;
    }
}
/** Text generation through Puter.js (`puter.ai.chat`), streamed. */
export class PuterChatEngine extends AbstractInferenceEngine {
    puter;
    model;
    constructor(puter, model) {
        super();
        this.puter = puter;
        this.model = model;
    }
    async initialize(_options) {
        this.initialized = true;
    }
    async generate(text, options = {}) {
        const start = Date.now();
        let content = '';
        for await (const chunk of this.generateStream(text, options))
            content += chunk;
        return { content, latency: Date.now() - start, engine: 'account' };
    }
    async *generateStream(text, options = {}) {
        const request = { stream: true, ...(this.model ? { model: this.model } : {}), ...(options.signal ? { signal: options.signal } : {}) };
        if (options.maxTokens && options.maxTokens > 0)
            request.max_tokens = options.maxTokens;
        if (options.temperature !== undefined)
            request.temperature = options.temperature;
        let stream;
        try {
            stream = await this.puter.ai.chat(openAIMessages(text, options), request);
        }
        catch (error) {
            throw puterError(error);
        }
        try {
            for await (const part of stream) {
                if (part?.type === 'error')
                    throw new ApiRequestError(`Puter AI error: ${part.message ?? 'unknown error'}`);
                if (typeof part?.text === 'string' && (part.type === undefined || part.type === 'text'))
                    yield part.text;
            }
        }
        catch (error) {
            throw error instanceof ApiRequestError ? error : puterError(error);
        }
    }
    async dispose() {
        this.initialized = false;
    }
    async clearCache() {
        return;
    }
}
function puterError(error) {
    if (error?.name === 'AbortError')
        return error;
    const e = error;
    const code = e?.code ?? e?.error;
    return new ApiRequestError(`Puter AI error${code ? ` (${code})` : ''}: ${e?.message ?? e?.msg ?? String(error)}`);
}
//# sourceMappingURL=puter.js.map