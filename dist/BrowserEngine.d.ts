import { SmartModeEngine, SmartEngineOptions, AbstractInferenceEngine, Engine } from '@ultimate-ai-connector/core';
export type BrowserEngineOptions = Omit<SmartEngineOptions, 'capabilitiesDetector' | 'engineFactory' | 'platform'> & {
    capabilitiesDetector?: SmartEngineOptions['capabilitiesDetector'];
};
/** transformers.js, fetched as a separate chunk the first time a speech/vision/image task runs. */
export declare const loadBrowserTransformers: () => Promise<typeof import("@huggingface/transformers")>;
export declare function createBrowserEngine(type: Engine): AbstractInferenceEngine;
/**
 * One engine for the browser: text generation on WebGPU or WASM, and speech, vision, embeddings,
 * upscaling and image generation. Each task loads a model sized for this device on first use.
 */
export declare class BrowserEngine extends SmartModeEngine {
    constructor(options?: BrowserEngineOptions);
    /** Opens the sign-in window now, in the click, for providers that sign in through one (OpenRouter). */
    prepareSignIn(provider?: string): () => void;
}
