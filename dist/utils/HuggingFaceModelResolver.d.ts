import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { ModelSearchSpec, ModelSpec } from './ModelRegistry.js';
import { PerformanceEstimate } from './PerformanceEstimator.js';
export interface HuggingFaceModelResolution {
    repository: string;
    revision: string;
    file: string;
    url: string;
    sizeBytes: number;
    downloads: number;
    quantizationBits: number;
    model: ModelSpec;
    performanceEstimate?: PerformanceEstimate;
    source: 'hugging-face' | 'cache';
}
export interface HuggingFaceResolveOptions {
    profile?: DeviceProfile;
    contextWindow?: number;
    fetcher?: typeof fetch;
    now?: () => number;
    cacheTtlMs?: number;
    maxCandidates?: number;
    maxRetries?: number;
    retryDelayMs?: number;
}
export interface RepositoryResolveOptions {
    revision?: string;
    file?: string;
    profile?: DeviceProfile;
    platform?: 'browser' | 'node';
    contextWindow?: number;
    family?: string;
    hubBaseUrl?: string;
}
export declare class HuggingFaceModelResolver {
    private readonly fetcher;
    private readonly now;
    private readonly cacheTtlMs;
    private readonly maxCandidates;
    private readonly maxRetries;
    private readonly retryDelayMs;
    private readonly cache;
    constructor(options?: HuggingFaceResolveOptions);
    resolveGguf(model: ModelSearchSpec, options?: Pick<HuggingFaceResolveOptions, 'profile' | 'contextWindow'>): Promise<HuggingFaceModelResolution>;
    /**
     * Resolve a specific repository chosen by the user (e.g. "bartowski/Llama-3.2-3B-Instruct-GGUF")
     * to one GGUF file, pinned to the commit SHA. With `file` given, that file is used; otherwise the
     * best quantisation that fits the device is picked (Q4_K_M preferred, then nearest to 4-bit).
     */
    resolveRepository(repo: string, options?: RepositoryResolveOptions): Promise<HuggingFaceModelResolution>;
    private findGgufModel;
    private getJson;
}
