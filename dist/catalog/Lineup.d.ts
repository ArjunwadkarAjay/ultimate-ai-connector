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
/** The models a lineup offers from `tier` downwards. */
export declare function walkDown(lineup: TierLineup | undefined, tier: DeviceTier): string[];
/**
 * Candidate order for a device tier.
 *
 * - No family: the default lineup's model for this tier, then each lower tier's model.
 * - A family: the family lineup the same way, then the default lineup as a last resort (so a device
 *   too small for every model of that family still gets a working model; callers warn about it).
 * - A family the catalog has no lineup for: `familyModels` (that family's models, largest first).
 */
export declare function lineupCandidates(defaults: TierLineup, families: FamilyLineups | undefined, tier: DeviceTier, family?: string, familyModels?: string[]): LineupCandidates;
/** Names of the families a catalog offers (for error messages and UIs). */
export declare function familyNames(families: FamilyLineups | undefined): string[];
/** Problems with a lineup (unknown ids, ids that fail `accepts`, bad tier keys). */
export declare function validateLineup(lineup: unknown, where: string, accepts: (id: string) => string | undefined, requireAllTiers: boolean): string[];
