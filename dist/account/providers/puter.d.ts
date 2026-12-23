import { AbstractInferenceEngine, type GenerateOptions, type GenerateResponse, type InitializeOptions } from '../../engine.js';
import type { AccountConfig, AccountCredential, AccountProvider, SignInContext, SignInHost } from '../types.js';
export declare const PUTER_SCRIPT_URL = "https://js.puter.com/v2/";
/** The parts of Puter.js used here. */
export interface PuterSdk {
    auth: {
        signIn(options?: {
            request_auth?: boolean;
        }): Promise<unknown>;
        signOut(): Promise<void> | void;
        isSignedIn(): boolean;
        getUser(): Promise<{
            uuid?: string;
            username?: string;
            email?: string;
        }>;
    };
    ai: {
        chat(messages: Array<{
            role: string;
            content: string;
        }>, options?: Record<string, unknown>): Promise<any>;
        listModels?(): Promise<Array<{
            id: string;
            name?: string;
        }>>;
    };
}
/**
 * Providers that ship their own browser SDK: load it, let it sign the user in and keep the session,
 * and run requests through it. Same contract as the OAuth providers.
 */
export declare abstract class SdkProvider implements AccountProvider {
    abstract readonly name: string;
    abstract readonly displayName: string;
    abstract readonly homepage: string;
    abstract readonly setup: AccountProvider['setup'];
    abstract readonly defaultModel: string;
    readonly runsIn: "browser";
    protected abstract readonly scriptUrl: string;
    protected load(host?: SignInHost): Promise<void>;
    abstract signIn(context: SignInContext): Promise<AccountCredential>;
    abstract createEngine(credential: AccountCredential, config: AccountConfig, host?: SignInHost): Promise<AbstractInferenceEngine>;
}
/**
 * Puter: users sign in with a Puter account, which pays for their AI use after a free allowance
 * ("user pays"). Puter.js keeps the session; this app never sees a key.
 */
export declare class PuterProvider extends SdkProvider {
    readonly name = "puter";
    readonly displayName = "Puter";
    readonly homepage = "https://docs.puter.com/user-pays-model/";
    readonly defaultModel = "";
    readonly setup: {
        app: string;
        user: string;
    };
    protected readonly scriptUrl = "https://js.puter.com/v2/";
    signIn(context: SignInContext): Promise<AccountCredential>;
    signOut(): Promise<void>;
    listModels(): Promise<Array<{
        id: string;
        name: string;
    }>>;
    createEngine(_credential: AccountCredential, config: AccountConfig, host?: SignInHost): Promise<AbstractInferenceEngine>;
}
/** Text generation through Puter.js (`puter.ai.chat`), streamed. */
export declare class PuterChatEngine extends AbstractInferenceEngine {
    private readonly puter;
    private readonly model?;
    constructor(puter: PuterSdk, model?: string | undefined);
    initialize(_options?: InitializeOptions): Promise<void>;
    generate(text: string, options?: GenerateOptions): Promise<GenerateResponse>;
    generateStream(text: string, options?: GenerateOptions): AsyncGenerator<string, void, unknown>;
    dispose(): Promise<void>;
    clearCache(): Promise<void>;
}
