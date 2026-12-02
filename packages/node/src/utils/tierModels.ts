import type { DeviceTier } from '@ultimate-ai-connector/core';

/** Parse "0=smollm2-360m-instruct,4=owner/repo" (used by TIER_MODELS and `--tier-models`). */
export function parseTierModels(value: string | undefined, label = 'TIER_MODELS'): Partial<Record<DeviceTier, string>> | undefined {
    if (!value) return undefined;
    const result: Partial<Record<DeviceTier, string>> = {};
    for (const entry of value.split(',').map(s => s.trim()).filter(Boolean)) {
        const at = entry.indexOf('=');
        const tier = Number(entry.slice(0, at));
        if (at < 1 || !Number.isInteger(tier) || tier < 0 || tier > 4) throw new Error(`${label}: "${entry}" must look like <tier 0-4>=<model>`);
        result[tier as DeviceTier] = entry.slice(at + 1).trim();
    }
    return result;
}
