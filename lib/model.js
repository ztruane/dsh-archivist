/**
 * The numeric heart of the forgetting model (ADR-0013) and the Memory Profiles
 * (ADR-0014). Pure arithmetic: no I/O, no LLM.
 * @module ./model.ts
 */
export const PROFILE_NAMES = ['standard', 'light', 'long'];
export const PROFILE_CHOICES = [...PROFILE_NAMES, 'custom'];
export const DEFAULT_PROFILES = {
    standard: {
        sessionHalfLifeDays: 3,
        sessionCapDays: 90,
        topicHalfLifeDays: 7,
        topicCapDays: 365,
        catalogCap: 20,
        hotThreshold: 0.5,
        warmThreshold: 0.125,
        recentDays: 7,
        recallBudgetChars: 2400,
    },
    light: {
        sessionHalfLifeDays: 1,
        sessionCapDays: 14,
        topicHalfLifeDays: 3,
        topicCapDays: 60,
        catalogCap: 10,
        hotThreshold: 0.5,
        warmThreshold: 0.125,
        recentDays: 3,
        recallBudgetChars: 1200,
    },
    long: {
        sessionHalfLifeDays: 14,
        sessionCapDays: 365,
        topicHalfLifeDays: 30,
        topicCapDays: Number.POSITIVE_INFINITY,
        catalogCap: 40,
        hotThreshold: 0.5,
        warmThreshold: 0.125,
        recentDays: 14,
        recallBudgetChars: 4000,
    },
};
const DAY_MS = 86_400_000;
export function initialHalfLife(kind, profile) {
    return kind === 'session' ? profile.sessionHalfLifeDays : profile.topicHalfLifeDays;
}
export function capDays(kind, profile) {
    return kind === 'session' ? profile.sessionCapDays : profile.topicCapDays;
}
/** Strength = 2^(−Δt / S): full right after a Touch, halving every half-life. */
export function strength(state, now = Date.now()) {
    if (state.pinned)
        return 1;
    const elapsedDays = Math.max(0, now - state.last_touch) / DAY_MS;
    return Math.pow(2, -elapsedDays / Math.max(state.half_life_days, 1e-9));
}
export function tierOf(value, profile) {
    if (value >= profile.hotThreshold)
        return 'hot';
    if (value >= profile.warmThreshold)
        return 'warm';
    return 'cold';
}
/** Apply one Touch: stamp the time and double the half-life up to the cap (ADR-0013). */
export function applyTouch(state, kind, profile, now = Date.now()) {
    const cap = capDays(kind, profile);
    const grown = Math.min(state.half_life_days * 2, cap);
    return {
        last_touch: now,
        half_life_days: grown,
        touches: state.touches + 1,
        pinned: state.pinned,
    };
}
/** Fresh decay state for a newly created page (not yet touched). */
export function freshState(kind, profile, now = Date.now()) {
    return { last_touch: now, half_life_days: initialHalfLife(kind, profile), touches: 0, pinned: false };
}
/** Read decay fields out of a page's frontmatter, tolerating missing keys. */
export function stateFromMeta(meta, kind, profile) {
    const base = freshState(kind, profile);
    return {
        last_touch: typeof meta.last_touch === 'number' ? meta.last_touch : base.last_touch,
        half_life_days: typeof meta.half_life_days === 'number' ? meta.half_life_days : base.half_life_days,
        touches: typeof meta.touches === 'number' ? meta.touches : 0,
        pinned: meta.pinned === true,
    };
}
const CAP_KEYS = new Set(['sessionCapDays', 'topicCapDays']);
const THRESHOLD_KEYS = new Set(['hotThreshold', 'warmThreshold']);
/** Merge a user's custom numbers over a base profile; unknown keys are ignored. */
export function withOverrides(base, overrides) {
    if (!overrides)
        return base;
    const out = { ...base };
    for (const key of Object.keys(base)) {
        const value = overrides[key];
        if (typeof value !== 'number' || Number.isNaN(value))
            continue;
        if (CAP_KEYS.has(key)) {
            // Infinity is the documented "uncapped" value; 0 is its YAML/JSON-safe
            // spelling (schemastery maps Infinity to null before it reaches us).
            if (value > 0)
                out[key] = value;
            else if (value === 0)
                out[key] = Number.POSITIVE_INFINITY;
        }
        else if (THRESHOLD_KEYS.has(key)) {
            if (value >= 0 && value <= 1)
                out[key] = value;
        }
        else if (Number.isFinite(value) && value >= 0) {
            out[key] = value;
        }
    }
    const merged = out;
    if (merged.hotThreshold < merged.warmThreshold) {
        const hot = merged.hotThreshold;
        merged.hotThreshold = merged.warmThreshold;
        merged.warmThreshold = hot;
    }
    return merged;
}
