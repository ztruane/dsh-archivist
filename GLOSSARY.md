# dsh Memory

一个 dsh（DeepSeek Harness）插件：把会话编译成本地 Markdown 记忆 wiki，按需渐进召回，并让长期契约始终可见。

## Language

**Memory**:
A durable unit of context derived from past sessions and available for recall in later sessions.
_Avoid_: history, context, knowledge

**Workspace**:
The working directory (cwd) that owns one memory store. Every **Session Record**, **Daily Digest**, **Topic Page**, **Topic Inbox** entry, and **Contract** belongs to exactly one Workspace, and the model can see no memory outside it.
_Avoid_: project scope, namespace, tenant

**Memory Root**:
The directory holding one Workspace's Markdown memory. An empty `root` setting means `<workspace>/.memory`; a relative path resolves inside the workspace; an absolute path or `~` is a shared base partitioned per workspace under `ws-<hash>`. Changing it switches the active store immediately and never moves or deletes the old files.
_Avoid_: data dir, storage path, cwd

**Forgetting**:
The decay of a **Memory**'s priority for recall and injection into the model context; it never deletes the underlying source.
_Avoid_: deletion, cleanup, purge

**Memory Index**:
The navigation layer of cards describing **Session Records**, **Daily Digests**, **Topic Pages**, and **Topic Inbox** entries, loaded before any detail page. **Contracts** are not part of this index.
_Avoid_: table of contents, catalog

**Daily Digest**:
A per-date rollup of the sessions that happened that day, linking to their **Session Records** and the **Topic Pages** they touched.
_Avoid_: daily log, journal

**Session Record**:
The authoritative compiled account of one session — goal, decisions, artifacts, open threads, and key excerpts — linking back to the raw session log.
_Avoid_: transcript, summary, episode

**Record Section**:
One frozen, anchor-addressable block appended to a **Session Record** at each **Ingestion Checkpoint**, covering exactly the seq range compiled at that checkpoint. Never rewritten after it is written.
_Avoid_: chunk, entry, revision

**Session Synopsis**:
The size-bounded block at the top of a **Session Record** that condenses all **Record Sections** into one overview of the session as a whole; the only part of the page that is rewritten, once per **Ingestion Checkpoint**. It answers "what happened in this session", never "what was decided about one topic".
_Avoid_: abstract, TL;DR, header

**Session Topic Index**:
The per-topic entries on a **Session Record** — one line per topic the session touched, each carrying that section's conclusion and a **Record Section** anchor. Written deterministically from the compiled `topics` of each section, never synthesized, so it cannot drift from the sections it points at. It answers "what did this session settle about topic X".
_Avoid_: topic summary, per-topic synopsis, thread

**Topic Page**:
A living synthesis of what is known about a topic across sessions, including contradictions and superseded conclusions.
_Avoid_: tag page, category

**Topic Note**:
One appended, immutable line on a **Topic Page** or **Topic Inbox** entry: the date, one sentence of what a single **Record Section** concluded about the topic, and the anchor it came from. Notes are the evidence trail; they are never rewritten.
_Avoid_: entry, log line, bullet

**Topic State**:
The rewritable block on a **Topic Page** holding what is currently known about the topic — current conclusions, open threads, and what has been superseded. Rebuilt by the compiler from the old state plus the **Topic Notes** not yet folded in (`state_through` counts notes), so it is derived data: `/memory repair` can recompute it from the notes alone.
_Avoid_: topic synopsis, abstract, summary

**Topic Inbox**:
The holding area for topics that have appeared exactly once; a topic is promoted to a full **Topic Page** only on a second occurrence in another session or **Record Section**, or on explicit user confirmation.
_Avoid_: draft, pending topic, staging

**Alias**:
A user- or LLM-proposed alternative name for a topic, stored in the **Topic Page** frontmatter and fed to the **Memory Router** as a matching signal.
_Avoid_: synonym, keyword, tag

**Contract**:
An explicit, durable rule, preference, or project convention that must hold across sessions; only user-declared, project-file-declared, or user-confirmed rules qualify.
_Avoid_: instruction, rule, preference, setting

**Contract Proposal**:
A candidate **Contract** detected by the compiler from conversation, or offered by the model; inert until the user confirms it. The only path by which conversation can create a Contract.
_Avoid_: draft contract, inferred rule

**Superseded Contract**:
A **Contract** the user has retracted or that lost a conflict to a newer one; kept on disk for audit, never injected.
_Avoid_: deleted contract, expired rule

**Ingestion**:
The asynchronous process of compiling raw session events into **Session Records**, **Daily Digests**, and **Topic Pages**.
_Avoid_: landing, sync, export, dump

**Ingestion Checkpoint**:
The moment the collector runs LLM-backed **Ingestion** on a bounded range of session events — primarily right after a compaction shadows that range, plus session idle and session end. Between checkpoints only deterministic, LLM-free increments are applied.
_Avoid_: trigger, batch, sync point

**Memory GC**:
The unified model for asynchronous **Ingestion**, marking, eviction, and index commit, inspired by Go's concurrent garbage collector.
_Avoid_: pipeline, background job, cleanup

**Hot Set**:
The set of **Memories** eligible for default recall and injection; **Forgetting** removes a memory from the **Hot Set** without deleting it.
_Avoid_: cache, active memory, working set

**Recall**:
The act of selecting **Memories** from the **Memory Index** and injecting them into the current model context, either as **Memory Cards** or as full detail.
_Avoid_: retrieval, search, load

**Memory Card**:
A compact, model-facing summary of a **Memory** — date, topics, synopsis, and links — injected by the **Memory Router** instead of the full page.
_Avoid_: snippet, preview, summary

**Standing Catalog**:
The size-capped, persistent list of **Memory Cards** for the **Hot Set** (recent **Daily Digests** plus the strongest **Topic Pages**) that is always in context regardless of any **Router** hit, and is re-published only when its content changes.
_Avoid_: skill catalog, memory list, overview

**Memory Router**:
The lightweight component that matches the current user message against the **Memory Index** and decides which **Memory Cards** to recall.
_Avoid_: retriever, matcher, selector

**Strength**:
A number in (0, 1] expressing how prominently a **Session Record** or **Topic Page** should be recalled: `2^(−Δt / S)`, where `S` is its **Half-life**. Decides hot / warm / cold tier membership; never applies to **Contracts**, **Daily Digests**, or pinned **Memories**.
_Avoid_: score, weight, importance

**Half-life**:
The number of days `S` a **Memory** takes for its **Strength** to halve; doubles on each **Touch** up to a configurable cap.
_Avoid_: decay rate, retention period

**Touch**:
An event that reinforces a **Memory**: the model reading the page via `memory_read`, or a new **Record Section** attached to the same **Topic Page** (strong); a **Memory Card** for it being injected by the **Memory Router** (weak).
_Avoid_: access, recall, usage

**Shadowed Seqs**:
The authoritative list of surface nodes a compaction removed from the model's view (`shadowedSeqs` on the `compaction/summary` session event), in surface order; the exact input of a compaction-triggered **Ingestion Checkpoint**.
_Avoid_: compacted range, hidden messages, summary span

**Pin**:
A user action that removes a **Memory** from decay entirely; the opposite of **Forgetting** and the primary manual override of the curve.
_Avoid_: favorite, star, bookmark

**Recall Cue**:
A phrase in the user message that signals the user expects a **Memory** to be recalled, such as “之前” or “上次”, even when no date or topic keyword matches.
_Avoid_: trigger word, hint

**Recall Budget**:
The maximum amount of **Memory Cards** or tokens the **Memory Router** may inject in one turn.
_Avoid_: token limit, context budget

**Memory Profile**:
A named, user-editable bundle of numeric settings (**Half-life** initial values and caps, **Standing Catalog** cap, tier thresholds, **Recall Budget**) such as Standard / Light / Long. A profile changes numbers only, never behaviour; one installation-level default, overridable per **Workspace**.
_Avoid_: mode, strategy, policy

**Redaction**:
The deterministic, regex-based scrub applied to event text at **Ingestion** before it reaches the compiler or disk; covers compiled pages only, never the raw session log.
_Avoid_: sanitization, filtering, masking

**Purge**:
The only physical deletion of **Memories**; always an explicit user action against one **Workspace**, never triggered by **Forgetting**, age, or workspace removal.
_Avoid_: cleanup, delete, GC
