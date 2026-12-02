import { SmartModeEngine, SmartEngineOptions, AbstractInferenceEngine, Engine, HttpApiEngine } from '@ultimate-ai-connector/core';
import { BrowserCapabilitiesDetector } from './utils/BrowserCapabilitiesDetector.js';
import { WebGPUEngine } from './engines/WebGPUEngine.js';
import { WASMEngine } from './engines/WASMEngine.js';
import { NativeEngine } from './engines/NativeEngine.js';
import { AcpBridgeEngine } from './engines/AcpBridgeEngine.js';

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
        default:
            throw new Error(`Engine "${type}" is not available through BrowserEngine. Use 'webgpu', 'wasm', 'native', 'http-api' or 'acp'.`);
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
        });
    }
}
