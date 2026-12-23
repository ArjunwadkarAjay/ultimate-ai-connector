import { SmartModeEngine, SmartEngineOptions, AbstractInferenceEngine, Engine } from '@ultimate-ai-connector/core';
import { NodeModelStorage } from './utils/NodeModelStorage.js';
import type { DownloadRequest } from '@ultimate-ai-connector/core';
/** Is this model already on disk: the GGUF file NodeEngine would download, or the task model's folder? */
export declare function isCachedOnDisk(request: DownloadRequest, storage?: NodeModelStorage): boolean;
export type NodeEngineOptions = Omit<SmartEngineOptions, 'capabilitiesDetector' | 'engineFactory' | 'platform'> & {
    capabilitiesDetector?: SmartEngineOptions['capabilitiesDetector'];
};
export declare function createNodeEngine(type: Engine): AbstractInferenceEngine;
/** transformers.js (ONNX Runtime for Node), imported the first time a speech/vision/image task runs. */
export declare const loadNodeTransformers: () => Promise<typeof import("@huggingface/transformers")>;
/**
 * One engine for Node.js: text generation with llama.cpp, plus speech, vision, embeddings and
 * upscaling on the CPU. Detects container/host resources and picks a model per task that fits.
 */
export declare class NodeEngine extends SmartModeEngine {
    constructor(options?: NodeEngineOptions);
}
