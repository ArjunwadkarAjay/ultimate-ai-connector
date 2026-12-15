import { SmartModeEngine, SmartEngineOptions, AbstractInferenceEngine, Engine, HttpApiEngine, OAuthPkceProvider, getAccountProvider } from '@ultimate-ai-connector/core';
import { BrowserCapabilitiesDetector } from './utils/BrowserCapabilitiesDetector.js';
import { WebGPUEngine } from './engines/WebGPUEngine.js';
import { WASMEngine } from './engines/WASMEngine.js';
import { NativeEngine } from './engines/NativeEngine.js';
import { AcpBridgeEngine } from './engines/AcpBridgeEngine.js';
import { AccountBrowserEngine, handleSignInCallback, LocalStorageAccountStore, reserveSignInWindow } from './engines/AccountBrowserEngine.js';

/** "Always allow model downloads on this site", kept in localStorage when there is one. */
function defaultConsentStore() {
    try {
        return globalThis.localStorage ? new LocalStorageAccountStore(globalThis.localStorage, 'uac:consent:') : undefined;
    } catch {
        return undefined; // localStorage blocked (sandboxed iframe, privacy settings)
    }
}

export type BrowserEngineOptions = Omit<SmartEngineOptions, 'capabilitiesDetector' | 'engineFactory' | 'platform'> & {
    capabilitiesDetector?: SmartEngineOptions['capabilitiesDetector'];
};

/** transformers.js, fetched as a separate chunk the first time a speech/vision/image task runs. */
export const loadBrowserTransformers = () => import('@huggingface/transformers');

export function createBrowserEngine(type: Engine): AbstractInferenceEngine {
    switch (type) {
        case 'webgpu':
            return new WebGPUEngine();
        case 'wasm':
            return new WASMEngine();
        case 'native':
            return new NativeEngine();
        case 'http-api':
            return new HttpApiEngine();
        case 'acp':
            return new AcpBridgeEngine();
        case 'account':
            return new AccountBrowserEngine();
        default:
            throw new Error(`Engine "${type}" is not available through BrowserEngine. Use 'webgpu', 'wasm', 'native', 'http-api', 'acp' or 'account'.`);
    }
}

/**
 * One engine for the browser: text generation on WebGPU or WASM, and speech, vision, embeddings,
 * upscaling and image generation. Each task loads a model sized for this device on first use.
 */
export class BrowserEngine extends SmartModeEngine {
    constructor(options: BrowserEngineOptions = {}) {
        super({
            ...options,
            platform: 'browser',
            capabilitiesDetector: options.capabilitiesDetector ?? new BrowserCapabilitiesDetector(),
            engineFactory: createBrowserEngine,
            transformers: options.transformers ?? loadBrowserTransformers,
            consentStore: options.consentStore ?? defaultConsentStore(),
        });
        // A sign-in popup that came back to this page hands its answer to the page that opened it.
        if (options.forceEngine === 'account' || options.account) handleSignInCallback();
    }

    /** Opens the sign-in window now, in the click, for providers that sign in through one (OpenRouter). */
    override prepareSignIn(provider?: string): () => void {
        const source = this.getSource();
        const name = provider ?? (source.kind === 'account' ? source.provider : undefined);
        const chosen = name ? getAccountProvider(name) : undefined;
        return chosen instanceof OAuthPkceProvider ? reserveSignInWindow() : () => undefined;
    }
}
