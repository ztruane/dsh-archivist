/**
 * Compaction rescue state (ADR-0009): after a compaction, the shadowed raw
 * excerpt is injected until the compiled Record Section lands, and is cleared
 * only once the model has answered past the compaction event. Kept separate
 * from the plugin entry point so the timing rules are unit-testable.
 * @module ./rescue.ts
 */

export interface RescueState {
  compactionId: string
  /** Seq of the last event when the rescue began; a later assistant message clears it. */
  seq: number
  /** Deterministic excerpt of the shadowed events, shown until the compile lands. */
  raw: string
  /** Compiled Record Sections, in arrival order. */
  compiled: string[]
}

export class Rescues {
  private readonly states = new Map<string, RescueState>()

  /** Start (or replace) the rescue for one session; a newer compaction wins. */
  begin(sessionId: string, compactionId: string, seq: number, raw: string): void {
    this.states.set(sessionId, { compactionId, seq, raw, compiled: [] })
  }

  /**
   * Attach a compiled section to the rescue it belongs to. A compile that
   * lands after a newer compaction started is ignored.
   * @returns whether the section belonged to the current rescue.
   */
  replace(sessionId: string, compactionId: string, text: string): boolean {
    const current = this.states.get(sessionId)
    if (!current || current.compactionId !== compactionId) return false
    current.compiled.push(text)
    return true
  }

  /**
   * Clear the rescue once the model has responded past the compaction event.
   * A response at or before that seq belongs to the pre-compaction turn and
   * must not consume the rescue.
   * @returns whether a rescue was cleared.
   */
  clear(sessionId: string, seq: number): boolean {
    const current = this.states.get(sessionId)
    if (!current || !Number.isFinite(seq) || seq <= current.seq) return false
    this.states.delete(sessionId)
    return true
  }

  drop(sessionId: string): void {
    this.states.delete(sessionId)
  }

  get(sessionId: string): RescueState | undefined {
    return this.states.get(sessionId)
  }

  get size(): number {
    return this.states.size
  }
}
