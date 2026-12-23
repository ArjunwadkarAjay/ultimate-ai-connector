import type { ResolvedWebGPUModel } from '@ultimate-ai-connector/core';
import type { ModelSearchSpec } from '@ultimate-ai-connector/core';
import type { ModelRecord } from '@mlc-ai/web-llm';
export interface MlcModelSelection {
    model: ResolvedWebGPUModel;
    record: ModelRecord;
}
export declare function resolveMlcModel(records: readonly ModelRecord[], modelSearch: ModelSearchSpec, memoryBudgetGB: number, webgpuFeatures?: string[], bufferSizeBytes?: number): MlcModelSelection | null;
