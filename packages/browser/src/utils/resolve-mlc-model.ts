import type { ResolvedWebGPUModel } from '@ultimate-ai-connector/core';
import type { ModelSearchSpec } from '@ultimate-ai-connector/core';
import type { ModelRecord } from '@mlc-ai/web-llm';

export interface MlcModelSelection {
    model: ResolvedWebGPUModel;
    record: ModelRecord;
}

export function resolveMlcModel(
    records: readonly ModelRecord[],
    modelSearch: ModelSearchSpec,
    memoryBudgetGB: number,
    webgpuFeatures?: string[],
    bufferSizeBytes?: number,
): MlcModelSelection | null {
    const candidates = records
        .map(record => toCandidate(record, modelSearch))
        .filter((candidate): candidate is MlcCandidate => candidate !== null)
        .filter(candidate => candidate.parametersBillion >= modelSearch.minParametersBillion)
        .filter(candidate => candidate.parametersBillion <= modelSearch.maxParametersBillion)
        .filter(candidate => Math.abs(candidate.quantizationBits - modelSearch.quantizationBits) <= 2)
        .filter(candidate => !candidate.record.vram_required_MB || candidate.record.vram_required_MB <= memoryBudgetGB * 1024)
        .filter(candidate => !candidate.record.buffer_size_required_bytes || !bufferSizeBytes ||
            candidate.record.buffer_size_required_bytes <= bufferSizeBytes)
        .filter(candidate => !candidate.record.required_features?.some((feature: string) =>
            !webgpuFeatures?.includes(feature)))
        .map(candidate => {
            const contextWindow = Math.min(modelSearch.contextWindow, candidate.contextWindow);
            return {
                ...candidate,
                contextWindow,
                model: {
                    id: candidate.record.model_id,
                    name: candidate.record.model_id,
                    family: modelSearch.family,
                    parametersBillion: candidate.parametersBillion,
                    quantizationBits: candidate.quantizationBits,
                    modelSizeGB: candidate.parametersBillion * candidate.quantizationBits / 8,
                    contextWindow,
                    modelUrl: candidate.record.model,
                    modelId: candidate.record.model_id,
                },
            };
        })
        .sort((left, right) =>
            Math.abs(left.quantizationBits - modelSearch.quantizationBits) - Math.abs(right.quantizationBits - modelSearch.quantizationBits) ||
            right.parametersBillion - left.parametersBillion ||
            (left.record.vram_required_MB ?? Number.POSITIVE_INFINITY) - (right.record.vram_required_MB ?? Number.POSITIVE_INFINITY)
        );

    const best = candidates[0];
    return best ? { model: best.model, record: best.record } : null;
}

interface MlcCandidate {
    record: ModelRecord;
    parametersBillion: number;
    quantizationBits: number;
    contextWindow: number;
}

function toCandidate(record: ModelRecord, modelSearch: ModelSearchSpec): MlcCandidate | null {
    const modelId = record.model_id.toLowerCase().replace(/[_\s]/g, '-');
    const family = modelSearch.family.toLowerCase();
    const familyMatches = family === 'gemma4'
        ? /gemma[-.]?4/.test(modelId)
        : modelId.includes(family);
    if (!familyMatches) return null;

    const parameterMatch = modelId.match(/(?:^|[-.])(\d+(?:\.\d+)?)(b|m)(?:[-_.]|$)/);
    if (!parameterMatch) return null;
    const parametersBillion = Number(parameterMatch[1]) / (parameterMatch[2] === 'm' ? 1000 : 1);

    const quantizationMatch = modelId.match(/q([1-8])f\d/i);
    if (!quantizationMatch) return null;

    return {
        record,
        parametersBillion,
        quantizationBits: Number(quantizationMatch[1]),
        contextWindow: Number(record.overrides?.context_window_size) || modelSearch.contextWindow,
    };
}
