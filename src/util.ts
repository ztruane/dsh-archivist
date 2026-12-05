/**
 * Small dependency-free helpers: hashing, slugs, time, atomic file IO and a
 * tiny JSON-valued frontmatter codec used by every memory page.
 * @module ./util.ts
 */
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

/**
 * The session's event log across dsh session APIs.
 *
 * dsh 0.1 exposed a live `events` getter; 0.2 keeps the log in `log` and hands
 * out a frozen copy through `snapshotEvents()`. A stored/replayed session in
 * either line has one of the three, so read through this helper and never
 * assume a single shape.
 */
export function sessionEvents(session: any): any[] {
  if (!session) return []
  if (typeof session.snapshotEvents === 'function') {
    try {
      const snapshot = session.snapshotEvents()
      if (Array.isArray(snapshot)) return snapshot
    } catch {
      // Fall through to the field shapes below.
    }
  }
  if (Array.isArray(session.events)) return session.events
  if (Array.isArray(session.log)) return session.log
  return []
}

/** Normalize a filesystem path for hashing (Windows paths are case-insensitive). */
export function normalizePath(p: string): string {
  const unified = p.replace(/\\/g, '/').replace(/\/+$/, '')
  return process.platform === 'win32' ? unified.toLowerCase() : unified
}

/**
 * Resolve the memory directory for one workspace.
 *
 * - Empty setting → `<workspace>/.memory` (the workspace-local default).
 * - A relative path is resolved against the workspace, so each workspace gets
 *   its own directory (`root: .dsh/memory` → `<cwd>/.dsh/memory`).
 * - `~` or an absolute path is a shared base: every workspace is partitioned
 *   under `<base>/ws-<hash>` so one installation setting can serve many
 *   workspaces without letting one read another's pages.
 *
 * The path is not checked for existence here: the store creates it lazily.
 */
export function resolveStorageRoot(input: unknown, cwd: string): string {
  const raw = typeof input === 'string' ? input.trim() : ''
  const workspace = resolve(cwd)
  if (!raw) return join(workspace, '.memory')
  if (raw.includes('\0')) throw new Error('memory root contains a NUL byte')
  const expanded =
    raw === '~'
      ? homedir()
      : raw.startsWith('~/') || raw.startsWith('~\\')
        ? join(homedir(), raw.slice(2))
        : raw
  // A relative path is already workspace-local; only a shared base needs a
  // per-workspace partition. This keeps the default free of a ws-<hash> layer.
  if (!isAbsolute(expanded)) return resolve(workspace, expanded)
  return join(resolve(expanded), `ws-${pathHash(workspace)}`)
}

/** Short stable hex digest of a path; used for a workspace directory name. */
export function pathHash(p: string): string {
  return createHash('sha256').update(normalizePath(p)).digest('hex').slice(0, 12)
}

/** Stable directory name for a workspace when several workspaces share a root. */
export function workspaceKey(cwd: string): string {
  return `ws-${pathHash(cwd)}`
}

/** Filesystem-safe slug for topic titles (CJK is kept as-is). */
export function slugify(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^[.\-\s]+|[.\-\s]+$/g, '')
    .slice(0, 60)
  if (cleaned.length === 0) return `t-${pathHash(title).slice(0, 8)}`
  // Windows refuses these device names even with an extension.
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(cleaned)
    ? `t-${cleaned}`
    : cleaned
}

/** Local calendar date (YYYY-MM-DD) of a timestamp. */
export function toDateKey(ms: number): string {
  const d = new Date(ms)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Today's local calendar date. */
export function todayKey(): string {
  return toDateKey(Date.now())
}

/** Truncate text to a maximum number of characters. */
export function clip(text: string, max: number): string {
  const s = text.trim()
  return s.length <= max ? s : `${s.slice(0, max)}…`
}

/** Collapse whitespace so a message fits on one card line. */
export function oneLine(text: string, max = 160): string {
  return clip(text.replace(/\s+/g, ' '), max)
}

export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
}

/** Read a UTF-8 file, returning undefined when it does not exist. */
export async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : Promise.reject(error)
  }
}

/**
 * Write a file atomically and durably: temp file → fsync → rename. The fsync
 * makes the content survive a power loss before the rename, and the retry
 * absorbs the transient `EPERM`/`EBUSY` Windows raises when a reader or scanner
 * still holds the destination open.
 */
export async function writeTextAtomic(path: string, text: string): Promise<void> {
  await ensureDir(dirname(path))
  const tmp = join(dirname(path), `.${process.pid}.${randomUUID()}.tmp`)
  try {
    const handle = await open(tmp, 'w')
    try {
      await handle.writeFile(text, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    const deadline = Date.now() + 1000
    for (;;) {
      try {
        await rename(tmp, path)
        return
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? ''
        if (!['EPERM', 'EACCES', 'EBUSY'].includes(code) || Date.now() > deadline) throw error
        await delay(20)
      }
    }
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => {})
    throw error
  }
}

/** Serialize a value as a JSON string, falling back to String() for odd input. */
function jsonValue(value: unknown): string {
  return JSON.stringify(value) ?? String(value)
}

function parseValue(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

/** A page = frontmatter object + body text. */
export interface Page {
  meta: Record<string, unknown>
  body: string
}

/** Parse `---\nkey: <json>\n---\n<body>`; returns an empty meta for a missing fence. */
export function parsePage(text: string): Page {
  const normalized = text.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) return { meta: {}, body: normalized }
  const end = normalized.indexOf('\n---\n', 4)
  if (end < 0) return { meta: {}, body: normalized }
  const meta: Record<string, unknown> = {}
  for (const line of normalized.slice(4, end).split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    const colon = line.indexOf(':')
    if (colon < 0) continue
    meta[line.slice(0, colon).trim()] = parseValue(line.slice(colon + 1).trim())
  }
  return { meta, body: normalized.slice(end + 5).replace(/^\n+/, '') }
}

/** Inverse of {@link parsePage}; every value is written as JSON so round-trips are exact. */
export function serializePage(meta: Record<string, unknown>, body: string): string {
  const lines = Object.entries(meta)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${jsonValue(value)}`)
  return `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n`
}

export async function readPage(path: string): Promise<Page | undefined> {
  const text = await readText(path)
  return text === undefined ? undefined : parsePage(text)
}

/**
 * Synchronous page read for the prompt-assembly path, where a provider must
 * return a string. Contract files are tiny, and a sync read keeps hand-edits
 * visible on the very next assembly instead of one turn later.
 */
export function readPageSync(path: string): Page | undefined {
  try {
    return parsePage(readFileSync(path, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

export async function writePage(path: string, meta: Record<string, unknown>, body: string): Promise<void> {
  await writeTextAtomic(path, serializePage(meta, body))
}

/** New proposal/section identifier that stays readable in a transcript. */
export function shortId(prefix: string): string {
  return `${prefix}-${randomUUID().slice(0, 8)}`
}

/** Stable identifier derived from text, used when a hand-edited line has no id. */
export function stableId(prefix: string, text: string): string {
  return `${prefix}-${createHash('sha256').update(text.trim().toLowerCase()).digest('hex').slice(0, 8)}`
}

/** Milliseconds for a duration expressed as a sloppy human string, or undefined. */
export function humanToMs(spec: string | undefined, fallbackMs: number): number {
  if (!spec) return fallbackMs
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)?\s*$/.exec(spec)
  if (!m) return fallbackMs
  const n = Number(m[1])
  const unit = m[2] ?? 's'
  const scale = unit === 'ms' ? 1 : unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000
  return n * scale
}
