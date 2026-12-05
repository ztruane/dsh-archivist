/**
 * Recall primitives: tokenization, BM25 and the Memory Router (ADR-0008).
 * Deterministic signals first — explicit dates, topic titles/aliases, BM25 —
 * with a Recall Cue only widening the threshold. No LLM in this path.
 * @module ./search.ts
 */
import type { Card } from './store.ts'
import type { ProfileNumbers } from './model.ts'
import { tierOf, strength } from './model.ts'
import { oneLine, toDateKey } from './util.ts'

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/
const WORD = /[A-Za-z0-9_]+/g
const CJK_RUN = /[\u3400-\u9fff\uf900-\ufaff]+/g

/** Latin words stay whole; CJK runs become character bigrams. */
export function tokenize(text: string): string[] {
  const out: string[] = []
  const lower = text.toLowerCase()
  for (const m of lower.matchAll(WORD)) out.push(m[0])
  for (const m of lower.matchAll(CJK_RUN)) {
    const run = m[0]
    if (run.length === 1) out.push(run)
    for (let i = 0; i + 1 < run.length; i++) out.push(run.slice(i, i + 2))
  }
  return out
}

function counts(tokens: string[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of tokens) map.set(t, (map.get(t) ?? 0) + 1)
  return map
}

export interface Scored {
  card: Card
  score: number
}

/** Okapi BM25 over cards using title + synopsis + a slice of body text. */
export function bm25(query: string, cards: Card[], k1 = 1.2, b = 0.75): Scored[] {
  const q = counts(tokenize(query))
  if (q.size === 0 || cards.length === 0) return []
  const docs = cards.map((card) => counts(tokenize(`${card.title} ${card.title} ${card.synopsis} ${card.topics.join(' ')} ${card.text.slice(0, 20000)}`)))
  const n = cards.length
  const lengths = docs.map((d) => [...d.values()].reduce((a, b) => a + b, 0))
  const avg = lengths.reduce((a, b) => a + b, 0) / n || 1
  const out: Scored[] = []
  for (let i = 0; i < n; i++) {
    let score = 0
    for (const [term, qf] of q) {
      let df = 0
      for (const d of docs) if (d.has(term)) df++
      if (df === 0) continue
      const tf = docs[i].get(term) ?? 0
      if (tf === 0) continue
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5))
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * lengths[i]) / avg))) * Math.min(qf, 3)
    }
    if (score > 0) out.push({ card: cards[i], score })
  }
  return out.sort((a, b) => b.score - a.score)
}

// ------------------------------------------------------------------- dates

const WEEKDAYS: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 0 }

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function shiftDays(base: Date, days: number): Date {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  return d
}

/** Most recent past `weekday` (0 = Sunday), preferring "last week" when `lastWeek` is set. */
function weekdayDate(now: Date, weekday: number, lastWeek: boolean): Date {
  const current = now.getDay()
  let back = (current - weekday + 7) % 7
  if (back === 0) back = 7
  return shiftDays(now, -(back + (lastWeek ? 7 : 0)))
}

/**
 * Date expressions understood without an LLM. Returns date *prefixes*: a day
 * (`2026-11-28`), a month (`2026-11`) or a year (`2026`).
 */
function collectDates(text: string, now: Date, cueOverride = false): DateRef[] {
  const out = new Map<string, DateRef>()
  const cue = cueOverride || RECALL_CUES.test(text)
  const addRef = (prefix: string, absolute: boolean): void => {
    const previous = out.get(prefix)
    out.set(prefix, { prefix, absolute: absolute || (previous?.absolute ?? false) })
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const add = (d: Date, absolute = false): void => addRef(dateKey(d), absolute)
  // Relative words name a date only when the user is clearly reaching back
  // ("上次周三聊的"); a bare "今天" is present-tense, not a recall request.
  if (cue) {
    if (/今天|今日|\btoday\b/i.test(text)) add(today)
    if (/昨天|昨日|\byesterday\b/i.test(text)) add(shiftDays(today, -1))
    if (/前天/.test(text)) add(shiftDays(today, -2))
    if (/大前天/.test(text)) add(shiftDays(today, -3))
    for (const m of text.matchAll(/(\d+)\s*天前/g)) add(shiftDays(today, -Number(m[1])))
  }
  for (const m of text.matchAll(/(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})\s*日?/g)) {
    addRef(`${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`, true)
  }
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/g)) {
    let year = today.getFullYear()
    let candidate = new Date(year, Number(m[1]) - 1, Number(m[2]))
    if (candidate > today) {
      year -= 1
      candidate = new Date(year, Number(m[1]) - 1, Number(m[2]))
    }
    add(candidate, true)
  }
  for (const m of text.matchAll(/(?<![\d年])(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*月(?!\s*[-/.\d]\s*\d)/g)) {
    addRef(`${m[1]}-${pad(Number(m[2]))}`, true)
  }
  if (cue) {
    for (const m of text.matchAll(/(上|这|本)?(?:周|星期|礼拜)([一二三四五六日天1-7])/g)) {
      add(weekdayDate(today, WEEKDAYS[m[2]], m[1] === '上'))
    }
    if (/上周|上星期|上个星期/.test(text) && !/(?:周|星期|礼拜)[一二三四五六日天1-7]/.test(text)) {
      const current = today.getDay()
      const monday = shiftDays(today, -((current + 6) % 7) - 7)
      for (let i = 0; i < 7; i++) add(shiftDays(monday, i))
    }
    if (/上个月|上月/.test(text)) {
      const first = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      addRef(`${first.getFullYear()}-${pad(first.getMonth() + 1)}`, false)
    }
  }
  return [...out.values()]
}

export interface DateRef {
  prefix: string
  /** Spelled-out calendar date (`2026-11-28`, `11月28日`) as opposed to a relative word. */
  absolute: boolean
}

/**
 * Date expressions understood without an LLM, tagged by kind. Returns date
 * *prefixes*: a day (`2026-11-28`), a month (`2026-11`) or a year (`2026`).
 * Relative words only count when a Recall Cue shows the user is reaching back.
 */
export function parseDateRefs(text: string, now = new Date()): DateRef[] {
  return collectDates(text, now)
}

/** Date prefixes in `text` (see {@link parseDateRefs}); assumes a recall context. */
export function parseDates(text: string, now = new Date()): string[] {
  return collectDates(text, now, true).map((d) => d.prefix)
}

// ------------------------------------------------------------------ router

/** Phrases that signal the user expects a Memory to be recalled (ADR-0008). */
export const RECALL_CUES = /之前|以前|上次|上回|刚才|早些时候|还记得|记不记得|聊过|说过|讨论过|\bearlier\b|\blast time\b|\bremember\b|\bwe (?:talked|discussed)\b|\bpreviously\b/i

const CUE_STRIP = /之前|以前|上次|上回|刚才|早些时候|还记得|记不记得|聊过|说过|讨论过|继续|接着/g

export interface RouteResult {
  cards: Card[]
  /** Which signals fired, for the UI and logs. */
  signals: string[]
}

function cardLine(card: Card, strengthValue: number, why?: string): string {
  const kind = card.kind === 'daily' ? '日摘要' : card.kind === 'topic' ? '主题' : '会话'
  const topics = card.topics.length > 0 ? ` · ${card.topics.slice(0, 3).join('、')}` : ''
  const inInbox = card.inInbox ? ' · 待立项' : ''
  const reason = why ? ` · 命中：${why}` : ''
  return `- ${card.date} · ${kind}：${card.title}${topics}${inInbox} · 强度 ${strengthValue.toFixed(2)}${reason} · read: ${card.ref}\n  ${oneLine(card.synopsis, 150)}`
}

/** Rank a few cards and format them as Memory Cards within the Recall Budget. */
export function renderCards(
  cards: Card[],
  profile: ProfileNumbers,
  limit = 3,
  why?: string,
  now = new Date(),
): string {
  const lines: string[] = []
  let used = 0
  for (const card of cards.slice(0, limit)) {
    const value = card.state ? strength(card.state, now.getTime()) : 1
    const line = cardLine(card, value, why)
    if (used + line.length > profile.recallBudgetChars) break
    lines.push(line)
    used += line.length
  }
  return lines.join('\n')
}

/**
 * The Memory Router: decide which Memory Cards the current user message should
 * bring in. Order of precedence: explicit date → named topic → BM25.
 */
export function route(message: string, cards: Card[], profile: ProfileNumbers, now = new Date()): RouteResult {
  const signals: string[] = []
  const picked: Card[] = []
  const seen = new Set<string>()
  const push = (card: Card, signal: string): void => {
    if (seen.has(card.ref)) return
    seen.add(card.ref)
    picked.push(card)
    if (!signals.includes(signal)) signals.push(signal)
  }
  // Daily Digests never decay, but they leave the auto-recall window after
  // `recentDays`; they remain reachable through an explicit date.
  const cutoff = profile.recentDays > 0 ? toDateKey(now.getTime() - Math.max(0, profile.recentDays - 1) * 86_400_000) : ''
  const recentDaily = (card: Card): boolean => card.kind !== 'daily' || (cutoff !== '' && card.date >= cutoff)
  // Cold memories are never auto-recalled (ADR-0013); they stay reachable via
  // an explicit date or topic name below.
  const auto = cards.filter(
    (c) => recentDaily(c) && (!c.state || c.inInbox || tierOf(strength(c.state, now.getTime()), profile) !== 'cold'),
  )

  for (const { prefix } of parseDateRefs(message, now)) {
    const matches = cards
      .filter((card) => {
        if (card.inInbox) return false
        return (
          card.date === prefix ||
          card.date.startsWith(`${prefix}-`) ||
          (card.dates ?? []).some((d) => d === prefix || d.startsWith(`${prefix}-`))
        )
      })
      .sort((a, b) => {
        const order = (card: Card): number => (card.kind === 'daily' ? 0 : card.kind === 'topic' ? 1 : 2)
        return order(a) - order(b) || a.date.localeCompare(b.date)
      })
    for (const card of matches) push(card, `date:${prefix}`)
  }

  const lower = message.toLowerCase()
  for (const card of cards) {
    if (card.kind !== 'topic' || card.inInbox) continue
    const names = [card.title, ...card.aliases].filter((n) => n.trim().length >= 2)
    if (names.some((n) => lower.includes(n.toLowerCase()))) push(card, `topic:${card.title}`)
  }

  const cue = RECALL_CUES.test(message)
  const query = message.replace(CUE_STRIP, ' ')
  const scored = bm25(query, auto).filter((s) => !seen.has(s.card.ref))
  if (scored.length > 0) {
    const top = scored[0].score
    const threshold = cue ? Math.max(top * 0.15, 0.5) : top * 0.45
    const hits = scored.filter((s) => s.score >= threshold).slice(0, cue ? 4 : 3)
    for (const hit of hits) push(hit.card, `bm25:${hit.score.toFixed(2)}`)
    if (cue && picked.length === 0) push(scored[0].card, `cue-fallback:${scored[0].score.toFixed(2)}`)
  }
  if (cue) signals.push('cue')
  return { cards: picked.slice(0, cue ? 4 : 3), signals }
}

/**
 * The Standing Catalog (ADR-0012): recent Daily Digests plus the strongest
 * hot Topic Pages, capped by the profile. The order is stable between Touches
 * so the runtime context snapshot is not rewritten every step.
 */
export function standingCatalog(
  cards: Card[],
  profile: ProfileNumbers,
  now = new Date(),
): string {
  const lines: string[] = []
  const cutoff = profile.recentDays > 0 ? toDateKey(now.getTime() - Math.max(0, profile.recentDays - 1) * 86_400_000) : ''
  const daily = cutoff === ''
    ? []
    : cards
        .filter((c) => c.kind === 'daily' && c.date >= cutoff)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, profile.recentDays)
  for (const card of daily) {
    if (lines.length >= profile.catalogCap) break
    const sessions = card.sessionCount ?? 0
    const topics = card.topics.length > 0 ? ` · 主题：${card.topics.slice(0, 4).join('、')}` : ''
    lines.push(`- ${card.date} · 日摘要 · ${sessions} 个会话${topics} → ${card.ref}`)
  }
  const topics = cards
    .filter((c) => c.kind === 'topic' && !c.inInbox && c.state && tierOf(strength(c.state, now.getTime()), profile) === 'hot')
    .sort((a, b) => {
      // Pinned first, then most recently touched: a stable proxy for strength
      // between Touches (ADR-0012 requires stable order, not live re-ranking).
      const pinned = Number(b.state?.pinned ?? false) - Number(a.state?.pinned ?? false)
      if (pinned !== 0) return pinned
      const touched = (b.state?.last_touch ?? 0) - (a.state?.last_touch ?? 0)
      return touched !== 0 ? touched : a.title.localeCompare(b.title)
    })
  for (const card of topics) {
    if (lines.length >= profile.catalogCap) break
    lines.push(`- 主题：${card.title} · ${oneLine(card.synopsis, 80)} → ${card.ref}`)
  }
  if (lines.length === 0) return ''
  return [
    '<memory_catalog>',
    '以下是本工作区记忆库的常驻索引（只有梗概）。需要细节时用 memory_read 读取对应条目；按关键词或主题查找用 memory_search。',
    ...lines,
    '</memory_catalog>',
  ].join('\n')
}
