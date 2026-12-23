import type { DeviceTier } from '@ultimate-ai-connector/core';
/** Parse "0=smollm2-360m-instruct,4=owner/repo" (used by TIER_MODELS and `--tier-models`). */
export declare function parseTierModels(value: string | undefined, label?: string): Partial<Record<DeviceTier, string>> | undefined;
