import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { ModelSearchSpec, ModelSpec } from './ModelRegistry.js';
import { PerformanceEstimate, PerformanceEstimator } from './PerformanceEstimator.js';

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

interface HubModel {
    id?: string;
    sha?: string;
    gated?: boolean | string;
    private?: boolean;
    downloads?: number;
    safetensors?: { parameters?: Record<string, number> };
    siblings?: Array<{ rfilename?: string; path?: string }>;
}

interface HubTreeEntry {
    type?: string;
    path?: string;
    size?: number;
    lfs?: { size?: number };
}

interface CachedResolution {
    expiresAt: number;
    resolution: HuggingFaceModelResolution;
}

export class HuggingFaceModelResolver {
    private readonly fetcher: typeof fetch;
    private readonly now: () => number;
    private readonly cacheTtlMs: number;
    private readonly maxCandidates: number;
    private readonly maxRetries: number;
    private readonly retryDelayMs: number;
    private readonly cache = new Map<string, CachedResolution>();

    constructor(options: HuggingFaceResolveOptions = {}) {
        this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
        this.now = options.now ?? Date.now;
        this.cacheTtlMs = options.cacheTtlMs ?? 60 * 60 * 1000;
        this.maxCandidates = options.maxCandidates ?? 10;
        this.maxRetries = options.maxRetries ?? 1;
        this.retryDelayMs = options.retryDelayMs ?? 500;
    }

    async resolveGguf(model: ModelSearchSpec, options: Pick<HuggingFaceResolveOptions, 'profile' | 'contextWindow'> = {}): Promise<HuggingFaceModelResolution> {
        const profile = options.profile;
        const cacheKey = [
            model.family,
            model.minParametersBillion,
            model.maxParametersBillion,
            model.maxModelSizeGB,
            model.quantizationBits,
            options.contextWindow ?? model.contextWindow,
            profile?.memoryGB ?? 'any-memory',
            profile?.vramGB ?? 'any-vram',
            profile?.capabilities.hasWebGPU ?? 'any-gpu',
        ].join(':');
        const cached = this.cache.get(cacheKey);

        try {
            const resolution = await this.findGgufModel(model, options);
            this.cache.set(cacheKey, { expiresAt: this.now() + this.cacheTtlMs, resolution });
            return resolution;
        } catch (error) {
            if (cached) {
                const contextWindow = Math.min(options.contextWindow ?? model.contextWindow, model.contextWindow);
                const performanceEstimate = profile
                    ? PerformanceEstimator.assess(cached.resolution.model, profile, contextWindow)
                    : cached.resolution.performanceEstimate;
                if (!performanceEstimate || performanceEstimate.canRun) {
                    return { ...cached.resolution, performanceEstimate, source: 'cache' };
                }
            }
            throw error;
        }
    }

    /**
     * Resolve a specific repository chosen by the user (e.g. "bartowski/Llama-3.2-3B-Instruct-GGUF")
     * to one GGUF file, pinned to the commit SHA. With `file` given, that file is used; otherwise the
     * best quantisation that fits the device is picked (Q4_K_M preferred, then nearest to 4-bit).
     */
    async resolveRepository(repo: string, options: RepositoryResolveOptions = {}): Promise<HuggingFaceModelResolution> {
        const base = (options.hubBaseUrl ?? 'https://huggingface.co').replace(/\/+$/, '');
        const info = await this.getJson<HubModel>(`${base}/api/models/${repo}/revision/${encodeURIComponent(options.revision ?? 'main')}`);
        if (info.private || isGated(info.gated)) {
            throw new Error(`${repo} is private or gated; download it yourself and pass a local path or URL instead`);
        }
        const sha = info.sha ?? options.revision ?? 'main';
        const tree = await this.getJson<HubTreeEntry[]>(`${base}/api/models/${repo}/tree/${encodeURIComponent(sha)}?recursive=true&expand=true`);
        const ggufs = tree.filter(entry => entry.type === 'file' && entry.path?.toLowerCase().endsWith('.gguf') && (entry.lfs?.size ?? entry.size))
            // Split models: only the first shard is loaded (llama.cpp finds the rest).
            .filter(entry => !/-(\d{5})-of-\d{5}\.gguf$/i.test(entry.path!) || /-00001-of-\d{5}\.gguf$/i.test(entry.path!))
            // Vision projectors and other side files are not standalone models.
            .filter(entry => !/mmproj|projector/i.test(entry.path!));
        if (ggufs.length === 0) throw new Error(`No GGUF files found in ${repo}@${sha}`);

        const wanted = options.file ? ggufs.find(entry => entry.path === options.file) : undefined;
        if (options.file && !wanted) throw new Error(`File "${options.file}" not found in ${repo}@${sha}`);

        const family = (options.family ?? repo.split('/')[1].split(/[-_.]/)[0]).toLowerCase();
        const toResolution = (entry: HubTreeEntry): HuggingFaceModelResolution & { rank: number } => {
            const file = entry.path!;
            const sizeBytes = (entry.lfs?.size ?? entry.size)!;
            const quantizationBits = getQuantizationBits(file) ?? 16;
            const parametersBillion = getParametersBillion(info, file) ?? Math.round((sizeBytes * 8 / quantizationBits / 1e9) * 10) / 10;
            const model: ModelSpec = {
                id: `${repo}/${file}`,
                name: repo,
                family,
                parametersBillion,
                quantizationBits,
                modelSizeGB: sizeBytes / 1e9,
                contextWindow: options.contextWindow ?? 4096,
            };
            const performanceEstimate = options.profile
                ? options.platform === 'node'
                    ? PerformanceEstimator.assessNode(model, options.profile, model.contextWindow)
                    : PerformanceEstimator.assess(model, options.profile, model.contextWindow)
                : undefined;
            return {
                repository: repo,
                revision: sha,
                file,
                url: `${base}/${repo}/resolve/${sha}/${encodeHubPath(file)}?download=true`,
                sizeBytes,
                downloads: info.downloads ?? 0,
                quantizationBits,
                model,
                performanceEstimate,
                source: 'hugging-face',
                rank: Math.abs(quantizationBits - 4) * 10 + getQuantizationVariantRank(file),
            };
        };

        let chosen;
        if (wanted) chosen = toResolution(wanted);
        else {
            const all = ggufs.map(toResolution).sort((a, b) => a.rank - b.rank || b.sizeBytes - a.sizeBytes);
            chosen = all.find(r => r.performanceEstimate?.canRun !== false)
                ?? [...all].sort((a, b) => a.sizeBytes - b.sizeBytes)[0];
        }
        const { rank: _rank, ...resolution } = chosen;
        return resolution;
    }

    private async findGgufModel(
        target: ModelSearchSpec,
        options: Pick<HuggingFaceResolveOptions, 'profile' | 'contextWindow'>
    ): Promise<HuggingFaceModelResolution> {
        const searchUrl = new URL('https://huggingface.co/api/models');
        searchUrl.searchParams.set('search', target.family);
        searchUrl.searchParams.set('sort', 'downloads');
        searchUrl.searchParams.set('direction', '-1');
        searchUrl.searchParams.set('limit', String(this.maxCandidates * 3));
        searchUrl.searchParams.set('full', 'true');

        const models = await this.getJson<HubModel[]>(searchUrl.toString());
        const candidates = models
            .filter((candidate): candidate is HubModel & { id: string; sha: string } =>
                Boolean(candidate.id && candidate.sha) &&
                !candidate.private &&
                !isGated(candidate.gated) &&
                matchesModelIntent(candidate, target) &&
                hasGgufSibling(candidate))
            .sort((left, right) => (right.downloads ?? 0) - (left.downloads ?? 0))
            .slice(0, this.maxCandidates);

        const matches: Array<HuggingFaceModelResolution & { quantizationDistance: number; variantRank: number }> = [];
        for (const candidate of candidates) {
            const treeUrl = `https://huggingface.co/api/models/${candidate.id}/tree/${encodeURIComponent(candidate.sha)}?recursive=true&expand=true`;
            const tree = await this.getJson<HubTreeEntry[]>(treeUrl);
            for (const entry of tree) {
                const file = entry.path;
                const sizeBytes = entry.lfs?.size ?? entry.size;
                if (entry.type !== 'file' || !file?.toLowerCase().endsWith('.gguf') || !sizeBytes) continue;

                const quantizationBits = getQuantizationBits(file);
                if (quantizationBits === undefined || Math.abs(quantizationBits - target.quantizationBits) > 2) continue;

                const modelSizeGB = sizeBytes / 1_000_000_000;
                if (modelSizeGB > target.maxModelSizeGB) continue;

                const parametersBillion = getParametersBillion(candidate, file);
                if (parametersBillion === undefined) continue;

                const resolvedModel: ModelSpec = {
                    id: `${target.family}-${parametersBillion}b`,
                    name: candidate.id,
                    family: target.family,
                    parametersBillion,
                    quantizationBits,
                    modelSizeGB,
                    contextWindow: Math.min(options.contextWindow ?? target.contextWindow, target.contextWindow),
                };
                const contextWindow = resolvedModel.contextWindow;
                const performanceEstimate = options.profile
                    ? PerformanceEstimator.assess(resolvedModel, options.profile, contextWindow)
                    : undefined;
                if (performanceEstimate && !performanceEstimate.canRun) continue;

                matches.push({
                    repository: candidate.id,
                    revision: candidate.sha,
                    file,
                    url: `https://huggingface.co/${candidate.id}/resolve/${candidate.sha}/${encodeHubPath(file)}?download=true`,
                    sizeBytes,
                    downloads: candidate.downloads ?? 0,
                    quantizationBits,
                    model: resolvedModel,
                    performanceEstimate,
                    source: 'hugging-face',
                    quantizationDistance: Math.abs(quantizationBits - target.quantizationBits),
                    variantRank: getQuantizationVariantRank(file),
                });
            }
        }

        matches.sort((left, right) =>
            left.quantizationDistance - right.quantizationDistance ||
            left.variantRank - right.variantRank ||
            right.downloads - left.downloads ||
            left.sizeBytes - right.sizeBytes
        );
        const best = matches[0];
        if (!best) {
            throw new Error(`No compatible public GGUF file found on Hugging Face for ${target.family}`);
        }
        const { quantizationDistance: _quantizationDistance, variantRank: _variantRank, ...resolution } = best;
        return resolution;
    }

    private async getJson<T>(url: string): Promise<T> {
        let lastError: Error | undefined;
        for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
            let response: Response;
            try {
                response = await this.fetcher(url, { headers: { Accept: 'application/json' } });
            } catch (error) {
                lastError = error instanceof Error ? error : new Error(String(error));
                if (attempt >= this.maxRetries) throw lastError;
                await delay(this.retryDelayMs);
                continue;
            }

            if (!response.ok) {
                lastError = new Error(`Hugging Face Hub request failed (${response.status})`);
                if (attempt >= this.maxRetries || (response.status !== 429 && response.status < 500)) {
                    throw lastError;
                }
                const retryAfter = Number(response.headers.get('retry-after'));
                const delayMs = Number.isFinite(retryAfter)
                    ? Math.min(Math.max(retryAfter * 1000, 0), 2000)
                    : this.retryDelayMs;
                await delay(delayMs);
                continue;
            }

            return await response.json() as T;
        }
        throw lastError ?? new Error('Hugging Face Hub request failed');
    }
}

function isGated(gated: HubModel['gated']): boolean {
    return gated === true || (typeof gated === 'string' && gated !== 'false');
}

function hasGgufSibling(model: HubModel): boolean {
    return model.siblings?.some(file => (file.rfilename ?? file.path ?? '').toLowerCase().endsWith('.gguf')) ?? false;
}

function matchesModelIntent(candidate: HubModel, target: ModelSearchSpec): boolean {
    const repository = candidate.id ?? '';
    const normalized = repository.toLowerCase().replace(/[_\s]/g, '-');
    const family = target.family.toLowerCase();
    const familyMatches = family === 'gemma4'
        ? /gemma[-.]?4/.test(normalized)
        : normalized.includes(family);
    if (!familyMatches) return false;

    const parametersBillion = getParametersBillion(candidate);
    return parametersBillion !== undefined &&
        parametersBillion >= target.minParametersBillion &&
        parametersBillion <= target.maxParametersBillion;
}

function getParametersBillion(candidate: HubModel, file = ''): number | undefined {
    const metadata = candidate.safetensors?.parameters;
    if (metadata) {
        const parameterCount = Math.max(0, ...Object.values(metadata));
        if (parameterCount > 0) return parameterCount / 1_000_000_000;
    }

    const normalized = `${candidate.id ?? ''} ${file}`.toLowerCase().replace(/[_\s]/g, '-');
    const billionMatch = normalized.match(/(?:^|[-.])(\d+(?:\.\d+)?)-?b(?:illion)?(?:[-_.]|$)/);
    if (billionMatch) return Number(billionMatch[1]);

    const millionMatch = normalized.match(/(?:^|[-.])(\d{2,4})-?m(?:illion)?(?:[-_.]|$)/);
    return millionMatch ? Number(millionMatch[1]) / 1000 : undefined;
}

function getQuantizationBits(file: string): number | undefined {
    const match = file.match(/(?:iq|q)([1-8])(?:[_\-.]|$)/i);
    return match ? Number(match[1]) : undefined;
}

function getQuantizationVariantRank(file: string): number {
    const normalized = file.toLowerCase();
    if (/(?:q|iq)[1-8]_k_m(?:[_.-]|$)/.test(normalized)) return 0;
    if (/(?:q|iq)[1-8]_k_s(?:[_.-]|$)/.test(normalized)) return 1;
    if (/(?:q|iq)[1-8]_k(?:[_.-]|$)/.test(normalized)) return 2;
    if (/(?:q|iq)[1-8]_0(?:[_.-]|$)/.test(normalized)) return 3;
    return 1;
}

function encodeHubPath(file: string): string {
    return file.split('/').map(encodeURIComponent).join('/');
}

function delay(milliseconds: number): Promise<void> {
    if (milliseconds <= 0) return Promise.resolve();
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}