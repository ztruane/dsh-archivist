/**
 * One workspace's Memory wiki on disk: layout, page operations and the
 * in-memory card index. Markdown is the source of truth (ADR-0001); everything
 * in `cards` can be rebuilt from the files by calling {@link MemoryStore.refresh}.
 *
 *   <root>/sessions/<id>.md          Session Records
 *   <root>/daily/<date>.md           Daily Digests
 *   <root>/topics/<slug>.md          Topic Pages
 *   <root>/inbox/<slug>.md           Topic Inbox (seen once)
 *   <root>/contracts/workspace.md    Workspace Contracts
 *   <root>/contracts/proposals.md    Pending Contract Proposals
 *
 * A store is bound to exactly one workspace. Cross-workspace recall no longer
 * exists; a process that serves several workspaces keeps one store per cwd.
 * @module ./store.ts
 */
import { mkdir, readdir, rename, rm, stat, unlink } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import {
  DEFAULT_PROFILES,
  type DecayState,
  type MemoryKind,
  type ProfileNumbers,
  applyTouch,
  freshState,
  stateFromMeta,
} from './model.ts'
import {
  oneLine,
  parsePage,
  pathHash,
  readPage,
  readText,
  slugify as slug,
  toDateKey,
  writePage,
} from './util.ts'

/** How long a writer waits for another process before failing the page write. */
const LOCK_TIMEOUT_MS = 10_000
/** Age after which a lock directory is treated as left behind by a crash. */
const LOCK_STALE_MS = 30_000

export type CardKind = 'session' | 'daily' | 'topic'

/** A compact, model-facing description of one memory page. */
export interface Card {
  kind: CardKind
  /** Path relative to the memory root, e.g. `topics/x.md`. */
  ref: string
  /** Absolute path of the page. */
  path: string
  title: string
  /** YYYY-MM-DD the memory is filed under. */
  date: string
  /** Every date this Session Record has a compiled section on (date recall). */
  dates?: string[]
  synopsis: string
  topics: string[]
  aliases: string[]
  /** Absent for Daily Digests (they never decay). */
  state?: DecayState
  /** Text the search index matches against. */
  text: string
  /** Still in the Topic Inbox (not yet a Topic Page). */
  inInbox: boolean
  /** Number of sessions rolled up by a Daily Digest. */
  sessionCount?: number
  /** Original session id of a Session Record (the filename is sanitized). */
  sessionId?: string
  /** Kept for wire compatibility; no longer used for cross-workspace labels. */
  source?: string
}

/** What is currently known about a topic; the rewritable half of a Topic Page (ADR-0022). */
export interface TopicStateInput {
  /** Current conclusions, one sentence each. */
  conclusions: string[]
  /** Open threads that are not settled yet. */
  openThreads: string[]
}

/** One compiled topic attachment waiting to be projected onto a Topic Page. */
export interface PendingTopic {
  name: string
  note: string
  refuted?: string
  /** New Topic State; present only for topics the compiler was handed a state for. */
  state?: TopicStateInput
  /**
   * How many Topic Notes the synthesized `state` actually folds in, counted at
   * compile time (existing notes + the one this section adds). Stored as
   * `state_through`, which is what recovers notes a concurrent compile appended
   * after this one read the page (ADR-0022 §5).
   */
  covered?: number
}

/** One compiled Contract Proposal waiting to be queued. */
export interface PendingContract {
  text: string
  reason: string
}

/**
 * The deterministic side effects of one compiled chunk. They are written in the
 * same page update as the Record Section, so a crash cannot commit the section
 * while silently losing its topic notes or Contract candidates. The ingestor
 * replays them until they all succeed (ADR-0020).
 */
export interface PendingEffect {
  key: string
  ref: string
  date: string
  topics: PendingTopic[]
  contracts: PendingContract[]
}

/** Frontmatter + body of one Record Section (ADR-0010). */
export interface SectionInput {
  /** Idempotency key: `<compactionId|idle|end|child>:<seqFrom>-<seqTo>`. */
  key: string
  /** Human label shown in the heading: compaction / idle / end / child. */
  cause: 'compaction' | 'idle' | 'end' | 'child'
  /** First and last seq compiled, for the heading only. */
  seqFrom?: number
  seqTo?: number
  /** Highest seq covered; later checkpoints skip everything up to here. */
  through?: number
  /** Highest surface-event seq covered, used by the startup backfill. */
  lastSurfaceSeq?: number
  /** Date (YYYY-MM-DD) this section is filed under; defaults to the page date. */
  date?: string
  /** New whole-session synopsis to write atomically with the section. */
  synopsis?: string
  summary: string
  decisions: string[]
  openThreads: string[]
  excerpts: string[]
  topics: string[]
  /** Side effects committed together with this section. */
  effects?: {
    topics: PendingTopic[]
    contracts: PendingContract[]
  }
  /**
   * Whether this section advances the page's seq high-water mark. False for a
   * child session folded into its parent: child seqs are a separate space.
   */
  trackRange?: boolean
  /** Child session folded into this parent page, for idempotent absorption. */
  childId?: string
  /** Highest child seq absorbed so far. */
  childThrough?: number
}

export interface SessionInfo {
  id: string
  cwd: string
  createdAt: number
  title: string
}

interface SessionEntry {
  id: string
  title: string
  one_line: string
  record: string
}

interface TopicOccurrence {
  session: string
  date: string
  note: string
  /** A prior conclusion this section explicitly overturned. */
  refuted?: string
}

/** String array from an unknown frontmatter value. */
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

/** Readable one-line excerpt of a topic body: no headings, markers or source refs. */
function topicExcerpt(body: string, max = 200): string {
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('---'))
    .map((line) =>
      line
        .replace(/^[-*]\s*/, '')
        .replace(/\s*[←↳]\s*\S+$/, '')
        .trim(),
    )
    .filter((line) => line.length > 0 && line !== '暂无。' && line !== '（暂无）')
  return oneLine(lines.join(' · '), max)
}

export class MemoryStore {
  /** Absolute memory root for this workspace. */
  root: string
  /** The workspace this store belongs to (metadata only). */
  workspace: string
  private cards = new Map<string, Card>()
  private locks = new Map<string, Promise<void>>()
  /** Set by {@link purge}; the store must be discarded afterwards. */
  private closed = false

  constructor(root: string, workspace = '') {
    this.root = root
    this.workspace = workspace
  }

  /** Whether this store has been purged and must be replaced. */
  get isClosed(): boolean {
    return this.closed
  }

  /** True when this store was created for `cwd` (or has no binding). */
  owns(cwd: string): boolean {
    return this.workspace === '' || resolve(this.workspace) === resolve(cwd)
  }

  // ---------------------------------------------------------------- layout

  /** This store is already workspace-scoped, so the workspace root is the store root. */
  wsDir(_cwd?: string): string {
    return this.root
  }

  /** Contract file for the current workspace. */
  contractPath(): string {
    return join(this.root, 'contracts', 'workspace.md')
  }

  proposalsPath(): string {
    return join(this.root, 'contracts', 'proposals.md')
  }

  // ------------------------------------------------------------ serialize writes per scope

  /**
   * Cross-process write barrier. Every page mutation first takes a lock
   * directory keyed by the target path, so two dsh hosts writing the same
   * workspace cannot lose each other's read-modify-write updates. `refresh`
   * only reads and is deliberately excluded: it is called from inside page
   * mutations, and taking the same file lock there would deadlock.
   *
   * A crashed process leaves a lock directory behind; after {@link LOCK_STALE_MS}
   * the next writer breaks it. The in-process queue is still needed because a
   * file lock is not reentrant and two tasks on one path must not race.
   */
  private async withLock<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    // A failed predecessor must not poison every later write to this path: await
    // its settlement, but treat its rejection as history rather than as this
    // task's failure. `tail` keeps the queue open until this task releases it.
    const start = previous.catch(() => undefined)
    const tail = start.then(() => gate)
    this.locks.set(key, tail)
    await start
    try {
      if (key === 'refresh') return await task()
      return await this.withFileLock(key, task)
    } finally {
      release()
      if (this.locks.get(key) === tail) this.locks.delete(key)
    }
  }

  private async withFileLock<T>(key: string, task: () => Promise<T>): Promise<T> {
    const dir = join(this.root, '.locks')
    const lock = join(dir, `${pathHash(key)}.lock`)
    await mkdir(dir, { recursive: true })
    const deadline = Date.now() + LOCK_TIMEOUT_MS
    for (;;) {
      try {
        await mkdir(lock)
        break
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        let age = 0
        try {
          age = Date.now() - (await stat(lock)).mtimeMs
        } catch {
          continue
        }
        if (age > LOCK_STALE_MS) {
          // Rename first: only one process can move the stale directory, so two
          // breakers cannot delete each other's freshly acquired lock.
          const tomb = `${lock}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.stale`
          try {
            await rename(lock, tomb)
          } catch {
            continue
          }
          await rm(tomb, { recursive: true, force: true }).catch(() => {})
          continue
        }
        if (Date.now() > deadline) throw new Error(`memory write lock timed out for ${key}`)
        await delay(20 + Math.floor(Math.random() * 40))
      }
    }
    try {
      return await task()
    } finally {
      await rm(lock, { recursive: true, force: true }).catch(() => {})
    }
  }

  /** Run `task` under the same per-path lock the store uses for page writes. */
  locked<T>(key: string, task: () => Promise<T>): Promise<T> {
    this.assertOpen()
    return this.withLock(key, task)
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('memory store was purged; create a new workspace store')
  }

  /** Wait for every write currently holding one of this store's locks. */
  private async drainLocks(): Promise<void> {
    while (this.locks.size > 0) await Promise.allSettled([...this.locks.values()])
  }

  // ---------------------------------------------------------------- index

  /**
   * Rescan one directory tree (or everything) into the card index. Readers
   * never observe a half-built index: the scan works on a copy that replaces
   * the live map in one synchronous step at the end.
   */
  async refresh(dir?: string): Promise<void> {
    await this.withLock('refresh', () => this.refreshUnlocked(dir))
  }

  private async refreshUnlocked(dir?: string): Promise<void> {
    // At boot two full refreshes queue back to back (startup and the first
    // session). Clearing the live map first would leave the first turn of the
    // conversation routed against an empty index while the second scan runs.
    const next = dir ? new Map(this.cards) : new Map<string, Card>()
    const targets = dir ? [dir] : [this.root]
    for (const target of targets) {
      const rel0 = target === this.root ? '' : target.slice(this.root.length + 1).replace(/\\/g, '/')
      const prefix = rel0 ? `${rel0}/` : ''
      // Drop everything previously indexed under the target so deletions are seen.
      for (const ref of [...next.keys()]) {
        if (ref.startsWith(prefix)) next.delete(ref)
      }
      for (const ref of await walk(target)) {
        const rel = ref.slice(this.root.length + 1).replace(/\\/g, '/')
        if (!rel.endsWith('.md') || rel.endsWith('proposals.md') || rel.startsWith('contracts/')) {
          next.delete(rel)
          continue
        }
        const page = await readPage(ref)
        if (!page) {
          next.delete(rel)
          continue
        }
        const card = await this.toCard(rel, ref, page.meta, page.body)
        if (card) next.set(rel, card)
        else next.delete(rel)
      }
    }
    this.cards = next
  }

  private async toCard(
    rel: string,
    abs: string,
    meta: Record<string, unknown>,
    body: string,
  ): Promise<Card | undefined> {
    const type = meta.type
    const title = typeof meta.title === 'string' ? meta.title : rel
    if (type === 'session') {
      return {
        kind: 'session',
        ref: rel,
        path: abs,
        title,
        date: typeof meta.date === 'string' ? meta.date : toDateKey(Date.now()),
        dates: strings(meta.dates),
        synopsis: typeof meta.synopsis === 'string' ? meta.synopsis : '',
        topics: strings(meta.topics),
        aliases: [],
        state: this.decayOf(meta, 'session'),
        text: body,
        inInbox: false,
        sessionId: typeof meta.session_id === 'string' ? meta.session_id : basename(rel, '.md'),
      }
    }
    if (type === 'daily') {
      const sessions = Array.isArray(meta.sessions) ? (meta.sessions as SessionEntry[]) : []
      return {
        kind: 'daily',
        ref: rel,
        path: abs,
        title: typeof meta.title === 'string' ? meta.title : `${typeof meta.date === 'string' ? meta.date : rel} 日摘要`,
        date: typeof meta.date === 'string' ? meta.date : rel,
        synopsis: sessions.map((s) => s.one_line).join('；'),
        topics: strings(meta.topics),
        aliases: [],
        text: body,
        inInbox: false,
        sessionCount: sessions.length,
      }
    }
    if (type === 'topic') {
      return {
        kind: 'topic',
        ref: rel,
        path: abs,
        title,
        date: typeof meta.updated === 'string' ? meta.updated : toDateKey(Date.now()),
        synopsis: typeof meta.synopsis === 'string' && meta.synopsis.trim() ? meta.synopsis : topicExcerpt(body),
        topics: [title],
        aliases: strings(meta.aliases),
        state: this.decayOf(meta, 'topic'),
        text: `${title}\n${strings(meta.aliases).join('\n')}\n${body}`,
        inInbox: false,
      }
    }
    if (type === 'inbox') {
      return {
        kind: 'topic',
        ref: rel,
        path: abs,
        title,
        date: typeof meta.updated === 'string' ? meta.updated : toDateKey(Date.now()),
        synopsis: typeof meta.synopsis === 'string' && meta.synopsis.trim() ? meta.synopsis : topicExcerpt(body),
        topics: [title],
        aliases: strings(meta.aliases),
        text: `${title}\n${body}`,
        inInbox: true,
      }
    }
    return undefined
  }

  /** Decay state from the page's own frontmatter; missing fields fall back to the Standard profile. */
  private decayOf(meta: Record<string, unknown>, kind: MemoryKind): DecayState {
    return stateFromMeta(meta, kind, DEFAULT_PROFILES.standard)
  }

  /** All indexed cards. */
  all(): Card[] {
    return [...this.cards.values()]
  }

  /** All cards belong to this workspace; the method is kept for call-site clarity. */
  visible(): Card[] {
    return this.all()
  }

  /** Original ids of every indexed Session Record. */
  sessionIds(): string[] {
    return this.all()
      .filter((card) => card.kind === 'session')
      .map((card) => card.sessionId ?? basename(card.ref, '.md'))
      .filter((id) => id.length > 0)
  }

  card(ref: string): Card | undefined {
    return this.cards.get(ref.replace(/\\/g, '/').replace(/^\.?\//, ''))
  }

  /**
   * Whether a memory-relative ref may be read. The store root is already
   * workspace-scoped, so this only rejects paths outside the root and paths
   * into plugin-owned metadata such as contracts.
   */
  canRead(ref: string): boolean {
    try {
      const clean = ref.trim().replace(/\\/g, '/').replace(/^\.?\//, '')
      const top = clean.split('/')[0]
      if (!['sessions', 'daily', 'topics', 'inbox'].includes(top)) return false
      const abs = this.resolveRef(clean)
      return abs !== this.root && abs.startsWith(resolve(this.root) + sep)
    } catch {
      return false
    }
  }

  /** Resolve a memory-relative ref (optionally `path#anchor`) to an absolute path. */
  resolveRef(ref: string): string {
    const clean = ref.trim().replace(/\\/g, '/').replace(/^\.?\//, '')
    const base = resolve(this.root)
    const abs = resolve(base, clean)
    if (abs !== base && !abs.startsWith(base + sep)) throw new Error(`invalid memory ref: ${ref}`)
    return abs
  }

  /** Relative ref of an absolute path under the root, for showing to the model. */
  refOf(absPath: string): string {
    const base = resolve(this.root)
    const abs = resolve(absPath)
    if (abs !== base && !abs.startsWith(base + sep)) throw new Error(`path outside memory root: ${absPath}`)
    return abs.slice(base.length).replace(/\\/g, '/').replace(/^\//, '')
  }

  // ------------------------------------------------------------ session records

  sessionPath(cwd: string, sessionId: string): string {
    return join(this.wsDir(cwd), 'sessions', `${safeName(sessionId)}.md`)
  }

  /** Create the stub Session Record on first sight so date routing works before any compile. */
  async ensureSession(info: SessionInfo, profile: ProfileNumbers): Promise<string> {
    this.assertOpen()
    const path = this.sessionPath(info.cwd, info.id)
    return this.withLock(path, async () => {
      const existing = await readPage(path)
      if (existing) return path
      const now = Date.now()
      const date = toDateKey(info.createdAt)
      await writePage(
        path,
        {
          type: 'session',
          session_id: info.id,
          cwd: info.cwd,
          created_at: new Date(info.createdAt).toISOString(),
          date,
          title: info.title,
          synopsis: '（尚未编译）',
          topics: [],
          dates: [date],
          compiled_keys: [],
          compiled_ranges: [],
          compiled_through: 0,
          sections: 0,
          ...freshState('session', profile, now),
        },
        `# ${info.title}\n\n## Synopsis\n\n（尚未编译）\n`,
      )
      await this.refresh(join(this.wsDir(info.cwd), 'sessions'))
      await this.upsertDaily(info.cwd, date, info.id, info.title, '（尚未编译）')
      return path
    })
  }

  /**
   * Append one frozen Record Section; idempotent on `key`. Returns the anchor
   * ref (`<ref>#<anchor>`) or undefined when the key was already compiled.
   * The synopsis, seq coverage and pending topic/contract effects are written
   * in the same atomic page update, so a crash cannot commit a section without
   * the information needed to replay its projections (ADR-0010 / ADR-0020).
   */
  async appendSection(
    cwd: string,
    sessionId: string,
    input: SectionInput,
    profile: ProfileNumbers,
  ): Promise<{ anchor: string; ref: string } | undefined> {
    this.assertOpen()
    const path = this.sessionPath(cwd, sessionId)
    return this.withLock(path, async () => {
      const page = await readPage(path)
      if (!page) throw new Error(`session record missing: ${sessionId}`)
      const keys = strings(page.meta.compiled_keys)
      if (keys.includes(input.key)) return undefined
      const index = (typeof page.meta.sections === 'number' ? page.meta.sections : 0) + 1
      const anchor = `s${index}`
      const span = input.seqFrom !== undefined && input.seqTo !== undefined ? ` · seq ${input.seqFrom}–${input.seqTo}` : ''
      const lines: string[] = []
      lines.push(`<a id="${anchor}"></a>`)
      lines.push(`## §${index} · ${input.cause}${span}`)
      lines.push('')
      lines.push(input.summary.trim())
      if (input.decisions.length > 0) {
        lines.push('')
        lines.push('**决策**')
        for (const d of input.decisions) lines.push(`- ${d}`)
      }
      if (input.openThreads.length > 0) {
        lines.push('')
        lines.push('**未决线**')
        for (const o of input.openThreads) lines.push(`- ${o}`)
      }
      if (input.excerpts.length > 0) {
        lines.push('')
        lines.push('**关键摘录**')
        for (const e of input.excerpts) lines.push(`- ${e}`)
      }
      if (input.topics.length > 0) {
        lines.push('')
        lines.push(`**涉及主题**: ${input.topics.join('、')}`)
      }
      lines.push('')
      // Session Topic Index: one line per topic this session touched, taken
      // verbatim from the section's compiled notes (ADR-0022 §1). Deterministic,
      // so it can never drift from the sections it points at.
      const indexEntries = (input.effects?.topics ?? []).map((topic) => ({
        name: topic.name,
        note: topic.note,
        anchor,
      }))
      const topics = [...new Set([...strings(page.meta.topics), ...input.topics])]
      const synopsis = input.synopsis?.trim()
      const date = input.date ?? (typeof page.meta.date === 'string' ? page.meta.date : toDateKey(Date.now()))
      const dates = [
        ...new Set([
          ...(strings(page.meta.dates).length > 0
            ? strings(page.meta.dates)
            : [typeof page.meta.date === 'string' ? page.meta.date : date]),
          date,
        ]),
      ].sort()
      const state = applyTouch(stateFromMeta(page.meta, 'session', profile), 'session', profile)
      const meta: Record<string, unknown> = {
        ...page.meta,
        compiled_keys: [...keys, input.key],
        sections: index,
        topics,
        dates,
        ...(synopsis ? { synopsis } : {}),
        ...state,
      }
      if (input.trackRange !== false && input.seqFrom !== undefined && input.seqTo !== undefined) {
        meta.compiled_through = Math.max(
          typeof page.meta.compiled_through === 'number' ? page.meta.compiled_through : 0,
          input.through ?? input.seqTo,
        )
        meta.compiled_ranges = normalizeRanges([...rangesOf(page.meta), [input.seqFrom, input.seqTo]])
      }
      if (typeof input.lastSurfaceSeq === 'number' && Number.isSafeInteger(input.lastSurfaceSeq)) {
        meta.last_surface_seq = Math.max(
          typeof page.meta.last_surface_seq === 'number' ? page.meta.last_surface_seq : 0,
          input.lastSurfaceSeq,
        )
      }
      if (input.childId) {
        const absorbed =
          typeof page.meta.absorbed_children === 'object' && page.meta.absorbed_children !== null
            ? { ...(page.meta.absorbed_children as Record<string, number>) }
            : {}
        absorbed[input.childId] = input.childThrough ?? input.seqTo ?? 0
        meta.absorbed_children = absorbed
      }
      if (input.effects && (input.effects.topics.length > 0 || input.effects.contracts.length > 0)) {
        const pending = pendingOf(page.meta)
        pending.push({
          key: input.key,
          ref: `${this.refOf(path)}#${anchor}`,
          date,
          topics: input.effects.topics,
          contracts: input.effects.contracts,
        })
        meta.pending_effects = pending
      }
      const synopsisBody = synopsis ? withSynopsis(page.body, synopsis) : page.body
      const body = withTopicIndex(synopsisBody, indexEntries)
      await writePage(path, meta, `${body.trimEnd()}\n\n${lines.join('\n')}`)
      await this.refresh(join(this.wsDir(cwd), 'sessions'))
      await this.upsertDaily(
        cwd,
        date,
        sessionId,
        String(page.meta.title ?? sessionId),
        oneLine(synopsis ?? String(page.meta.synopsis ?? ''), 120),
      )
      return { anchor, ref: `${this.refOf(path)}#${anchor}` }
    })
  }

  /** Pending effects committed with Record Sections, oldest first. */
  async pendingEffects(cwd: string, sessionId: string): Promise<PendingEffect[]> {
    const page = await readPage(this.sessionPath(cwd, sessionId))
    return page ? pendingOf(page.meta) : []
  }

  /** Remove one replayed effect without touching any Record Section. */
  async clearEffect(cwd: string, sessionId: string, key: string): Promise<void> {
    this.assertOpen()
    const path = this.sessionPath(cwd, sessionId)
    await this.withLock(path, async () => {
      const page = await readPage(path)
      if (!page) return
      const rest = pendingOf(page.meta).filter((effect) => effect.key !== key)
      const meta = { ...page.meta }
      if (rest.length > 0) meta.pending_effects = rest
      else delete meta.pending_effects
      await writePage(path, meta, page.body)
    })
  }

  /**
   * Whether every seq in `seqs` is covered by this session's compiled ranges.
   * The compaction engine uses this to refuse a checkpoint card for a range
   * whose compile silently produced nothing (no route, empty output, or an
   * interrupted multi-chunk pass) and fall back to the basic summary instead.
   */
  async covers(cwd: string, sessionId: string, seqs: number[]): Promise<boolean> {
    if (seqs.length === 0) return false
    const page = await readPage(this.sessionPath(cwd, sessionId))
    if (!page) return false
    const ranges = rangesOf(page.meta)
    return seqs.every((seq) => covered(ranges, seq))
  }

  /**
   * Build the small index card a memory-driven compaction leaves in place of a
   * shadowed conversation range (ADR-0021). The card deliberately contains
   * pointers, not page bodies: the next user message decides what to recall in
   * full, so preloading every related page here would spend the budget on the
   * wrong content. Returns undefined when the session has no Record yet.
   */
  async compactionCard(cwd: string, sessionId: string, maxChars = 2_400): Promise<string | undefined> {
    const path = this.sessionPath(cwd, sessionId)
    const page = await readPage(path)
    if (!page) return undefined
    const ref = this.refOf(path)
    const title = String(page.meta.title ?? sessionId).trim() || sessionId
    const date = typeof page.meta.date === 'string' ? page.meta.date : ''
    const rawSynopsis = typeof page.meta.synopsis === 'string' ? page.meta.synopsis.trim() : ''
    const synopsis = rawSynopsis === '（尚未编译）' ? '' : rawSynopsis
    const topics = strings(page.meta.topics)
    const sections = recordSections(page.body)
      .slice(-2)
      .map((section) => ({ anchor: section.anchor, body: sectionExcerpt(section.body) }))
      .filter((section) => section.body.length > 0)
    if (sections.length === 0 && !synopsis) return undefined

    const pointer = `需要细节时用 memory_read 读取 ${ref} 或上面的段落锚点；不要凭印象补全。`
    const heading = ['【记忆检查点】', `会话：${title}${date ? `（${date}）` : ''}`, `记录：${ref}`].join('\n')
    const topicLine =
      topics.length > 0
        ? `涉及主题：${topics
            .slice(0, 10)
            .map((name) => {
              const topic = this.findTopic(cwd, name)
              return topic ? `${name}（${topic.ref}）` : name
            })
            .join('、')}`
        : ''

    let budget = Math.max(200, maxChars) - heading.length - pointer.length - 8
    const synopsisText = synopsis ? clipCardText(synopsis, Math.min(400, Math.floor(budget * 0.45))) : ''
    budget -= synopsisText ? synopsisText.length + 8 : 0
    const topicText = topicLine ? clipCardText(topicLine, Math.max(80, Math.floor(budget * 0.3))) : ''
    budget -= topicText ? topicText.length + 8 : 0
    const sectionText =
      sections.length > 0
        ? clipCardText(
            ['最近编译的段落：', ...sections.map((section) => `${section.anchor}：${section.body}`)].join('\n'),
            Math.max(80, budget),
          )
        : ''

    const card = [
      heading,
      synopsisText ? `梗概：${synopsisText}` : '',
      sectionText,
      topicText,
      pointer,
    ]
      .filter((part) => part.length > 0)
      .join('\n\n')
    return card.length <= maxChars ? card : `${card.slice(0, Math.max(0, maxChars - 1))}…`
  }

  /** Rewrite the Session Synopsis — the only part of a Session Record that is ever rewritten. */
  async setSynopsis(cwd: string, sessionId: string, synopsis: string): Promise<void> {
    this.assertOpen()
    const path = this.sessionPath(cwd, sessionId)
    let date = toDateKey(Date.now())
    let title = sessionId
    await this.withLock(path, async () => {
      const page = await readPage(path)
      if (!page) return
      date = typeof page.meta.date === 'string' ? page.meta.date : date
      title = String(page.meta.title ?? sessionId)
      await writePage(path, { ...page.meta, synopsis: synopsis.trim() }, withSynopsis(page.body, synopsis))
    })
    await this.refresh(join(this.wsDir(cwd), 'sessions'))
    await this.upsertDaily(cwd, date, sessionId, title, oneLine(synopsis, 120))
  }

  /** Read a page by memory-relative ref; with `#anchor`, only that Record Section. */
  async readRef(ref: string): Promise<{ text: string; card: Card | undefined } | undefined> {
    const hash = ref.indexOf('#')
    const pathPart = hash >= 0 ? ref.slice(0, hash) : ref
    const anchor = hash >= 0 ? ref.slice(hash + 1) : undefined
    const path = this.resolveRef(pathPart)
    const text = await readText(path)
    if (text === undefined) return undefined
    const page = parsePage(text)
    if (!anchor) return { text, card: this.card(this.refOf(path)) }
    const marker = `<a id="${anchor}"></a>`
    const start = page.body.indexOf(marker)
    if (start < 0) return { text, card: this.card(this.refOf(path)) }
    const rest = page.body.slice(start + marker.length)
    const next = rest.search(/\n<a id="s\d+"><\/a>/)
    const section = next >= 0 ? rest.slice(0, next) : rest
    return { text: `${String(page.meta.title ?? '')}\n${section}`.trim(), card: this.card(this.refOf(path)) }
  }

  // ------------------------------------------------------------ daily digests

  dailyPath(cwd: string, date: string): string {
    return join(this.wsDir(cwd), 'daily', `${date}.md`)
  }

  private renderDaily(date: string, sessions: SessionEntry[], topics: string[]): string {
    const lines = [`# ${date}`, '']
    if (sessions.length > 0) {
      lines.push('## 会话', '')
      for (const s of sessions) lines.push(`- [${s.title}](../sessions/${safeName(s.id)}.md) — ${s.one_line}`)
      lines.push('')
    }
    if (topics.length > 0) {
      lines.push('## 主题', '')
      for (const t of topics) lines.push(`- ${t}`)
      lines.push('')
    }
    return lines.join('\n')
  }

  private async upsertDaily(cwd: string, date: string, sessionId: string, title: string, oneLine: string): Promise<void> {
    this.assertOpen()
    const path = this.dailyPath(cwd, date)
    await this.withLock(path, async () => {
      const page = (await readPage(path)) ?? { meta: { type: 'daily', date, sessions: [] }, body: `# ${date}\n` }
      const sessions = ((page.meta.sessions as unknown[] | undefined) ?? []) as SessionEntry[]
      const record = `sessions/${safeName(sessionId)}.md`
      const next: SessionEntry[] = sessions.filter((s) => s.id !== sessionId)
      next.push({ id: sessionId, title, one_line: oneLine, record })
      const topics = strings(page.meta.topics)
      await writePage(path, { ...page.meta, date, sessions: next, topics }, this.renderDaily(date, next, topics))
      await this.refresh(join(this.wsDir(cwd), 'daily'))
    })
  }

  /** Topics touched on `date` by the compiled sessions (used for cards). */
  noteDailyTopics(cwd: string, date: string, topics: string[]): Promise<void> {
    this.assertOpen()
    const path = this.dailyPath(cwd, date)
    return this.withLock(path, async () => {
      const page = await readPage(path)
      if (!page) return
      const existing = strings(page.meta.topics)
      const next = [...new Set([...existing, ...topics])]
      const sessions = ((page.meta.sessions as unknown[] | undefined) ?? []) as SessionEntry[]
      await writePage(path, { ...page.meta, topics: next }, this.renderDaily(date, sessions, next))
      await this.refresh(join(this.wsDir(cwd), 'daily'))
    })
  }

  // ------------------------------------------------------------ topics

  /** Find an existing Topic Page (or Inbox entry) by title or alias, case-insensitive. */
  findTopic(_cwd: string, name: string): Card | undefined {
    const needle = name.trim().toLowerCase()
    return this.visible()
      .filter((c) => c.kind === 'topic')
      .find((c) => c.title.toLowerCase() === needle || c.aliases.some((a) => a.toLowerCase() === needle))
  }

  /** Titles and aliases of every Topic Page visible from `cwd` — the closed candidate set (ADR-0011). */
  topicCandidates(_cwd: string): Array<{ name: string; aliases: string[]; inInbox: boolean }> {
    return this.visible()
      .filter((c) => c.kind === 'topic')
      .map((c) => ({ name: c.title, aliases: c.aliases, inInbox: c.inInbox }))
  }

  /**
   * Attach a note to a topic. Unknown topics land in the Topic Inbox; a second
   * occurrence from another section (or another session) promotes the entry to
   * a Topic Page (ADR-0011).
   *
   * `state` is written verbatim: it was synthesized at compile time, and replay
   * must never call a model (ADR-0020 / ADR-0022 §6).
   */
  async attachTopic(
    cwd: string,
    name: string,
    note: string,
    sessionRef: string,
    sessionDate: string,
    profile: ProfileNumbers,
    refuted?: string,
    state?: TopicStateInput,
    covered?: number,
  ): Promise<void> {
    this.assertOpen()
    name = name.replace(/\s+/g, ' ').trim()
    if (!name) return
    note = note.replace(/\s+/g, ' ').trim() || '（无说明）'
    refuted = refuted?.replace(/\s+/g, ' ').trim() || undefined
    const wsDir = this.wsDir(cwd)
    await this.withLock(`topics-${this.root}`, async () => {
      const existing = this.findTopic(cwd, name)
      const noteLine = `- ${sessionDate} · ${note} · ← ${sessionRef}`
      const refutedLine = refuted ? `- ${sessionDate} · ${refuted} · ← ${sessionRef}` : ''
      if (existing && !existing.inInbox) {
        const page = await readPage(existing.path)
        if (!page) return
        const base = page.body.replace(/\r\n/g, '\n')
        let body = addSectionLines(base, '笔记', [noteLine])
        if (refutedLine) body = addSectionLines(body, '被推翻的结论', [refutedLine])
        // A replay after a crash between the page write and clearEffect sees the
        // note already present; skip the whole write so neither Strength nor the
        // Topic State is applied twice (ADR-0020).
        if (body === base) return
        const current = topicStateOf(base)
        // A real synthesis always wins; otherwise the page keeps the state it
        // already had, or gets a fresh placeholder whose count covers this note.
        const nextState =
          state ??
          (current.conclusions.length > 0 && !isPlaceholderState(current)
            ? current
            : placeholderTopicState(countTopicNotes(body)))
        // `covered` is what the synthesis actually folded in; when a concurrent
        // compile appended notes after it read the page, the extra ones stay
        // above the watermark and get folded next round (ADR-0022 §5).
        //
        // Without a new synthesis the watermark must not advance: a note that
        // this state does not mention would otherwise be marked as folded and
        // never re-fed to a compiler.
        const notes = countTopicNotes(body)
        const previous = typeof page.meta.state_through === 'number' ? page.meta.state_through : undefined
        const through = state ? Math.min(covered ?? notes, notes) : previous
        body = withTopicState(body, nextState)
        const touched = applyTouch(stateFromMeta(page.meta, 'topic', profile), 'topic', profile)
        await writePage(
          existing.path,
          {
            ...page.meta,
            synopsis: topicSynopsis(nextState, oneLine(note, 200)),
            updated: toDateKey(Date.now()),
            ...(through !== undefined ? { state_through: through } : {}),
            ...touched,
          },
          body,
        )
        return
      }
      if (existing && existing.inInbox) {
        const page = await readPage(existing.path)
        if (!page) return
        const occurrences = ((page.meta.occurrences as unknown[] | undefined) ?? []) as TopicOccurrence[]
        const next = upsertOccurrence(occurrences, { session: sessionRef, date: sessionDate, note, ...(refuted ? { refuted } : {}) })
        // A second *section* is enough: anchors distinguish two compilations of one session.
        const secondSection = occurrences.some((o) => o.session !== sessionRef)
        if (!secondSection) {
          await writePage(
            existing.path,
            { ...page.meta, synopsis: oneLine(next.map((o) => o.note).join(' · '), 200), occurrences: next, updated: toDateKey(Date.now()) },
            `# ${name}（待立项）\n\n${next.map(occurrenceLine).join('\n')}\n`,
          )
          return
        }
        // Promote: write the Topic Page, then drop the inbox entry.
        const target = await this.topicPath(wsDir, 'topics', name)
        const promoted = await readPage(target)
        const notes = next.map((o) => `- ${o.date} · ${o.note} · ← ${o.session}`)
        const overturned = next.filter((o) => o.refuted).map((o) => `- ${o.date} · ${o.refuted} · ← ${o.session}`)
        let body: string
        let changed = true
        if (promoted) {
          const base = promoted.body.replace(/\r\n/g, '\n')
          body = addSectionLines(base, '笔记', notes)
          body = addSectionLines(body, '被推翻的结论', overturned)
          // Replay after a crash before the inbox was removed: the Topic Page
          // already has every note, so do not apply another Touch.
          changed = body !== base
        } else {
          body = [
            `# ${name}`,
            '',
            '## 笔记',
            '',
            ...notes,
            '',
            '## 被推翻的结论',
            '',
            ...(overturned.length > 0 ? overturned : ['（暂无）']),
            '',
          ].join('\n')
        }
        // A promoted page needs a Topic State even when the compiler handed none
        // (ADR-0022 §7): the deterministic placeholder keeps it out of the
        // "only an append log" state until the next compile synthesizes it.
        const kept = topicStateOf(body)
        const promotedState =
          state ??
          (kept.conclusions.length > 0 && !isPlaceholderState(kept) ? kept : placeholderTopicState(countTopicNotes(body)))
        const sameState =
          kept.conclusions.join('\u0000') === promotedState.conclusions.join('\u0000') &&
          kept.openThreads.join('\u0000') === promotedState.openThreads.join('\u0000')
        if (changed || !sameState) {
          body = withTopicState(body, promotedState)
          const touched = promoted
            ? applyTouch(stateFromMeta(promoted.meta, 'topic', profile), 'topic', profile)
            : applyTouch(freshState('topic', profile), 'topic', profile)
          await writePage(
            target,
            {
              ...(promoted?.meta ?? { type: 'topic', title: name, aliases: [] as string[], created: toDateKey(Date.now()) }),
              synopsis: topicSynopsis(promotedState, oneLine(next.map((o) => o.note).join(' · '), 200)),
              updated: toDateKey(Date.now()),
              state_through: countTopicNotes(body),
              ...(changed ? touched : {}),
            },
            body,
          )
        }
        await unlink(existing.path).catch(() => {})
        return
      }
      // First sighting: Inbox.
      const inboxPath = await this.topicPath(wsDir, 'inbox', name)
      const page = await readPage(inboxPath)
      const occurrences = ((page?.meta.occurrences as unknown[] | undefined) ?? []) as TopicOccurrence[]
      const next = upsertOccurrence(occurrences, { session: sessionRef, date: sessionDate, note, ...(refuted ? { refuted } : {}) })
      await writePage(
        inboxPath,
        {
          type: 'inbox',
          title: name,
          synopsis: oneLine(next.map((o) => o.note).join(' · '), 200),
          occurrences: next,
          updated: toDateKey(Date.now()),
        },
        `# ${name}（待立项）\n\n${next.map(occurrenceLine).join('\n')}\n`,
      )
    })
    await this.refresh(join(wsDir, 'topics'))
    await this.refresh(join(wsDir, 'inbox'))
  }

  /**
   * Promote a Topic Inbox entry on explicit user confirmation (ADR-0011).
   * The occurrence notes move to a Topic Page and the inbox file is removed;
   * this is the only manual path into the closed candidate set.
   */
  async promoteTopic(cwd: string, ref: string, profile: ProfileNumbers): Promise<boolean> {
    this.assertOpen()
    const card = this.card(ref)
    if (!card || card.kind !== 'topic' || !card.inInbox) return false
    if (!this.owns(cwd)) return false
    const wsDir = this.wsDir(cwd)
    return this.withLock(`topics-${this.root}`, async () => {
      const inbox = await readPage(card.path)
      if (!inbox) return false
      const occurrences = ((inbox.meta.occurrences as unknown[] | undefined) ?? []) as TopicOccurrence[]
      const name = String(inbox.meta.title ?? card.title).trim()
      if (!name) return false
      const target = await this.topicPath(wsDir, 'topics', name)
      const existing = await readPage(target)
      const decay = existing
        ? applyTouch(stateFromMeta(existing.meta, 'topic', profile), 'topic', profile)
        : applyTouch(freshState('topic', profile), 'topic', profile)
      const notes = occurrences.map((o) => `- ${o.date} · ${o.note} · ↳ ${o.session}`)
      const overturned = occurrences.filter((o) => o.refuted).map((o) => `- ${o.date} · ${o.refuted} · ↳ ${o.session}`)
      let body: string
      if (existing) {
        body = addSectionLines(existing.body, '笔记', notes)
        body = addSectionLines(body, '被推翻的结论', overturned)
      } else {
        body = [
          `# ${name}`,
          '',
          '## 笔记',
          '',
          ...(notes.length > 0 ? notes : ['- 用户在记忆面板中确认了主题。']),
          '',
          '## 被推翻的结论',
          '',
          ...(overturned.length > 0 ? overturned : ['暂无。']),
          '',
        ].join('\n')
      }
      // A hand-promoted page gets a Topic State too (ADR-0022 §7); if it already
      // carries a synthesized one, keep it.
      const existingState = existing ? topicStateOf(existing.body) : undefined
      const nextState =
        existingState && !isPlaceholderState(existingState)
          ? existingState
          : placeholderTopicState(countTopicNotes(body))
      body = withTopicState(body, nextState)
      await writePage(
        target,
        {
          ...(existing?.meta ?? {
            type: 'topic',
            title: name,
            aliases: strings(inbox.meta.aliases),
            created: toDateKey(Date.now()),
          }),
          synopsis: topicSynopsis(nextState, oneLine(occurrences.map((o) => o.note).join(' · '), 200)),
          updated: toDateKey(Date.now()),
          state_through: countTopicNotes(body),
          ...decay,
        },
        body,
      )
      await unlink(card.path).catch(() => {})
      await this.refresh(join(wsDir, 'topics'))
      await this.refresh(join(wsDir, 'inbox'))
      return true
    })
  }

  /** Pick a non-colliding topic file: two different titles must never share one page. */
  private async topicPath(wsDir: string, dir: 'topics' | 'inbox', name: string): Promise<string> {
    const base = slug(name)
    const wanted = name.trim().toLowerCase()
    for (let attempt = 0; attempt < 1000; attempt++) {
      // The first attempt is the readable slug; later attempts add a stable
      // hash so two titles that slugify identically still get separate pages.
      const suffix = attempt === 0 ? '' : `-${pathHash(`${name}\u0000${attempt}`).slice(0, 6)}`
      const path = join(wsDir, dir, `${base}${suffix}.md`)
      const page = await readPage(path)
      if (!page) return path
      const title = typeof page.meta.title === 'string' ? page.meta.title : ''
      if (title.trim().toLowerCase() === wanted) return path
    }
    throw new Error(`cannot allocate a topic page for ${name}`)
  }

  /** Record a Touch on a page's frontmatter. */
  async touch(card: Card, kind: MemoryKind, profile: ProfileNumbers): Promise<void> {
    if (card.kind === 'daily' || card.inInbox) return
    this.assertOpen()
    await this.withLock(card.path, async () => {
      const page = await readPage(card.path)
      if (!page) return
      const state = applyTouch(stateFromMeta(page.meta, kind, profile), kind, profile)
      await writePage(card.path, { ...page.meta, ...state }, page.body)
      // Keep the index coherent without a full rescan: the very next catalog
      // assembly must see the new strength.
      card.state = state
    })
  }

  async setPinned(card: Card, pinned: boolean): Promise<void> {
    this.assertOpen()
    await this.withLock(card.path, async () => {
      const page = await readPage(card.path)
      if (!page) return
      await writePage(card.path, { ...page.meta, pinned }, page.body)
    })
    await this.refresh()
  }

  /** Move a memory out of the Hot Set without deleting anything (manual Forget). */
  async forget(card: Card): Promise<void> {
    this.assertOpen()
    await this.withLock(card.path, async () => {
      const page = await readPage(card.path)
      if (!page) return
      await writePage(
        card.path,
        { ...page.meta, last_touch: 0, half_life_days: 0.01, pinned: false },
        page.body,
      )
    })
    await this.refresh()
  }

  /**
   * Cheap per-turn progress stamp: no model call, no body rewrite (ADR-0009).
   * `lastSurfaceSeq` is the last content-bearing event, which is what the
   * startup backfill actually needs; `lastSeq` also moves for turn/end.
   */
  async noteProgress(cwd: string, sessionId: string, lastSeq: number, lastSurfaceSeq?: number): Promise<void> {
    this.assertOpen()
    const path = this.sessionPath(cwd, sessionId)
    await this.withLock(path, async () => {
      const page = await readPage(path)
      if (!page) return
      const current = typeof page.meta.last_seq === 'number' ? page.meta.last_seq : -1
      const currentSurface = typeof page.meta.last_surface_seq === 'number' ? page.meta.last_surface_seq : -1
      const nextSurface = typeof lastSurfaceSeq === 'number' && Number.isSafeInteger(lastSurfaceSeq) ? lastSurfaceSeq : currentSurface
      if (lastSeq <= current && nextSurface <= currentSurface) return
      const meta: Record<string, unknown> = {
        ...page.meta,
        last_seq: Math.max(current, lastSeq),
        updated: new Date().toISOString(),
      }
      if (nextSurface > currentSurface) meta.last_surface_seq = nextSurface
      await writePage(path, meta, page.body)
    })
  }

  /**
   * Rebuild every Daily Digest from the Session Records. Daily pages are
   * derived: the session list, title and one-line synopsis come from the
   * records, while the existing topic list is preserved because it is the only
   * record of which topics were actually touched on that date. Digests with no
   * sessions left are removed. Explicit user repair only.
   */
  async rebuildDaily(): Promise<number> {
    this.assertOpen()
    const sessions = this.all().filter((card) => card.kind === 'session')
    const byDate = new Map<string, SessionEntry[]>()
    const topicsByDate = new Map<string, Set<string>>()
    const digests = new Map(this.all().filter((card) => card.kind === 'daily').map((card) => [card.date, card]))
    for (const card of sessions) {
      const page = await readPage(card.path)
      if (!page) continue
      const id =
        typeof page.meta.session_id === 'string'
          ? page.meta.session_id
          : (card.sessionId ?? basename(card.ref, '.md'))
      const title = typeof page.meta.title === 'string' ? page.meta.title : card.title
      const synopsis = typeof page.meta.synopsis === 'string' ? page.meta.synopsis : ''
      const dates = strings(page.meta.dates)
      const list = dates.length > 0 ? dates : [typeof page.meta.date === 'string' ? page.meta.date : card.date]
      for (const date of list) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
        const entries = byDate.get(date) ?? []
        if (!entries.some((entry) => entry.id === id)) {
          entries.push({ id, title, one_line: oneLine(synopsis, 120), record: card.ref })
        }
        byDate.set(date, entries)
        const topics = topicsByDate.get(date) ?? new Set<string>()
        for (const topic of strings(page.meta.topics)) topics.add(topic)
        topicsByDate.set(date, topics)
      }
    }
    for (const [date, card] of digests) {
      const page = await readPage(card.path)
      if (!page) continue
      const topics = topicsByDate.get(date) ?? new Set<string>()
      for (const topic of strings(page.meta.topics)) topics.add(topic)
      topicsByDate.set(date, topics)
    }
    let written = 0
    for (const [date, entries] of byDate) {
      entries.sort((a, b) => a.id.localeCompare(b.id))
      const topics = [...(topicsByDate.get(date) ?? [])].sort()
      const path = this.dailyPath('', date)
      await this.withLock(path, async () => {
        await writePage(
          path,
          { type: 'daily', date, sessions: entries, topics },
          this.renderDaily(date, entries, topics),
        )
      })
      written++
    }
    for (const [date, card] of digests) {
      if (byDate.has(date)) continue
      await this.withLock(card.path, async () => {
        await unlink(card.path).catch(() => {})
      })
    }
    await this.refresh()
    return written
  }

  /** Rebuild the derived pages and the in-memory index; explicit repair only. */
  async repair(): Promise<{ cards: number; daily: number; topics: number; sessions: number }> {
    this.assertOpen()
    await this.refresh()
    const daily = await this.rebuildDaily()
    const topics = await this.migrateTopicStates()
    const sessions = await this.rebuildSessionTopicIndexes()
    return { cards: this.all().length, daily, topics, sessions }
  }

  /**
   * Add the Session Topic Index to every Session Record that predates ADR-0022.
   *
   * The index is normally written with the section that produced it. Pages
   * recorded before ADR-0022 have their sections but no `## 主题` block, and an
   * ended session never compiles again — so without this they would stay
   * without an index forever. Everything here is derived data: topic names come
   * from each section's own `**涉及主题**` line, and the conclusion text is
   * looked up from the Topic Note that section left behind, so no model runs and
   * re-running is idempotent.
   */
  async rebuildSessionTopicIndexes(): Promise<number> {
    this.assertOpen()
    // ref#anchor -> topic name -> note, from what the attachments already recorded.
    const notes = new Map<string, Map<string, string>>()
    const remember = (ref: string, name: string, note: string): void => {
      const key = ref.toLowerCase()
      const bucket = notes.get(key) ?? new Map<string, string>()
      bucket.set(name.toLowerCase(), note)
      notes.set(key, bucket)
    }
    for (const card of this.all()) {
      if (card.kind !== 'topic') continue
      const page = await readPage(card.path)
      if (!page) continue
      if (card.inInbox) {
        for (const occurrence of ((page.meta.occurrences as unknown[] | undefined) ?? []) as TopicOccurrence[]) {
          if (typeof occurrence?.session === 'string') remember(occurrence.session, card.title, occurrence.note)
        }
        continue
      }
      for (const line of topicNoteLines(page.body)) {
        // `- 2026-12-01 · note · ← sessions/x.md#s3`
        const match = line.match(/^- .+? · (.+?) · ← (.+)$/)
        if (!match) continue
        remember(match[2], card.title, match[1])
      }
    }
    if (notes.size === 0) return 0

    let rebuilt = 0
    for (const card of this.all()) {
      if (card.kind !== 'session') continue
      await this.withLock(card.path, async () => {
        const page = await readPage(card.path)
        if (!page) return
        const entries: Array<{ name: string; note: string; anchor: string }> = []
        for (const section of recordSections(page.body)) {
          const line = section.body.match(/^\*\*涉及主题\*\*:\s*(.+)$/m)
          if (!line) continue
          for (const raw of line[1].split('、')) {
            const name = raw.trim()
            if (!name) continue
            const note = notes.get(`${card.ref}#${section.anchor}`.toLowerCase())?.get(name.toLowerCase())
            if (!note) continue
            entries.push({ name, note, anchor: section.anchor })
          }
        }
        if (entries.length === 0) return
        const next = withTopicIndex(page.body, entries)
        if (next === page.body.replace(/\r\n/g, '\n')) return
        await writePage(card.path, page.meta, next)
        rebuilt++
      })
    }
    if (rebuilt > 0) await this.refresh(join(this.wsDir(''), 'sessions'))
    return rebuilt
  }

  /**
   * Give every Topic Page a Topic State, without calling a model (ADR-0022 §7).
   *
   * Pages that already carry a synthesized state are left alone; the rest get
   * the deterministic placeholder, so the UI stops showing a pure append log
   * immediately and the real synthesis happens on the topic's next compile.
   * Idempotent, so `repair` and the panel button can call it freely.
   */
  async migrateTopicStates(): Promise<number> {
    this.assertOpen()
    let migrated = 0
    const topics = this.all().filter((card) => card.kind === 'topic' && !card.inInbox)
    for (const card of topics) {
      await this.withLock(card.path, async () => {
        const page = await readPage(card.path)
        if (!page) return
        const current = topicStateOf(page.body)
        if (current.conclusions.length > 0 && !isPlaceholderState(current)) return
        const state = placeholderTopicState(countTopicNotes(page.body))
        const body = withTopicState(page.body, state)
        if (body === page.body.replace(/\r\n/g, '\n')) return
        await writePage(
          card.path,
          {
            ...page.meta,
            synopsis: topicSynopsis(state, oneLine(card.synopsis, 200)),
            state_through: countTopicNotes(body),
            updated: toDateKey(Date.now()),
          },
          body,
        )
        migrated++
      })
    }
    if (migrated > 0) await this.refresh(join(this.wsDir(''), 'topics'))
    return migrated
  }

  /**
   * The Topic States a compiler should be handed for this chunk (ADR-0022 §5).
   *
   * Two sets, unioned: topics whose names/aliases appear in the transcript
   * (approximate pre-matching), and topics whose `state_through` lags their note
   * count — i.e. notes accrued since the last synthesis, which pre-matching may
   * have missed. `missed` carries those notes verbatim, since they are not in
   * this chunk's transcript and the compiler could not see them otherwise.
   */
  async topicStatesFor(
    cwd: string,
    transcript: string,
    limit = 6,
  ): Promise<Array<{ name: string; state: TopicStateInput; notes: number; missed: string[] }>> {
    const haystack = transcript.toLowerCase()
    const out: Array<{ name: string; state: TopicStateInput; notes: number; missed: string[] }> = []
    const seen = new Set<string>()
    for (const card of this.visible()) {
      if (card.kind !== 'topic' || card.inInbox) continue
      const page = await readPage(card.path)
      if (!page) continue
      const state = topicStateOf(page.body)
      if (state.conclusions.length === 0) continue
      const noteLines = topicNoteLines(page.body)
      const notes = noteLines.length
      const through = typeof page.meta.state_through === 'number' ? page.meta.state_through : undefined
      const names = [card.title, ...card.aliases].filter((name) => name.trim().length >= 2)
      const mentioned = names.some((name) => haystack.includes(name.toLowerCase()))
      // A page with no recorded watermark predates ADR-0022; treat it as caught
      // up so an unrelated chunk does not drag every old topic into the prompt.
      const behind = through !== undefined && notes > through
      if (!mentioned && !behind) continue
      if (seen.has(card.ref)) continue
      seen.add(card.ref)
      const missed = through !== undefined && notes > through ? noteLines.slice(through) : []
      out.push({ name: card.title, state, notes, missed })
      if (out.length >= limit) break
    }
    return out
  }

  /**
   * Physically delete this workspace's memory pages. User-triggered only
   * (ADR-0018). The store is closed first; in-flight writes are waited for and
   * then rejected, so a compile cannot recreate files after the purge. The hub
   * must discard this store and create a fresh one for later sessions.
   */
  async purge(): Promise<string> {
    this.assertOpen()
    this.closed = true
    await this.drainLocks()
    for (const name of ['sessions', 'daily', 'topics', 'inbox', 'contracts', '.locks']) {
      await rm(join(this.root, name), { recursive: true, force: true })
    }
    // Legacy metadata inside a store root, if the user pointed at an old layout.
    await rm(join(this.root, 'workspaces.json'), { force: true })
    await rm(join(this.root, 'global'), { recursive: true, force: true })
    this.cards = new Map()
    return this.root
  }
}

/** Read a Topic State out of untrusted frontmatter without trusting its shape. */
function topicStateFromUnknown(value: unknown): TopicStateInput | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const conclusions = strings(raw.conclusions).map((line) => line.trim()).filter((line) => line.length > 0)
  const openThreads = strings(raw.open_threads).map((line) => line.trim()).filter((line) => line.length > 0)
  if (conclusions.length === 0 && openThreads.length === 0) return undefined
  return { conclusions, openThreads }
}

/** Read the pending-effects list from frontmatter without trusting its shape. */
function pendingOf(meta: Record<string, unknown>): PendingEffect[] {
  const raw = Array.isArray(meta.pending_effects) ? meta.pending_effects : []
  const out: PendingEffect[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const value = item as Record<string, unknown>
    if (typeof value.key !== 'string' || typeof value.ref !== 'string' || typeof value.date !== 'string') continue
    const topics: PendingTopic[] = []
    for (const topic of Array.isArray(value.topics) ? value.topics : []) {
      if (!topic || typeof topic !== 'object') continue
      const t = topic as Record<string, unknown>
      if (typeof t.name !== 'string' || typeof t.note !== 'string') continue
      const state = topicStateFromUnknown(t.state)
      const covered = typeof t.covered === 'number' && Number.isSafeInteger(t.covered) && t.covered >= 0 ? t.covered : undefined
      topics.push({
        name: t.name,
        note: t.note,
        ...(typeof t.refuted === 'string' ? { refuted: t.refuted } : {}),
        ...(state ? { state } : {}),
        ...(covered !== undefined ? { covered } : {}),
      })
    }
    const contracts: PendingContract[] = []
    for (const contract of Array.isArray(value.contracts) ? value.contracts : []) {
      if (!contract || typeof contract !== 'object') continue
      const c = contract as Record<string, unknown>
      if (typeof c.text !== 'string' || typeof c.reason !== 'string') continue
      contracts.push({ text: c.text, reason: c.reason })
    }
    out.push({ key: value.key, ref: value.ref, date: value.date, topics, contracts })
  }
  return out
}

/** Split a Session Record body into its frozen Record Sections, in order. */
function recordSections(body: string): Array<{ anchor: string; body: string }> {
  const chunks = body.replace(/\r\n/g, '\n').split(/(?=<a id="s\d+"><\/a>)/)
  const out: Array<{ anchor: string; body: string }> = []
  for (const chunk of chunks) {
    const match = chunk.match(/^<a id="(s\d+)"><\/a>\n?/)
    if (!match) continue
    out.push({ anchor: match[1], body: chunk.slice(match[0].length) })
  }
  return out
}

/**
 * Flatten one Record Section for the checkpoint card: the heading and the
 * trailing topic list repeat information the card states once.
 */
function sectionExcerpt(body: string): string {
  return body
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0 && !line.startsWith('## §') && !line.startsWith('**涉及主题**'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Clip card text at a line boundary when possible, always marking the cut. */
function clipCardText(text: string, max: number): string {
  const clean = text.trim()
  if (clean.length <= max) return clean
  const head = clean.slice(0, Math.max(0, max - 1))
  const line = head.lastIndexOf('\n')
  const cut = line > max * 0.6 ? head.slice(0, line) : head
  return `${cut.trimEnd()}…`
}

/** Replace the Synopsis block, leaving every frozen Record Section untouched. */
function withSynopsis(body: string, synopsis: string): string {
  const normalized = body.replace(/\r\n/g, '\n')
  const head = normalized.indexOf('## Synopsis')
  const text = synopsis.trim()
  if (head < 0) return `## Synopsis\n\n${text}\n\n${normalized.trimStart()}`
  const anchor = normalized.indexOf('<a id="s', head)
  const heading = normalized.indexOf('\n## ', head + 1)
  const cut =
    anchor >= 0 ? anchor : heading >= 0 ? heading + 1 : normalized.length
  const prefix = normalized.slice(0, head)
  const tail = normalized.slice(cut)
  return `${prefix}## Synopsis\n\n${text}\n\n${tail.replace(/^\n+/, '')}`
}

/** Merge overlapping/adjacent seq intervals into a canonical sorted list. */
export function normalizeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  const sorted = ranges
    .filter(([from, to]) => Number.isSafeInteger(from) && Number.isSafeInteger(to) && to >= from)
    .sort((a, b) => a[0] - b[0])
  const out: Array<[number, number]> = []
  for (const [from, to] of sorted) {
    const last = out[out.length - 1]
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to)
    else out.push([from, to])
  }
  return out
}

/** Compiled seq intervals of a page; legacy pages fall back to the high-water mark. */
export function rangesOf(meta: Record<string, unknown>): Array<[number, number]> {
  if (Array.isArray(meta.compiled_ranges)) {
    const parsed = (meta.compiled_ranges as unknown[])
      .filter((r): r is [number, number] => Array.isArray(r) && r.length === 2 && typeof r[0] === 'number' && typeof r[1] === 'number')
      .map((r) => [r[0], r[1]] as [number, number])
    if (parsed.length > 0) return normalizeRanges(parsed)
  }
  const through = typeof meta.compiled_through === 'number' ? meta.compiled_through : 0
  return through > 0 ? [[0, through]] : []
}

/** Whether `seq` is already covered by a compiled interval. */
export function covered(ranges: Array<[number, number]>, seq: number): boolean {
  return ranges.some(([from, to]) => seq >= from && seq <= to)
}

/** One Topic Inbox occurrence line. */
function occurrenceLine(o: TopicOccurrence): string {
  return `- ${o.date} · ${o.note}${o.refuted ? `（推翻：${o.refuted}）` : ''} · ← ${o.session}`
}

/** One occurrence per Record Section; re-attaching the same section replaces its note. */
function upsertOccurrence(occurrences: TopicOccurrence[], next: TopicOccurrence): TopicOccurrence[] {
  const index = occurrences.findIndex((o) => o.session === next.session)
  if (index < 0) return [...occurrences, next]
  const out = [...occurrences]
  out[index] = next
  return out
}

/** Prefix of a Topic State block that was assembled from notes instead of synthesized. */
export const TOPIC_STATE_PLACEHOLDER = '（待综合'

/**
 * Merge this section's topic lines into the Session Topic Index, a `## 主题`
 * section between the Synopsis and the first Record Section (ADR-0022 §1).
 * One line per topic: the latest conclusion wins, so a topic the session
 * returns to twice still occupies one line.
 */
export function withTopicIndex(
  body: string,
  entries: Array<{ name: string; note: string; anchor: string }>,
): string {
  if (entries.length === 0) return body
  const normalized = body.replace(/\r\n/g, '\n')
  const marker = '## 主题'
  const start = normalized.indexOf(`\n${marker}`)
  const existing: Array<{ name: string; note: string; anchor: string }> = []
  if (start >= 0) {
    const afterHeading = normalized.indexOf('\n', start + 1)
    const next = afterHeading < 0 ? -1 : normalized.indexOf('\n## ', afterHeading + 1)
    const section = afterHeading < 0 ? '' : normalized.slice(afterHeading + 1, next < 0 ? normalized.length : next)
    for (const line of section.split(/\r?\n/)) {
      const match = line.match(/^- (.+?) — (.+?) · ← #?(s\d+)$/)
      if (match) existing.push({ name: match[1], note: match[2], anchor: match[3] })
    }
  }
  const merged = [...existing]
  for (const entry of entries) {
    const at = merged.findIndex((line) => line.name.toLowerCase() === entry.name.toLowerCase())
    if (at >= 0) merged[at] = entry
    else merged.push(entry)
  }
  const block = `${marker}\n\n${merged.map((line) => `- ${line.name} — ${line.note} · ← #${line.anchor}`).join('\n')}`
  const rest = stripSection(normalized, '主题')
  // Place it right after the Synopsis, before the first Record Section anchor.
  const anchorAt = rest.indexOf('<a id="s')
  const head = anchorAt >= 0 ? rest.slice(0, anchorAt).trimEnd() : rest.trimEnd()
  const tail = anchorAt >= 0 ? rest.slice(anchorAt) : ''
  return tail ? `${head}\n\n${block}\n\n${tail}` : `${head}\n\n${block}\n`
}

/** Remove a `## <heading>` section, returning the remainder (used before re-inserting). */
function stripSection(body: string, heading: string): string {
  const normalized = body.replace(/\r\n/g, '\n')
  const start = normalized.indexOf(`\n## ${heading}`)
  if (start < 0) return normalized
  // Stop at the next heading or at the first Record Section anchor, whichever
  // comes first: an anchor line belongs to the section below it, not above.
  const candidates = [normalized.indexOf('\n## ', start + 1), normalized.indexOf('\n<a id="s', start + 1)]
  const next = candidates.filter((at) => at >= 0).sort((a, b) => a - b)[0]
  if (next === undefined) return normalized.slice(0, start)
  return `${normalized.slice(0, start)}${normalized.slice(next)}`
}

/** Whether a Topic State is still the deterministic placeholder rather than a synthesis. */
export function isPlaceholderState(state: TopicStateInput | undefined): boolean {
  return !state || state.conclusions.every((line) => line.startsWith(TOPIC_STATE_PLACEHOLDER))
}

/** The one-line synopsis a Topic Page should carry: its current conclusion (ADR-0022). */
export function topicSynopsis(state: TopicStateInput | undefined, fallback: string): string {
  if (!state || isPlaceholderState(state)) return fallback
  const first = state.conclusions.find((line) => line.trim().length > 0)
  return first ? oneLine(first, 200) : fallback
}

/** Rewrite one `## <heading>` section's body, creating the section when absent. */
function replaceSection(body: string, heading: string, lines: string[]): string {
  const normalized = body.replace(/\r\n/g, '\n')
  const marker = `## ${heading}`
  const content = lines.length > 0 ? lines.join('\n') : '（暂无）'
  const start = normalized.indexOf(marker)
  if (start < 0) {
    const head = normalized.trimEnd()
    return `${head ? `${head}\n\n` : ''}${marker}\n\n${content}\n`
  }
  const afterHeading = normalized.indexOf('\n', start)
  if (afterHeading < 0) return `${normalized}\n\n${content}\n`
  const next = normalized.indexOf('\n## ', afterHeading + 1)
  const end = next < 0 ? normalized.length : next
  const tail = next < 0 ? '\n' : normalized.slice(end)
  return `${normalized.slice(0, afterHeading + 1)}\n${content}${next < 0 ? '\n' : ''}${next < 0 ? '' : tail.replace(/^\n+/, '\n')}`
}

/** Drop one `## <heading>` section entirely, keeping the rest of the page. */
function dropSection(body: string, heading: string): string {
  const normalized = body.replace(/\r\n/g, '\n')
  const marker = `## ${heading}`
  const start = normalized.indexOf(marker)
  if (start < 0) return normalized
  const next = normalized.indexOf('\n## ', start + marker.length)
  const end = next < 0 ? normalized.length : next
  return `${normalized.slice(0, start)}${next < 0 ? '' : normalized.slice(next + 1)}`.trimEnd() + '\n'
}

/**
 * Write a Topic State onto a Topic Page body (ADR-0022 §3). The two rewritable
 * blocks always sit above `## 笔记`, which stays as the immutable evidence trail.
 */
export function withTopicState(body: string, state: TopicStateInput): string {
  const bullets = (lines: string[]): string[] =>
    lines.map((line) => line.trim()).filter((line) => line.length > 0).map((line) => `- ${line}`)
  const block = (heading: string, lines: string[]): string => {
    const content = bullets(lines)
    return `## ${heading}\n\n${content.length > 0 ? content.join('\n') : '（暂无）'}`
  }
  const normalized = dropSection(dropSection(body, '当前结论'), '未决线').trimEnd()
  const stateBlock = `${block('当前结论', state.conclusions)}\n\n${block('未决线', state.openThreads)}`
  const notesAt = normalized.indexOf('\n## 笔记')
  if (notesAt < 0) return `${normalized}\n\n${stateBlock}\n`
  const head = normalized.slice(0, notesAt).trimEnd()
  const rest = normalized.slice(notesAt).trimStart()
  return `${head}\n\n${stateBlock}\n\n${rest}\n`
}

/** Read the Topic State back out of a Topic Page body. */
export function topicStateOf(body: string): TopicStateInput {
  const read = (heading: string): string[] => {
    const normalized = body.replace(/\r\n/g, '\n')
    const marker = `## ${heading}`
    const start = normalized.indexOf(marker)
    if (start < 0) return []
    const afterHeading = normalized.indexOf('\n', start)
    if (afterHeading < 0) return []
    const next = normalized.indexOf('\n## ', afterHeading + 1)
    const end = next < 0 ? normalized.length : next
    return normalized
      .slice(afterHeading + 1, end)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('- '))
      .map((line) => line.slice(2).trim())
      .filter((line) => line.length > 0 && line !== '（暂无）')
  }
  return { conclusions: read('当前结论'), openThreads: read('未决线') }
}

/** How many Topic Notes a Topic Page body holds; the unit of `state_through` (ADR-0022). */
export function countTopicNotes(body: string): number {
  return topicNoteLines(body).length
}

/** The `## 笔记` bullets of a Topic Page, in document order. */
export function topicNoteLines(body: string): string[] {
  const normalized = body.replace(/\r\n/g, '\n')
  const start = normalized.indexOf('## 笔记')
  if (start < 0) return []
  const afterHeading = normalized.indexOf('\n', start)
  if (afterHeading < 0) return []
  const next = normalized.indexOf('\n## ', afterHeading + 1)
  const end = next < 0 ? normalized.length : next
  return normalized
    .slice(afterHeading + 1, end)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
}

/** Deterministic Topic State for a page whose notes were never synthesized (ADR-0022 §7). */
export function placeholderTopicState(notes: number): TopicStateInput {
  const detail = notes > 0 ? `由 ${notes} 条笔记自动汇总` : '暂无笔记'
  return { conclusions: [`${TOPIC_STATE_PLACEHOLDER} · ${detail}）`], openThreads: [] }
}

/**
 * Add lines under `## <heading>` without touching other sections; create the
 * section when absent and replace the placeholder `（暂无）`. Used to revise a
 * Topic Page incrementally and keep 「被推翻的结论」 alive (ADR-0011).
 */
function addSectionLines(body: string, heading: string, lines: string[]): string {
  if (lines.length === 0) return body
  const normalized = body.replace(/\r\n/g, '\n')
  const marker = `## ${heading}`
  const start = normalized.indexOf(marker)
  if (start < 0) {
    return `${normalized.trimEnd()}\n\n${marker}\n\n${lines.join('\n')}\n`
  }
  const afterHeading = normalized.indexOf('\n', start)
  const next = normalized.indexOf('\n## ', afterHeading + 1)
  const end = next < 0 ? normalized.length : next
  const section = normalized.slice(afterHeading + 1, end)
  const fresh = lines.filter((line) => !section.includes(line))
  if (fresh.length === 0) return normalized
  const base = section.replace(/^\s*（暂无）\s*$/m, '').trimEnd()
  const merged = `${base}${base ? '\n' : ''}${fresh.join('\n')}`
  const suffix = next < 0 ? '\n' : normalized.slice(end)
  return `${normalized.slice(0, afterHeading + 1)}${merged}${suffix}`
}

/** Filename-safe session id (session ids are untrusted strings). */
export function safeName(id: string): string {
  const cleaned = id.replace(/[^A-Za-z0-9._-]+/g, '_')
  const base = cleaned.length > 0 ? cleaned : pathHash(id)
  // A sanitized id may collide with another id (`a/b` and `a_b`). Keep the
  // readable prefix, but add a stable hash whenever sanitization changed it.
  const stable = cleaned === id ? base : `${base}-${pathHash(id).slice(0, 6)}`
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stable) ? `s-${stable}` : stable
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = []
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    // Cross-process lock directories are plugin metadata, not memory pages.
    if (entry.name === '.locks') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else out.push(full)
  }
  return out
}
