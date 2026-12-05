/**
 * Memory-driven compaction backend (ADR-0021).
 *
 * `BasicCompactionEngine` owns the trigger policy, retention, durable
 * compaction transaction and context-overflow recovery. This subclass changes
 * only what replaces the shadowed range: instead of a fresh generic summary it
 * compiles the range into the workspace memory wiki first, then puts a small
 * Memory Checkpoint card into the context. The card carries the session
 * synopsis, the latest Record Sections, topic refs and a `memory_read` pointer;
 * the next user message decides which pages are recalled in full.
 *
 * Compilation failure, cancellation, timeout, or a card that is not smaller
 * than the shadowed content falls back to the basic summarizer, so a memory
 * outage can never block compaction at the pressure threshold.
 * @module ./compaction.ts
 */
import { toolPairingBalancedAfter, toolPairingBalancedBefore, type CompactionResult } from '@deepseek-ai/dsh-compaction'
import { BasicCompactionEngine } from '@deepseek-ai/dsh-compaction-basic'
import { createUserMessage, type ContentBlock } from '@deepseek-ai/dsh-llm'
import z from '@deepseek-ai/schemastery'

/** The host half this engine needs; provided by `src/index.ts` as `ctx.memory`. */
export interface MemoryCompactionOptions {
  /** Upper bound for the card, in characters. */
  maxChars?: number
  /** Cancellation owned by the compaction request. */
  signal?: AbortSignal
}

export interface MemoryHost {
  /**
   * Compile the shadowed surface range into the current workspace's wiki and
   * return a compact checkpoint card. Resolves undefined when the workspace
   * has no Record yet or the range belongs to a child session.
   */
  compileCompaction(
    session: any,
    shadowedSeqs: number[],
    options?: MemoryCompactionOptions,
  ): Promise<string | undefined>
}

/** Extra configuration layered over the basic backend. */
export interface MemoryCompactionConfig {
  /** Fall back to the basic summary when memory compilation fails. Defaults to true. */
  memoryFallback?: boolean
  /** Maximum characters of the replacement card. Defaults to 2400. */
  cardMaxChars?: number
  /** Maximum wait for the memory compile before falling back. 0 disables the timeout. */
  compileTimeoutMs?: number
  /**
   * Token cap for the basic summarizer fallback. Defaults to 65536 rather than
   * the base 8192 because a reasoning model must emit its reasoning before the
   * summary text; an 8192 cap can end the call with no text at all.
   */
  maxTokens?: number
}

interface ResolvedMemoryOptions {
  memoryFallback: boolean
  cardMaxChars: number
  compileTimeoutMs: number
}

interface PendingCard {
  card: string
}

/** Result shape of the base `summarize()` hook; the card is a template, not an LLM call. */
interface MemorySummary {
  summary: ContentBlock[]
  provider: string
  model: string
}

/** Coerce the extra config the loader hands us; base validation happens in `super`. */
function memoryOptionsOf(config: MemoryCompactionConfig): ResolvedMemoryOptions {
  return {
    memoryFallback: config.memoryFallback !== false,
    cardMaxChars:
      typeof config.cardMaxChars === 'number' && Number.isFinite(config.cardMaxChars) && config.cardMaxChars >= 400
        ? Math.floor(config.cardMaxChars)
        : 2_400,
    compileTimeoutMs:
      typeof config.compileTimeoutMs === 'number' && Number.isFinite(config.compileTimeoutMs) && config.compileTimeoutMs >= 0
        ? Math.floor(config.compileTimeoutMs)
        : 60_000,
  }
}

/** Strip the memory-only fields before the base constructor validates its own keys. */
function baseConfigOf(config: MemoryCompactionConfig): Record<string, unknown> {
  const { memoryFallback: _memoryFallback, cardMaxChars: _cardMaxChars, compileTimeoutMs: _compileTimeoutMs, ...base } =
    config
  if (base.maxTokens === undefined) base.maxTokens = 65_536
  return base
}

export default class MemoryCompactionEngine extends BasicCompactionEngine {
  /** The base schema plus the memory-only knobs; the loader validates this shape. */
  static Config: any = z.intersect([
    BasicCompactionEngine.Config,
    z.object({
      memoryFallback: z.boolean().default(true).description('记忆编译失败时回退到普通摘要'),
      cardMaxChars: z.number().step(1).min(400).default(2_400).description('记忆检查点卡片的最大字符数'),
      compileTimeoutMs: z.number().step(1).min(0).default(60_000).description('等待记忆编译的上限（毫秒）；0 表示不设上限'),
    }),
  ])

  private readonly memoryOptions: ResolvedMemoryOptions
  /** One prepared card per session; compaction is serialized per session by the durable marker. */
  private readonly pending = new WeakMap<object, PendingCard>()

  constructor(ctx: any, config: MemoryCompactionConfig = {}) {
    super(ctx, baseConfigOf(config))
    this.memoryOptions = memoryOptionsOf(config)
  }

  /**
   * Compile the range into the wiki before replacing it, then let the base
   * engine run its normal transaction. A range without a prepared card keeps
   * the base summarizer, which is also the fallback path.
   */
  override async compactRegion(
    start: number,
    end: number,
    agent: any,
    signal?: AbortSignal,
  ): Promise<CompactionResult> {
    const session = agent?.session
    const card = session ? await this.prepareCard(session, start, end, signal) : undefined
    if (card === undefined) return super.compactRegion(start as any, end as any, agent, signal)
    this.pending.set(session, { card })
    try {
      return await super.compactRegion(start as any, end as any, agent, signal)
    } finally {
      this.pending.delete(session)
    }
  }

  /** The base calls this during the transaction; a prepared card replaces the summary call. */
  protected override async summarize(input: any, agent: any, signal?: AbortSignal): Promise<MemorySummary> {
    const pending = this.pending.get(agent?.session)
    if (!pending) return super.summarize(input, agent, signal)
    signal?.throwIfAborted()
    return {
      summary: [{ type: 'text', text: pending.card }],
      provider: 'dsh-archivist',
      model: 'wiki-checkpoint',
    }
  }

  /** Compile the newest state of the selected range, or undefined to fall back. */
  private async prepareCard(
    session: any,
    start: number,
    end: number,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const host = this.memoryHost()
    if (!host) return undefined
    const nodes: number[] | undefined = session?.surface?.nodes
    if (!Array.isArray(nodes)) return undefined
    const startIdx = nodes.indexOf(start)
    const endIdx = nodes.indexOf(end)
    if (startIdx < 0 || endIdx < startIdx) return undefined
    try {
      if (!toolPairingBalancedBefore(session, start as any) || !toolPairingBalancedAfter(session, end as any)) return undefined
    } catch {
      // A corrupt surface is the base engine's error to report.
      return undefined
    }
    const shadowed = nodes.slice(startIdx, endIdx + 1)
    const shadowedTokens = this.shadowedTokens(session, shadowed)
    if (shadowedTokens === undefined || shadowedTokens <= 0) return undefined

    const compileSignal = this.compileSignal(signal)
    try {
      const card = await host.compileCompaction(session, shadowed, {
        maxChars: this.memoryOptions.cardMaxChars,
        signal: compileSignal,
      })
      if (!card || card.trim().length === 0) return undefined
      if (!this.fits(card, shadowedTokens)) {
        this.log('memory compaction: card is not smaller than the shadowed range; using the basic summary')
        return undefined
      }
      return card.trim()
    } catch (error) {
      if (!this.memoryOptions.memoryFallback) throw error
      this.log(`memory compaction: compile failed, using the basic summary (${messageOf(error)})`)
      return undefined
    }
  }

  /** Combine the request signal with the configured memory-compile timeout. */
  private compileSignal(signal?: AbortSignal): AbortSignal | undefined {
    const ms = this.memoryOptions.compileTimeoutMs
    if (ms <= 0) return signal
    const timeout = AbortSignal.timeout(ms)
    return signal ? AbortSignal.any([signal, timeout]) : timeout
  }

  /** Sum the token meter's prices for the selected surface nodes. */
  private shadowedTokens(session: any, shadowed: number[]): number | undefined {
    const meter = this.ctx.get('tokenMeter')
    if (typeof meter?.measure !== 'function') return undefined
    const measurement = meter.measure(session)
    if (!Array.isArray(measurement?.nodes)) return undefined
    const wanted = new Set(shadowed)
    let total = 0
    for (const node of measurement.nodes) {
      if (wanted.has(node.seq)) total += Number(node.tokens) || 0
    }
    return total
  }

  /**
   * The base engine wraps the card in its checkpoint preamble and tags. Price
   * the text plus a fixed framing margin so a card that would fail the base's
   * shrink check is never chosen.
   */
  private fits(card: string, shadowedTokens: number): boolean {
    const meter = this.ctx.get('tokenMeter')
    if (typeof meter?.estimateMessage !== 'function') return true
    const message = createUserMessage({
      content: [{ type: 'text', text: card }],
      source: { kind: 'user' },
    })
    return meter.estimateMessage(message) + 160 < shadowedTokens
  }

  /** The host service is optional: without the memory plugin the engine stays a basic backend. */
  private memoryHost(): MemoryHost | undefined {
    try {
      return this.ctx.get('memory') as MemoryHost | undefined
    } catch {
      return undefined
    }
  }

  private log(message: string): void {
    try {
      this.ctx.logger?.warn?.(message)
    } catch {
      // Logging must never affect the compaction transaction.
    }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
