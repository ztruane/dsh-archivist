/**
 * Ingestion (ADR-0009 / ADR-0010 / ADR-0011 / ADR-0018): turn session events
 * into Record Sections, a Session Synopsis, Topic attachments and Contract
 * Proposals. The deterministic half never calls a model; the compile half runs
 * only at an Ingestion Checkpoint.
 * @module ./ingest.ts
 */
import { BlockAssembler, createUserMessage } from '@deepseek-ai/dsh-llm';
import { redact } from './redact.js';
import { covered, rangesOf } from './store.js';
import { readPage, sessionEvents, toDateKey } from './util.js';
/** Characters of transcript per compile call. */
const CHUNK_CHARS = 50_000;
const TOOL_RESULT_CHARS = 400;
const MAX_SECTION_CHARS = 6_000;
/** The session overview stays short: per-topic conclusions live in the Topic Index (ADR-0022). */
const MAX_SYNOPSIS_CHARS = 120;
/** Budget for one rewritten Topic State, enough for conclusions + open threads. */
const MAX_TOPIC_STATE_CHARS = 600;
const MAX_RAW_RESCUE_CHARS = 4_000;
const SURFACE = new Set(['user/message', 'assistant/message', 'tool/result']);
/** Number of Record Sections a page's frontmatter declares. */
function sectionsOf(meta) {
    return typeof meta.sections === 'number' ? meta.sections : 0;
}
/**
 * Whether a Session Record's log may have grown past its compiled ranges,
 * judged from the frontmatter alone (no log read). Unknown coverage counts as
 * pending: a false positive only costs one log read, a false negative would
 * silently drop a session.
 */
export function hasPendingRange(meta) {
    const ranges = rangesOf(meta);
    const surface = meta.last_surface_seq;
    // New pages record the last content-bearing event. Non-surface events such
    // as turn/end or compaction bookkeeping create holes in the raw seq space;
    // they must not make a fully compiled session look pending forever.
    if (typeof surface === 'number' && Number.isSafeInteger(surface)) {
        if (ranges.length === 0)
            return sectionsOf(meta) === 0;
        return surface > ranges[ranges.length - 1][1];
    }
    const last = meta.last_seq;
    if (typeof last !== 'number' || !Number.isSafeInteger(last))
        return sectionsOf(meta) === 0;
    // Legacy pages have no surface watermark. Ignore the leading non-surface
    // gap before the first Record Section, but keep checking interior holes.
    let cursor = ranges.length > 0 ? ranges[0][0] : 0;
    for (const [from, to] of ranges) {
        if (from > cursor + 1)
            return true;
        cursor = Math.max(cursor, to);
    }
    return ranges.length === 0 ? sectionsOf(meta) === 0 : cursor < last;
}
/** Tool-call id → tool name, so tool results can be labelled in the transcript. */
function toolNames(events) {
    const names = new Map();
    for (const event of events) {
        if (event.type === 'tool/call')
            names.set(event.data.callId, event.data.name);
    }
    return names;
}
function textOf(blocks) {
    return (blocks ?? [])
        .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('\n');
}
/** True for user messages a human (or a delegating agent) typed, not runtime context snapshots. */
function isHumanMessage(event) {
    return event.type === 'user/message' && event.data?.source?.kind !== 'plugin';
}
/** Render events as a plain transcript for the compiler. */
export function renderTranscript(events, allEvents = events) {
    const names = toolNames(allEvents);
    const lines = [];
    for (const event of events) {
        if (!SURFACE.has(event.type))
            continue;
        if (event.type === 'user/message') {
            if (!isHumanMessage(event))
                continue;
            const text = textOf(event.data.content);
            if (text.trim())
                lines.push(`USER: ${text}`);
        }
        else if (event.type === 'assistant/message') {
            const message = event.data.message;
            const parts = [];
            for (const block of message?.content ?? []) {
                if (block.type === 'text' && block.text.trim())
                    parts.push(block.text);
                else if (block.type === 'tool-call')
                    parts.push(`[调用工具 ${block.name}(${block.arguments.slice(0, 200)})]`);
            }
            if (parts.length > 0)
                lines.push(`ASSISTANT: ${parts.join('\n')}`);
        }
        else {
            const message = event.data.message;
            const content = message?.content ?? [];
            const name = names.get(content[0]?.toolCallId) ?? 'tool';
            const body = textOf(content).slice(0, TOOL_RESULT_CHARS);
            if (body.trim())
                lines.push(`TOOL ${name}: ${body}${message?.isError ? ' (error)' : ''}`);
        }
    }
    return redact(lines.join('\n\n'));
}
function clipStrings(value, max, limit) {
    if (!Array.isArray(value))
        return [];
    return value
        .filter((v) => typeof v === 'string')
        .map((s) => redact(s.trim()).replace(/\s+/g, ' ').slice(0, max))
        .filter((s) => s.length > 0)
        .slice(0, limit);
}
/** Parse one `state` object from the compiler reply, bounded per ADR-0022 §4. */
function clipState(value) {
    if (!value || typeof value !== 'object')
        return undefined;
    const raw = value;
    const conclusions = clipStrings(raw.conclusions, 200, 6);
    const openThreads = clipStrings(raw.open_threads, 200, 6);
    if (conclusions.length === 0 && openThreads.length === 0)
        return undefined;
    // The ADR budgets the whole state at 600 chars, not each line: keep the first
    // conclusions that fit and drop whatever would push it over.
    let budget = MAX_TOPIC_STATE_CHARS;
    const fit = (lines) => {
        const out = [];
        for (const line of lines) {
            if (line.length > budget)
                break;
            budget -= line.length;
            out.push(line);
        }
        return out;
    };
    const kept = { conclusions: fit(conclusions), openThreads: fit(openThreads) };
    if (kept.conclusions.length === 0 && kept.openThreads.length === 0)
        return undefined;
    return kept;
}
/** Extract the first JSON object from a model reply that may carry prose around it. */
export function parseCompiled(text) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start)
        throw new Error('compiler returned no JSON object');
    const raw = JSON.parse(text.slice(start, end + 1));
    const section = raw.section ?? {};
    const topics = [];
    const seenTopics = new Set();
    for (const t of Array.isArray(raw.topics) ? raw.topics : []) {
        const name = redact(String(t?.name ?? '').trim()).replace(/\s+/g, ' ').slice(0, 40);
        const key = name.toLowerCase();
        if (!name || seenTopics.has(key))
            continue;
        seenTopics.add(key);
        const state = clipState(t?.state);
        topics.push({
            name,
            note: redact(String(t?.note ?? '').trim()).replace(/\s+/g, ' ').slice(0, 300),
            refuted: redact(String(t?.refuted ?? '').trim()).replace(/\s+/g, ' ').slice(0, 300) || undefined,
            ...(state ? { state } : {}),
        });
        if (topics.length >= 8)
            break;
    }
    const contract_candidates = (Array.isArray(raw.contract_candidates) ? raw.contract_candidates : [])
        .map((c) => ({
        text: redact(String(c?.text ?? '').trim()).replace(/\s+/g, ' ').slice(0, 500),
        reason: redact(String(c?.reason ?? '').trim()).replace(/\s+/g, ' ').slice(0, 300),
    }))
        .filter((c) => c.text.length > 0)
        .slice(0, 5);
    return {
        synopsis: redact(String(raw.synopsis ?? '').trim()).replace(/\s+/g, ' ').slice(0, MAX_SYNOPSIS_CHARS),
        section: {
            summary: redact(String(section.summary ?? '').trim()).replace(/\s+/g, ' ').slice(0, MAX_SECTION_CHARS),
            decisions: clipStrings(section.decisions, 500, 12),
            open_threads: clipStrings(section.open_threads, 500, 12),
            excerpts: clipStrings(section.excerpts, 400, 8),
        },
        topics,
        contract_candidates,
    };
}
const SYSTEM_PROMPT = '你是 dsh 记忆插件的编译器。任务是把一段 agent 对话日志编译成结构化记忆，供以后的会话按日期和主题召回。' +
    '只输出一个 JSON 对象：不要 markdown 代码块，不要任何解释。文本使用与对话相同的语言（默认简体中文）。' +
    '忠实记录当时怎么说，不要替对话修正结论；被后续推翻的说法原样保留。';
function userPrompt(transcript, oldSynopsis, topics, contracts, states = []) {
    const stateBlock = states.length > 0
        ? [
            '【已有主题的当前状态】（这些主题在本段里被提到，或上一次综合之后又积累了新笔记；',
            '  把它们与本段内容融合成新的 state：仍然成立的结论保留，被推翻的从 conclusions 移除并在 refuted 中说明）',
            ...states.map((s) => {
                const lines = [
                    `- ${s.name}：当前结论 ${s.state.conclusions.join(' / ') || '（无）'}；未决线 ${s.state.openThreads.join(' / ') || '（无）'}`,
                ];
                if (s.missed.length > 0) {
                    lines.push(`  尚未纳入综合的新笔记：`);
                    for (const line of s.missed)
                        lines.push(`  ${line}`);
                }
                return lines.join('\n');
            }),
            '',
        ]
        : [];
    return [
        '【已有主题候选】（topics.name 只能从中选择；确实不属于任何已有主题时才提议一个新名称，不超过 12 个字）',
        topics.length > 0 ? topics.map((t) => `- ${t}`).join('\n') : '- （暂无）',
        '',
        ...stateBlock,
        '【已有长期契约】（已存在的规则不要重复提议）',
        contracts.length > 0 ? contracts.map((c) => `- ${c}`).join('\n') : '- （暂无）',
        '',
        '【上一版会话梗概】（可能为空；synopsis 要把它与本段内容融合成新的整体梗概）',
        oldSynopsis || '（空）',
        '',
        '【对话日志】',
        transcript,
        '',
        '【输出 JSON 结构】',
        '{',
        `  "synopsis": "整个会话的梗概，不超过 ${MAX_SYNOPSIS_CHARS} 字。只回答“这个会话整体做了什么”，不要把某个主题的结论塞进来",`,
        '  "section": {',
        '    "summary": "本段对话的梗概，不超过 200 字",',
        '    "decisions": ["本段达成的决策，每条一句；没有则为空数组"],',
        '    "open_threads": ["未完成的事项、待办、悬而未决的问题"],',
        '    "excerpts": ["值得逐字保留的关键原文（用户的明确要求、重要结论），最多 3 条，每条不超过 200 字"]',
        '  },',
        '  "topics": [{"name": "主题名", "note": "本段对该主题的一句话结论", "refuted": "本段明确推翻了该主题下的哪条旧结论；没有则留空字符串", "state": "该主题的当前结论与未决线；仅当上面给出了该主题的当前状态时才需要输出"}],',
        '  "contract_candidates": [{"text": "用户表达的、应跨会话长期遵守的规则或偏好，写成陈述句", "reason": "为什么判断它是长期规则而不是一次性要求"}]',
        '}',
        'state 的形状：{"conclusions": ["当前成立的结论，每条一句"], "open_threads": ["尚未解决的问题"]}，总计不超过 600 字。',
        'state 只在【已有主题的当前状态】里出现过的主题上输出；其他主题省略该字段。',
        'contract_candidates 只收录明确的长期性表述（例如“以后都…”“记住…”“这个项目统一…”）；一次性任务要求不要收录，拿不准就留空数组。契约只属于当前工作区。',
    ].join('\n');
}
/**
 * Remember the last model route a live context handed out. The host default
 * can only be read while the plugin's context is active; a compile that is
 * still draining during shutdown must reuse the route it already has instead
 * of failing on the read.
 */
export function cachedRoute(fetch) {
    let last;
    return () => {
        try {
            const fresh = fetch();
            if (fresh)
                last = fresh;
        }
        catch {
            // Inactive context: fall back to the last known route.
        }
        return last;
    };
}
export class Ingestor {
    deps;
    /** Per-session compile chains so checkpoints on one session never interleave. */
    chains = new Map();
    /** Long-running passes (the backfill) that teardown must wait for. */
    running = new Set();
    /** Set by {@link settle}: no new session may start a compile afterwards. */
    stopping = false;
    /**
     * Surface ranges this process compiled ahead of a memory-driven compaction,
     * keyed by session. The `compaction/end` handler consumes the mark so it does
     * not inject a raw rescue for content the engine already replaced.
     */
    precompiled = new Map();
    constructor(deps) {
        this.deps = deps;
    }
    /**
     * Stop taking new work and wait for every in-flight compile; called from the
     * plugin's teardown disposer.
     */
    async settle() {
        this.stopping = true;
        // A pass may enqueue one more chain while being awaited; drain until quiet.
        do {
            await Promise.allSettled([...this.chains.values(), ...this.running]);
        } while (this.chains.size > 0 || this.running.size > 0);
    }
    /** True once the host started disposing this plugin; background code must not touch `ctx` afterwards. */
    get isStopping() {
        return this.stopping;
    }
    /** Queue a checkpoint for a session; resolves with the number of sections written. */
    checkpoint(session, cause, shadowedSeqs) {
        return this.enqueue(String(session.id), () => this.run(session, cause, shadowedSeqs), false).then((n) => n ?? 0);
    }
    /**
     * Compile a range just before the compaction engine replaces it. Unlike a
     * normal checkpoint, failures reach the caller so the engine can fall back to
     * the basic summary instead of committing a card over uncompiled content.
     */
    checkpointForCompaction(session, shadowedSeqs, signal) {
        return this.enqueue(String(session.id), () => this.run(session, 'compaction', shadowedSeqs, { rescue: false, signal }), true).then((n) => n ?? 0);
    }
    /** Fold a child session into its parent's Session Record (ADR-0018). */
    checkpointChild(session) {
        const parentId = session?.header?.parentSession;
        if (!parentId)
            return Promise.resolve(0);
        return this.enqueue(String(parentId), () => this.runChild(session), false).then((n) => n ?? 0);
    }
    /** Remember that a memory-driven compaction already compiled these surface seqs. */
    markPrecompiled(sessionId, shadowedSeqs) {
        this.precompiled.set(sessionId, new Set(shadowedSeqs));
    }
    /**
     * Consume a precompiled mark for one completed compaction. Returns true only
     * when every shadowed surface node was compiled by this process.
     */
    takePrecompiled(sessionId, shadowedSeqs) {
        const marked = this.precompiled.get(sessionId);
        if (!marked)
            return false;
        const hit = shadowedSeqs.length > 0 && shadowedSeqs.every((seq) => marked.has(seq));
        this.precompiled.delete(sessionId);
        return hit;
    }
    /** A deterministic excerpt of shadowed events, injected before the LLM compile finishes. */
    rawSnapshot(session, shadowedSeqs) {
        const events = sessionEvents(session);
        const selected = shadowedSeqs.map((seq) => events[seq]).filter((e) => e !== undefined);
        const transcript = renderTranscript(selected, events);
        return transcript.length > MAX_RAW_RESCUE_CHARS
            ? `${transcript.slice(0, MAX_RAW_RESCUE_CHARS)}\n…（原始摘录已截断；完整内容已保存到会话日志）`
            : transcript;
    }
    enqueue(key, task, rethrow = false) {
        // After settle() the host tree is being disposed: services read from an
        // inactive context throw, and a compile started now races the adapter's
        // own disposal. The next start's backfill picks the work up instead.
        if (this.stopping)
            return Promise.resolve(undefined);
        const previous = this.chains.get(key) ?? Promise.resolve();
        let value;
        const run = previous
            .catch(() => undefined)
            .then(async () => {
            try {
                value = await task();
            }
            catch (error) {
                this.deps.log(`memory: checkpoint failed for ${key}:`, error);
                if (rethrow)
                    throw error;
            }
        });
        this.chains.set(key, run);
        // A strict failure must reach its caller without becoming an unhandled
        // rejection: the chain itself stays rejected until the next task catches it.
        void run.catch(() => undefined).finally(() => {
            if (this.chains.get(key) === run)
                this.chains.delete(key);
        });
        return run.then(() => value);
    }
    createdAtOf(session) {
        const raw = session?.header?.createdAt;
        if (typeof raw === 'number' && Number.isFinite(raw))
            return raw;
        const parsed = Date.parse(raw ?? '');
        return Number.isFinite(parsed) ? parsed : Date.now();
    }
    timeOf(event) {
        const raw = event?.time;
        if (typeof raw === 'number' && Number.isFinite(raw))
            return raw;
        const parsed = Date.parse(raw ?? '');
        return Number.isFinite(parsed) ? parsed : 0;
    }
    async run(session, cause, shadowedSeqs, options = {}) {
        const { profileFor } = this.deps;
        const cwd = session.header?.cwd;
        if (!cwd || session.header?.parentSession)
            return 0;
        const store = this.deps.storeFor(cwd);
        const profile = profileFor(cwd);
        const events = sessionEvents(session);
        const path = store.sessionPath(cwd, String(session.id));
        const page = await readPage(path);
        const ranges = rangesOf(page?.meta ?? {});
        const lastSurface = [...events]
            .reverse()
            .find((event) => SURFACE.has(event.type) && typeof event.seq === 'number')?.seq;
        let selected;
        let keyPrefix;
        let label;
        if (cause === 'compaction' && shadowedSeqs) {
            // shadowedSeqs are surface positions; the seq -> event mapping is exact
            // because `seq` is the log index. Do NOT use a high-water mark here: a
            // compaction can shadow older events that a later checkpoint jumped past.
            selected = shadowedSeqs
                .map((seq) => events[seq])
                .filter((e) => e !== undefined && typeof e.seq === 'number' && !covered(ranges, e.seq));
            keyPrefix = String(this.compactionIdOf(events, shadowedSeqs) ?? `compaction-${shadowedSeqs[0]}`);
            label = 'compaction';
        }
        else {
            selected = events.filter((e) => SURFACE.has(e.type) && typeof e.seq === 'number' && !covered(ranges, e.seq));
            keyPrefix = cause;
            label = cause;
        }
        if (selected.length === 0)
            return 0;
        const chunks = this.chunk(selected, events);
        const title = this.titleOf(events);
        await store.ensureSession({
            id: String(session.id),
            cwd,
            createdAt: this.createdAtOf(session),
            title,
        }, profile.numbers);
        const route = this.routeFor(session, profile);
        if (!route) {
            this.deps.log(`memory: no model route for compile (session ${session.id}); events stay in the raw log`);
            return 0;
        }
        let written = 0;
        for (const chunk of chunks) {
            options.signal?.throwIfAborted();
            const seqs = chunk.events.map((e) => e.seq);
            const seqFrom = Math.min(...seqs);
            const seqTo = Math.max(...seqs);
            const chunkKey = `${keyPrefix}:${seqFrom}-${seqTo}`;
            const pageNow = await readPage(path);
            if (Array.isArray(pageNow?.meta.compiled_keys) && pageNow.meta.compiled_keys.includes(chunkKey))
                continue;
            const compiled = await this.compile(route, session, chunk.text, String(pageNow?.meta.synopsis ?? ''), cwd, options.signal);
            if (!compiled.section.summary && compiled.section.decisions.length === 0 && compiled.section.open_threads.length === 0 && compiled.section.excerpts.length === 0) {
                this.deps.log(`memory: compiler returned an empty section for seq ${seqFrom}-${seqTo}; skipped`);
                continue;
            }
            const times = chunk.events.map((e) => this.timeOf(e)).filter((t) => t > 0);
            const date = toDateKey(times.length > 0 ? Math.max(...times) : Date.now());
            const section = {
                key: chunkKey,
                cause: label,
                seqFrom,
                seqTo,
                through: seqTo,
                date,
                lastSurfaceSeq: typeof lastSurface === 'number' ? lastSurface : seqTo,
                synopsis: compiled.synopsis || undefined,
                summary: compiled.section.summary,
                decisions: compiled.section.decisions,
                openThreads: compiled.section.open_threads,
                excerpts: compiled.section.excerpts,
                topics: compiled.topics.map((t) => t.name),
                effects: {
                    topics: compiled.topics,
                    contracts: compiled.contract_candidates,
                },
            };
            const appended = await store.appendSection(cwd, String(session.id), section, profile.numbers);
            if (!appended) {
                // The section is already committed; a previous process may have died
                // before its projections finished. Replay them before moving on.
                await this.replayEffects(store, cwd, String(session.id), profile.numbers);
                continue;
            }
            await this.replayEffects(store, cwd, String(session.id), profile.numbers);
            written++;
            if (label === 'compaction' && options.rescue !== false) {
                this.deps.rescue?.(String(session.id), keyPrefix, {
                    ref: appended.ref,
                    summary: compiled.section.summary,
                    decisions: compiled.section.decisions,
                    openThreads: compiled.section.open_threads,
                    excerpts: compiled.section.excerpts,
                });
            }
            this.deps.log(`memory: compiled ${chunk.events.length} events → ${appended.ref}`);
        }
        return written;
    }
    /**
     * Apply the pending effects committed with Record Sections. Every projection
     * is idempotent; an effect is cleared only after all of its topics, daily
     * topic list and Contract proposals have landed. A failure leaves it pending
     * for the next checkpoint or startup replay (ADR-0020).
     */
    async replayEffects(store, cwd, sessionId, profile) {
        let pending;
        try {
            pending = await store.pendingEffects(cwd, sessionId);
        }
        catch (error) {
            if (store.isClosed)
                return;
            this.deps.log(`memory: could not read pending effects for ${sessionId}:`, error);
            return;
        }
        for (const effect of pending) {
            try {
                for (const topic of effect.topics) {
                    await store.attachTopic(cwd, topic.name, topic.note, effect.ref, effect.date, profile, topic.refuted, topic.state, topic.covered);
                }
                if (effect.topics.length > 0) {
                    await store.noteDailyTopics(cwd, effect.date, effect.topics.map((topic) => topic.name));
                }
                for (const candidate of effect.contracts) {
                    if (await this.deps.contracts.hasActive(cwd, candidate.text))
                        continue;
                    await this.deps.contracts.propose(cwd, candidate.text, candidate.reason, effect.ref);
                }
                await store.clearEffect(cwd, sessionId, effect.key);
            }
            catch (error) {
                if (store.isClosed)
                    return;
                this.deps.log(`memory: pending effect ${effect.key} for ${sessionId} will be retried:`, error);
                return;
            }
        }
    }
    /** Compile a child session into its parent's page; child seqs never enter the parent's ranges. */
    async runChild(session) {
        const { ctx, profileFor } = this.deps;
        const parentId = String(session?.header?.parentSession ?? '');
        if (!parentId)
            return 0;
        const parent = ctx.sessions?.get?.(parentId);
        const cwd = parent?.header?.cwd ?? session.header?.cwd;
        if (!cwd)
            return 0;
        const store = this.deps.storeFor(cwd);
        const profile = profileFor(cwd);
        const parentPath = store.sessionPath(cwd, parentId);
        let parentPage = await readPage(parentPath);
        if (!parentPage) {
            const title = this.titleOf(parent ? sessionEvents(parent) : [], `父会话 ${parentId}`);
            await store.ensureSession({ id: parentId, cwd, createdAt: this.createdAtOf(parent ?? session), title }, profile.numbers);
            parentPage = await readPage(parentPath);
        }
        if (!parentPage)
            return 0;
        const absorbed = typeof parentPage.meta.absorbed_children === 'object' && parentPage.meta.absorbed_children !== null
            ? parentPage.meta.absorbed_children
            : {};
        const through = typeof absorbed[String(session.id)] === 'number' ? absorbed[String(session.id)] : -1;
        const events = sessionEvents(session);
        const selected = events.filter((e) => SURFACE.has(e.type) && typeof e.seq === 'number' && e.seq > through);
        if (selected.length === 0)
            return 0;
        const chunks = this.chunk(selected, events);
        const route = this.routeFor(session, profile);
        if (!route) {
            this.deps.log(`memory: no model route for child compile (session ${session.id})`);
            return 0;
        }
        let written = 0;
        for (const chunk of chunks) {
            const seqs = chunk.events.map((e) => e.seq);
            const seqFrom = Math.min(...seqs);
            const seqTo = Math.max(...seqs);
            const chunkKey = `child:${session.id}:${seqFrom}-${seqTo}`;
            const pageNow = await readPage(parentPath);
            if (Array.isArray(pageNow?.meta.compiled_keys) && pageNow.meta.compiled_keys.includes(chunkKey))
                continue;
            const compiled = await this.compile(route, session, chunk.text, String(pageNow?.meta.synopsis ?? ''), cwd);
            if (!compiled.section.summary && compiled.section.decisions.length === 0 && compiled.section.open_threads.length === 0)
                continue;
            const times = chunk.events.map((e) => this.timeOf(e)).filter((t) => t > 0);
            const date = toDateKey(times.length > 0 ? Math.max(...times) : Date.now());
            const section = {
                key: chunkKey,
                cause: 'child',
                seqFrom,
                seqTo,
                date,
                synopsis: compiled.synopsis || undefined,
                summary: compiled.section.summary,
                decisions: compiled.section.decisions,
                openThreads: compiled.section.open_threads,
                excerpts: compiled.section.excerpts,
                topics: compiled.topics.map((t) => t.name),
                effects: {
                    topics: compiled.topics,
                    contracts: compiled.contract_candidates,
                },
                trackRange: false,
                childId: String(session.id),
                childThrough: seqTo,
            };
            const appended = await store.appendSection(cwd, parentId, section, profile.numbers);
            if (!appended) {
                await this.replayEffects(store, cwd, parentId, profile.numbers);
                continue;
            }
            await this.replayEffects(store, cwd, parentId, profile.numbers);
            written++;
            this.deps.log(`memory: folded child ${session.id} events → ${appended.ref}`);
        }
        return written;
    }
    /** The compactionId whose summary shadowed exactly these seqs, if still in the log. */
    compactionIdOf(events, shadowedSeqs) {
        const wanted = new Set(shadowedSeqs);
        for (let i = events.length - 1; i >= 0; i--) {
            const event = events[i];
            if (event.type !== 'compaction/summary')
                continue;
            const seqs = event.data.shadowedSeqs ?? [];
            if (seqs.length === wanted.size && seqs.every((s) => wanted.has(s)))
                return String(event.data.compactionId);
        }
        return undefined;
    }
    /** Split events into transcript chunks under {@link CHUNK_CHARS}. */
    chunk(selected, allEvents) {
        const chunks = [];
        let current = [];
        let size = 0;
        for (const event of selected) {
            const text = renderTranscript([event], allEvents);
            if (!text)
                continue;
            if (size + text.length > CHUNK_CHARS && current.length > 0) {
                chunks.push({ events: current, text: renderTranscript(current, allEvents) });
                current = [];
                size = 0;
            }
            current.push(event);
            size += text.length;
        }
        if (current.length > 0)
            chunks.push({ events: current, text: renderTranscript(current, allEvents) });
        return chunks;
    }
    titleOf(events, fallback = '(untitled session)') {
        const first = events.find((e) => isHumanMessage(e));
        const text = textOf(first?.data?.content ?? []).replace(/\s+/g, ' ').trim();
        return text.length > 0 ? text.slice(0, 60) : fallback;
    }
    /** Configured compiler route, the session's own model, then the host default model. */
    routeFor(session, profile) {
        if (profile.compileProvider && profile.compileModel) {
            return { provider: profile.compileProvider, model: profile.compileModel };
        }
        const latest = session.requestHeader?.()?.config;
        if (latest?.provider && latest?.model)
            return { provider: latest.provider, model: latest.model };
        return this.deps.defaultRoute?.();
    }
    /**
     * Startup backfill: finish the compiles that earlier processes left behind.
     *
     * A one-shot host exits within a bounded grace period after the last answer,
     * and an end checkpoint fired during teardown races the LLM adapter's own
     * disposal. The raw log keeps everything, so nothing is lost — it is only
     * late. This pass runs once the tree is up and the adapters are alive, and
     * compiles every stored session the wiki already knows about whose log has
     * grown past its compiled ranges. Sessions that are live right now are left
     * to their normal checkpoints.
     * @param live ids of sessions currently open in this process.
     */
    async backfill(live) {
        if (this.stopping)
            return { scanned: 0, compiled: 0 };
        const run = this.backfillLoop(live);
        this.running.add(run);
        try {
            return await run;
        }
        finally {
            this.running.delete(run);
        }
    }
    /**
     * Read a stored session's full event log across persistence APIs.
     * 0.1 exposes `readFrom(id, offset)`; 0.2 exposes `open(id, 'read')` and a
     * handle with `read(offset)` plus `close()`.
     */
    async readStoredEvents(persistence, id) {
        if (typeof persistence.readFrom === 'function') {
            const page = (await persistence.readFrom(id, 0));
            return page?.events ?? [];
        }
        if (typeof persistence.open === 'function') {
            const handle = await persistence.open(id, 'read');
            try {
                const page = (await handle.read(0));
                return page?.events ?? [];
            }
            finally {
                await handle.close?.();
            }
        }
        return [];
    }
    async backfillLoop(live) {
        const { ctx } = this.deps;
        const persistence = ctx.sessionPersistence;
        if (typeof persistence?.list !== 'function') {
            return { scanned: 0, compiled: 0 };
        }
        const skip = new Set([...live].map(String));
        let headers;
        try {
            // 0.1 lists bare headers; 0.2 lists `{ header, revision, location }`.
            headers = (await persistence.list()).map((entry) => entry?.header ?? entry);
        }
        catch (error) {
            this.deps.log('memory: backfill could not list stored sessions:', error);
            return { scanned: 0, compiled: 0 };
        }
        let scanned = 0;
        let compiled = 0;
        for (const header of headers) {
            const id = String(header?.id ?? '');
            const cwd = header?.cwd;
            if (!id || !cwd || skip.has(id))
                continue;
            const parentId = header.parentSession ? String(header.parentSession) : undefined;
            const store = this.deps.storeFor(cwd);
            const targetId = parentId ?? id;
            const target = store.sessionPath(cwd, targetId);
            const page = await readPage(target);
            if (!page)
                continue;
            // A previous process may have committed a Record Section and died before
            // its topic/contract projections landed. Replay those even when the log
            // itself has not grown; then only compile when the log is actually ahead.
            await this.replayEffects(store, cwd, targetId, this.deps.profileFor(cwd).numbers);
            if (!parentId && !hasPendingRange(page.meta))
                continue;
            let events;
            try {
                events = await this.readStoredEvents(persistence, String(header.id));
            }
            catch (error) {
                this.deps.log(`memory: backfill could not read session ${id}:`, error);
                continue;
            }
            if (events.length === 0)
                continue;
            // Teardown may have started while this pass was reading; finish the
            // session in hand (already awaited by its chain) but take no new one.
            if (this.stopping)
                break;
            scanned++;
            const before = sectionsOf(page.meta);
            const stored = { id, header, events, requestHeader: () => undefined };
            await this.enqueue(parentId ?? id, () => (parentId ? this.runChild(stored) : this.run(stored, 'end')));
            const after = await readPage(target);
            compiled += Math.max(0, sectionsOf(after?.meta ?? {}) - before);
        }
        if (scanned > 0) {
            this.deps.log(`memory: backfill scanned ${scanned} stored session(s), wrote ${compiled} section(s)`);
        }
        return { scanned, compiled };
    }
    async compile(route, session, transcript, oldSynopsis, cwd, signal) {
        const { ctx } = this.deps;
        const store = this.deps.storeFor(cwd);
        const topics = store
            .topicCandidates(cwd)
            .map((t) => `${t.name}${t.aliases.length > 0 ? `（别名：${t.aliases.join('、')}）` : ''}`);
        // Only the topics this chunk plausibly touches get their state in the
        // prompt, so its size tracks the chunk, not the wiki (ADR-0022 §5).
        const states = await store.topicStatesFor(cwd, transcript);
        const contracts = (await this.deps.contracts.active(cwd)).map((c) => c.text);
        const assembler = new BlockAssembler();
        const messages = [
            createUserMessage({ content: [{ type: 'text', text: userPrompt(transcript, oldSynopsis, topics, contracts, states) }], source: { kind: 'user' } }),
        ];
        for await (const chunk of ctx.llm.stream({
            provider: route.provider,
            model: route.model,
            system: SYSTEM_PROMPT,
            messages,
            // Reasoning models spend output budget on the reasoning block before the
            // JSON text. A 2000-token cap repeatedly ended compiles with
            // `finish=max-tokens` and no parsable section; 16384 leaves room for
            // reasoning plus the small JSON reply.
            maxTokens: 16_384,
            temperature: 0.2,
            sessionId: session.id,
            signal: AbortSignal.any([AbortSignal.timeout(180_000), ...(signal ? [signal] : [])]),
        })) {
            assembler.push(chunk);
        }
        const blocks = assembler.blocks();
        const reply = textOf(blocks);
        const finish = assembler.finish;
        try {
            if (finish.kind === 'error' || finish.kind === 'aborted') {
                const failure = finish.failure;
                const error = new Error(failure.message);
                error.code = failure.code;
                throw error;
            }
            if (finish.kind === 'max-tokens') {
                const error = new Error('compiler output was truncated at the token cap');
                error.code = 'MAX_TOKENS';
                throw error;
            }
            // The compiler synthesized from the state it was handed, which covered
            // `notes` Topic Notes; this section's own conclusion is folded in too. So
            // the new state accounts for exactly `notes + 1` notes — a concurrent
            // compile that appended more leaves the surplus for the next round
            // instead of silently marking it as already folded (ADR-0022 §5).
            const compiled = parseCompiled(reply);
            const prematched = new Map(states.map((s) => [s.name.toLowerCase(), s.notes]));
            for (const topic of compiled.topics) {
                if (!topic.state)
                    continue;
                const known = prematched.get(topic.name.toLowerCase());
                topic.covered = (known ?? 0) + 1;
            }
            return compiled;
        }
        catch (error) {
            // A compiler reply without JSON is usually a refusal or a prose answer;
            // keep a bounded sample in the log so the failure is diagnosable.
            this.deps.log(`memory: compiler reply was not JSON (${reply.length} chars, blocks=${blocks.map((b) => b.type).join(',') || 'none'}, finish=${finish.kind}): ${redact(reply.slice(0, 600)).replace(/\s+/g, ' ')}`);
            throw error;
        }
    }
}
