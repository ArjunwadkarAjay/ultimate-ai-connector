import type { DeviceTier } from '../utils/ModelRegistry.js';

/**
 * One model id per device tier (keys 0 = Micro … 4 = Power User). In a family lineup, tiers that are
 * left out use the nearest lower tier's model.
 */
export type TierLineup = Partial<Record<DeviceTier, string>>;

/** Named alternative lineups, e.g. `{ qwen: {...}, llama: {...} }`. */
export type FamilyLineups = Record<string, TierLineup>;

export interface LineupCandidates {
    /** Model ids to try, best first: the tier's model, then each lower tier's model. */
    ids: string[];
    /** Ids that belong to the requested family (empty when no family was requested). */
    familyIds: Set<string>;
}

const TIERS: DeviceTier[] = [0, 1, 2, 3, 4];

/** The models a lineup offers from `tier` downwards. */
export function walkDown(lineup: TierLineup | undefined, tier: DeviceTier): string[] {
    const ids: string[] = [];
    for (let t = tier; t >= 0; t--) {
        const id = lineup?.[t as DeviceTier];
        if (id && !ids.includes(id)) ids.push(id);
    }
    return ids;
}

/**
 * Candidate order for a device tier.
 *
 * - No family: the default lineup's model for this tier, then each lower tier's model.
 * - A family: the family lineup the same way, then the default lineup as a last resort (so a device
 *   too small for every model of that family still gets a working model; callers warn about it).
 * - A family the catalog has no lineup for: `familyModels` (that family's models, largest first).
 */
export function lineupCandidates(
    defaults: TierLineup,
    families: FamilyLineups | undefined,
    tier: DeviceTier,
    family?: string,
    familyModels: string[] = [],
): LineupCandidates {
    const key = family?.toLowerCase();
    if (!key) return { ids: walkDown(defaults, tier), familyIds: new Set() };
    const lineup = families?.[key];
    const own = lineup ? walkDown(lineup, tier) : familyModels;
    const familyIds = new Set(lineup ? Object.values(lineup).filter((id): id is string => Boolean(id)) : familyModels);
    const ids = [...own];
    for (const id of walkDown(defaults, tier)) if (!ids.includes(id)) ids.push(id);
    return { ids, familyIds };
}

/** Names of the families a catalog offers (for error messages and UIs). */
export function familyNames(families: FamilyLineups | undefined): string[] {
    return Object.keys(families ?? {}).sort();
}

/** Problems with a lineup (unknown ids, ids that fail `accepts`, bad tier keys). */
export function validateLineup(lineup: unknown, where: string, accepts: (id: string) => string | undefined, requireAllTiers: boolean): string[] {
    const errors: string[] = [];
    if (!lineup || typeof lineup !== 'object' || Array.isArray(lineup)) {
        return [`${where} must be an object mapping tiers 0-4 to one model id${Array.isArray(lineup) ? ' (lists are no longer supported: keep one model per tier)' : ''}`];
    }
    for (const key of Object.keys(lineup)) {
        if (!TIERS.includes(Number(key) as DeviceTier) || String(Number(key)) !== key) errors.push(`${where} has an unknown tier "${key}"`);
    }
    for (const tier of TIERS) {
        const id = (lineup as Record<string, unknown>)[String(tier)];
        if (id === undefined) {
            if (requireAllTiers) errors.push(`${where}.${tier} is missing (every tier needs one model id)`);
            continue;
        }
        if (typeof id !== 'string') {
            errors.push(`${where}.${tier} must be one model id${Array.isArray(id) ? ' (lists are no longer supported: keep one model per tier)' : ''}`);
            continue;
        }
        const problem = accepts(id);
        if (problem) errors.push(`${where}.${tier}: ${problem}`);
    }
    return errors;
}
