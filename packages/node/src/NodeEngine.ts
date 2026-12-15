import { SmartModeEngine, SmartEngineOptions, AbstractInferenceEngine, Engine, HttpApiEngine } from '@ultimate-ai-connector/core';
import { NodeCapabilitiesDetector } from './utils/NodeCapabilitiesDetector.js';
import { NodeNativeEngine } from './engines/NodeNativeEngine.js';
import { AcpClientEngine } from './engines/AcpClientEngine.js';
import { AccountNodeEngine } from './engines/AccountNodeEngine.js';
import fs from 'fs';
import { NodeModelStorage } from './utils/NodeModelStorage.js';
import { ModelDownloader } from './utils/ModelDownloader.js';
import type { DownloadRequest } from '@ultimate-ai-connector/core';

/** Is this model already on disk: the GGUF file NodeEngine would download, or the task model's folder? */
export function isCachedOnDisk(request: DownloadRequest, storage = new NodeModelStorage()): boolean {
    try {
        if (request.url && fs.existsSync(ModelDownloader.getCachePath(request.url, storage.modelsDir))) return true;
        return request.repo !== undefined && request.task !== 'text-generation' && storage.list().some(model => model.kind === 'task' && model.id === request.repo);
    } catch {
        return false;
    }
}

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
            isModelCached: options.isModelCached ?? (async request => isCachedOnDisk(request, new NodeModelStorage({ tasks: options.taskCacheDir }))),
        });
    }
}
