/**
 * The numeric heart of the forgetting model (ADR-0013) and the Memory Profiles
 * (ADR-0014). Pure arithmetic: no I/O, no LLM.
 * @module ./model.ts
 */

export type Tier = 'hot' | 'warm' | 'cold'

/** Numeric knobs a Memory Profile may change. Numbers only — never behaviour. */
export interface ProfileNumbers {
  /** Initial half-life in days for Session Records. */
  sessionHalfLifeDays: number
  /** Half-life cap in days for Session Records. */
  sessionCapDays: number
  /** Initial half-life in days for Topic Pages. */
  topicHalfLifeDays: number
  /** Half-life cap in days for Topic Pages (Infinity = uncapped). */
  topicCapDays: number
  /** Maximum number of entries in the Standing Catalog. */
  catalogCap: number
  /** Strength at or above which a memory is hot. */
  hotThreshold: number
  /** Strength at or above which a memory is warm. */
  warmThreshold: number
  /** Recent-days window of Daily Digests always shown in the Standing Catalog. */
  recentDays: number
  /** Upper bound on characters of Memory Cards the Router may inject per turn. */
  recallBudgetChars: number
}

export type ProfileName = 'standard' | 'light' | 'long'

/** The three presets plus the custom-numbers profile. */
export type ProfileChoice = ProfileName | 'custom'

export const PROFILE_NAMES: ProfileName[] = ['standard', 'light', 'long']

export const PROFILE_CHOICES: ProfileChoice[] = [...PROFILE_NAMES, 'custom']

export const DEFAULT_PROFILES: Record<ProfileName, ProfileNumbers> = {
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
}

/** Resolved settings for one workspace (a profile, possibly with a custom override). */
export interface ResolvedProfile {
  name: ProfileName | 'custom'
  numbers: ProfileNumbers
  /** Provider route for the compiler; empty = follow the session's own model. */
  compileProvider: string
  compileModel: string
}

/** Kind of decaying memory; decides which half-life a page starts with. */
export type MemoryKind = 'session' | 'topic'

/** Decay state persisted in a page's frontmatter. */
export interface DecayState {
  /** Epoch ms of the last Touch. */
  last_touch: number
  /** Current half-life in days. */
  half_life_days: number
  /** How many Touches the memory has received. */
  touches: number
  /** Pinned memories never decay. */
  pinned: boolean
}

const DAY_MS = 86_400_000

export function initialHalfLife(kind: MemoryKind, profile: ProfileNumbers): number {
  return kind === 'session' ? profile.sessionHalfLifeDays : profile.topicHalfLifeDays
}

export function capDays(kind: MemoryKind, profile: ProfileNumbers): number {
  return kind === 'session' ? profile.sessionCapDays : profile.topicCapDays
}

/** Strength = 2^(−Δt / S): full right after a Touch, halving every half-life. */
export function strength(state: DecayState, now = Date.now()): number {
  if (state.pinned) return 1
  const elapsedDays = Math.max(0, now - state.last_touch) / DAY_MS
  return Math.pow(2, -elapsedDays / Math.max(state.half_life_days, 1e-9))
}

export function tierOf(value: number, profile: ProfileNumbers): Tier {
  if (value >= profile.hotThreshold) return 'hot'
  if (value >= profile.warmThreshold) return 'warm'
  return 'cold'
}

/** Apply one Touch: stamp the time and double the half-life up to the cap (ADR-0013). */
export function applyTouch(state: DecayState, kind: MemoryKind, profile: ProfileNumbers, now = Date.now()): DecayState {
  const cap = capDays(kind, profile)
  const grown = Math.min(state.half_life_days * 2, cap)
  return {
    last_touch: now,
    half_life_days: grown,
    touches: state.touches + 1,
    pinned: state.pinned,
  }
}

/** Fresh decay state for a newly created page (not yet touched). */
export function freshState(kind: MemoryKind, profile: ProfileNumbers, now = Date.now()): DecayState {
  return { last_touch: now, half_life_days: initialHalfLife(kind, profile), touches: 0, pinned: false }
}

/** Read decay fields out of a page's frontmatter, tolerating missing keys. */
export function stateFromMeta(meta: Record<string, unknown>, kind: MemoryKind, profile: ProfileNumbers): DecayState {
  const base = freshState(kind, profile)
  return {
    last_touch: typeof meta.last_touch === 'number' ? meta.last_touch : base.last_touch,
    half_life_days: typeof meta.half_life_days === 'number' ? meta.half_life_days : base.half_life_days,
    touches: typeof meta.touches === 'number' ? meta.touches : 0,
    pinned: meta.pinned === true,
  }
}

const CAP_KEYS = new Set<keyof ProfileNumbers>(['sessionCapDays', 'topicCapDays'])
const THRESHOLD_KEYS = new Set<keyof ProfileNumbers>(['hotThreshold', 'warmThreshold'])

/** Merge a user's custom numbers over a base profile; unknown keys are ignored. */
export function withOverrides(base: ProfileNumbers, overrides: Record<string, unknown> | undefined): ProfileNumbers {
  if (!overrides) return base
  const out: Record<string, unknown> = { ...base }
  for (const key of Object.keys(base) as Array<keyof ProfileNumbers>) {
    const value = overrides[key]
    if (typeof value !== 'number' || Number.isNaN(value)) continue
    if (CAP_KEYS.has(key)) {
      // Infinity is the documented "uncapped" value; 0 is its YAML/JSON-safe
      // spelling (schemastery maps Infinity to null before it reaches us).
      if (value > 0) out[key] = value
      else if (value === 0) out[key] = Number.POSITIVE_INFINITY
    } else if (THRESHOLD_KEYS.has(key)) {
      if (value >= 0 && value <= 1) out[key] = value
    } else if (Number.isFinite(value) && value >= 0) {
      out[key] = value
    }
  }
  const merged = out as unknown as ProfileNumbers
  if (merged.hotThreshold < merged.warmThreshold) {
    const hot = merged.hotThreshold
    merged.hotThreshold = merged.warmThreshold
    merged.warmThreshold = hot
  }
  return merged
}
