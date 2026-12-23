const TIERS = [0, 1, 2, 3, 4];
/** The models a lineup offers from `tier` downwards. */
export function walkDown(lineup, tier) {
    const ids = [];
    for (let t = tier; t >= 0; t--) {
        const id = lineup?.[t];
        if (id && !ids.includes(id))
            ids.push(id);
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
export function lineupCandidates(defaults, families, tier, family, familyModels = []) {
    const key = family?.toLowerCase();
    if (!key)
        return { ids: walkDown(defaults, tier), familyIds: new Set() };
    const lineup = families?.[key];
    const own = lineup ? walkDown(lineup, tier) : familyModels;
    const familyIds = new Set(lineup ? Object.values(lineup).filter((id) => Boolean(id)) : familyModels);
    const ids = [...own];
    for (const id of walkDown(defaults, tier))
        if (!ids.includes(id))
            ids.push(id);
    return { ids, familyIds };
}
/** Names of the families a catalog offers (for error messages and UIs). */
export function familyNames(families) {
    return Object.keys(families ?? {}).sort();
}
/** Problems with a lineup (unknown ids, ids that fail `accepts`, bad tier keys). */
export function validateLineup(lineup, where, accepts, requireAllTiers) {
    const errors = [];
    if (!lineup || typeof lineup !== 'object' || Array.isArray(lineup)) {
        return [`${where} must be an object mapping tiers 0-4 to one model id${Array.isArray(lineup) ? ' (lists are no longer supported: keep one model per tier)' : ''}`];
    }
    for (const key of Object.keys(lineup)) {
        if (!TIERS.includes(Number(key)) || String(Number(key)) !== key)
            errors.push(`${where} has an unknown tier "${key}"`);
    }
    for (const tier of TIERS) {
        const id = lineup[String(tier)];
        if (id === undefined) {
            if (requireAllTiers)
                errors.push(`${where}.${tier} is missing (every tier needs one model id)`);
            continue;
        }
        if (typeof id !== 'string') {
            errors.push(`${where}.${tier} must be one model id${Array.isArray(id) ? ' (lists are no longer supported: keep one model per tier)' : ''}`);
            continue;
        }
        const problem = accepts(id);
        if (problem)
            errors.push(`${where}.${tier}: ${problem}`);
    }
    return errors;
}
//# sourceMappingURL=Lineup.js.map