import { SmartModeEngine, SmartEngineOptions, AbstractInferenceEngine, Engine, HttpApiEngine } from '@ultimate-ai-connector/core';
import { NodeCapabilitiesDetector } from './utils/NodeCapabilitiesDetector.js';
import { NodeNativeEngine } from './engines/NodeNativeEngine.js';
import { AcpClientEngine } from './engines/AcpClientEngine.js';
import { AccountNodeEngine } from './engines/AccountNodeEngine.js';

export type NodeEngineOptions = Omit<SmartEngineOptions, 'capabilitiesDetector' | 'engineFactory' | 'platform'> & {
    capabilitiesDetector?: SmartEngineOptions['capabilitiesDetector'];
};

export function createNodeEngine(type: Engine): AbstractInferenceEngine {
    switch (type) {
        case 'http-api':
            return new HttpApiEngine();
        case 'node-native':
            return new NodeNativeEngine();
        case 'acp':
            return new AcpClientEngine();
        case 'account':
            return new AccountNodeEngine();
        default:
            throw new Error(`Engine "${type}" is not available in Node.js. Use 'node-native', 'acp', 'account' or 'http-api'.`);
    }
}

/** transformers.js (ONNX Runtime for Node), imported the first time a speech/vision/image task runs. */
export const loadNodeTransformers = () => import('@huggingface/transformers');

/**
 * One engine for Node.js: text generation with llama.cpp, plus speech, vision, embeddings and
 * upscaling on the CPU. Detects container/host resources and picks a model per task that fits.
 */
export class NodeEngine extends SmartModeEngine {
    constructor(options: NodeEngineOptions = {}) {
        super({
            engineOverride: 'node-native',
            ...options,
            platform: 'node',
            capabilitiesDetector: options.capabilitiesDetector ?? new NodeCapabilitiesDetector(),
            engineFactory: createNodeEngine,
            transformers: options.transformers ?? loadNodeTransformers,
        });
    }
}
