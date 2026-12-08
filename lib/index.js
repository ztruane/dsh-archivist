import { defineTool } from '@deepseek-ai/dsh-tools';
import z from '@deepseek-ai/schemastery';
import { Contracts } from './contracts.js';
import { Ingestor, cachedRoute } from './ingest.js';
import { DEFAULT_PROFILES, PROFILE_CHOICES, PROFILE_NAMES, strength, tierOf, withOverrides, } from './model.js';
import { bm25, parseDates, renderCards, route, standingCatalog } from './search.js';
import { Rescues } from './rescue.js';
import { mountMemoryUi } from './ui.js';
import { normalizePath, resolveStorageRoot, sessionEvents } from './util.js';
import { WorkspaceStores } from './workspaces.js';
export const name = 'memory';
/** Only the session log and the LLM runtime are hard requirements; every surface is optional. */
export const inject = {
    sessions: { required: true },
    llm: { required: true },
    tools: { required: false },
    systemPrompt: { required: false },
    settings: { required: false },
    commands: { required: false },
    userQuestions: { required: false },
    /** Stored-session access for the startup backfill. */
    sessionPersistence: { required: false },
    /** Default model for compiles that no live session can supply a route for. */
    agentDefaultModel: { required: false },
};
const Numbers = z.object({
    sessionHalfLifeDays: z.number().min(0.01),
    sessionCapDays: z.number().min(0).description('半衰期上限（天）；0 表示不设上限'),
    topicHalfLifeDays: z.number().min(0.01),
    topicCapDays: z.number().min(0).description('半衰期上限（天）；0 表示不设上限'),
    catalogCap: z.number().step(1).min(1),
    hotThreshold: z.number().min(0).max(1),
    warmThreshold: z.number().min(0).max(1),
    recentDays: z.number().step(1).min(0),
    recallBudgetChars: z.number().step(1).min(200),
});
/**
 * The memory profile fields. They live in the plugin's own Config so dsh 0.2
 * can edit them through the profile entry (`settings.update('memory', ...)`)
 * while dsh 0.1 can still register them as a separate namespace.
 */
const editable = (schema) => schema.extra('volatile', true);
const ProfileFields = {
    /**
     * Empty = `<workspace>/.memory`. A relative path is resolved against each
     * workspace (so every project keeps its own directory); an absolute path or
     * `~` is a shared base partitioned into `ws-<hash>` subdirectories.
     */
    root: editable(z
        .string()
        .default('')
        .description('记忆存储位置；留空使用 <workspace>/.memory，相对路径按工作区解析，绝对路径按工作区分区')),
    profile: editable(z.union(PROFILE_CHOICES).default('standard').description('记忆方式：standard / light / long / custom')),
    custom: editable(Numbers.description('profile 为 custom 时使用的数字').role('hidden')),
    workspaceOverrides: editable(z.dict(z.union(PROFILE_CHOICES))
        .description('按项目路径覆盖记忆方式，键为工作目录绝对路径')
        .role('hidden')),
    compileProvider: editable(z.string().default('').description('编译记忆所用模型路由；留空则跟随会话自身模型')),
    compileModel: editable(z.string().default('').description('编译记忆所用模型；留空则跟随会话自身模型')),
};
export const Config = z.object({
    /** Quiet period after the last event before an idle Ingestion Checkpoint runs. */
    idleSeconds: z.number().step(1).min(0).default(600),
    /** Write progress and failures to stderr. */
    log: z.boolean().default(false),
    /** Set false to pause every checkpoint (the raw session log keeps everything). */
    ingest: z.boolean().default(true),
    ...ProfileFields,
});
/** The `memory` settings namespace for dsh 0.1; 0.2 derives it from {@link Config}. */
export const SettingsSchema = z.object(ProfileFields);
export function apply(ctx, config) {
    /** dsh 0.2 hands volatile Config fields back as live references; 0.1 hands plain values. */
    const valueOf = (field) => typeof field?.get === 'function' ? field.get() : field;
    const settingsOf = (raw) => ({
        root: valueOf(raw?.root),
        profile: valueOf(raw?.profile),
        custom: valueOf(raw?.custom),
        workspaceOverrides: valueOf(raw?.workspaceOverrides),
        compileProvider: valueOf(raw?.compileProvider),
        compileModel: valueOf(raw?.compileModel),
    });
    const rootOf = (current, cwd) => resolveStorageRoot(current.root, cwd);
    let settings = settingsOf(config);
    const idleMs = Math.max(0, Number(config.idleSeconds)) * 1000;
    const log = (...args) => {
        if (config.log)
            console.error('[dsh-archivist]', ...args);
    };
    /** Fire-and-forget with a logged failure; event handlers must never leak rejections. */
    const background = (label, task) => {
        void task.catch((error) => {
            if (isHostExiting(error))
                return;
            log(`${label} failed:`, error);
        });
    };
    /** Ids of sessions alive in this process; `undefined` once the host is disposing us. */
    const liveSessionIds = () => {
        try {
            return (ctx.sessions?.list?.() ?? []).map((session) => String(session.id));
        }
        catch (error) {
            if (isHostExiting(error))
                return undefined;
            throw error;
        }
    };
    const stores = new WorkspaceStores((cwd) => rootOf(settings, cwd));
    const storeFor = (cwd) => stores.get(cwd);
    const contracts = new Contracts(stores);
    /**
     * Adopt a storage-location change. Each workspace resolves the setting on
     * its next `storeFor`; in-flight compiles keep the store they started with,
     * so old files are never moved or deleted from under a writer.
     */
    const syncRoot = async (cwd) => {
        stores.dropAll();
        if (cwd) {
            const store = storeFor(cwd);
            log(`memory root for ${cwd}: ${store.root}`);
            await store.refresh();
        }
    };
    const overrideFor = (cwd) => {
        const overrides = settings.workspaceOverrides ?? {};
        if (overrides[cwd])
            return overrides[cwd];
        const wanted = normalizePath(cwd);
        for (const [key, value] of Object.entries(overrides)) {
            if (normalizePath(key) === wanted)
                return value;
        }
        return undefined;
    };
    const profileFor = (cwd) => {
        const chosen = overrideFor(cwd) ?? settings.profile ?? 'standard';
        const numbers = chosen === 'custom' ? withOverrides(DEFAULT_PROFILES.standard, settings.custom) : DEFAULT_PROFILES[chosen];
        return { name: chosen, numbers, compileProvider: settings.compileProvider ?? '', compileModel: settings.compileModel ?? '' };
    };
    // ------------------------------------------------------------ settings
    // dsh 0.1 exposed a per-plugin settings namespace; dsh 0.2 derives forms from
    // the plugin Config and writes them into the profile entry with `update`.
    let settingsWrite;
    const settingsService = ctx.settings;
    if (settingsService) {
        if (typeof settingsService.register === 'function') {
            try {
                const scope = settingsService.register('memory', SettingsSchema);
                settingsWrite = scope;
                settings = { ...settings, ...settingsOf(scope.get() ?? {}) };
                scope.watch((next) => {
                    settings = { ...settings, ...settingsOf(next ?? {}) };
                    stores.dropAll();
                });
            }
            catch (error) {
                // A hand-edited settings document must not take the whole plugin down.
                log('settings registration failed; using defaults:', error);
            }
        }
        else if (typeof settingsService.update === 'function') {
            settingsWrite = { update: (patch) => settingsService.update('memory', patch) };
        }
    }
    /**
     * Compaction rescue (ADR-0009): the raw excerpt of the shadowed region is
     * injected on the very next assembly, then replaced by the compiled section
     * when it lands. Cleared after the model responds past the compaction seq.
     */
    const rescues = new Rescues();
    const ingestor = new Ingestor({
        ctx,
        storeFor,
        contracts,
        profileFor,
        log,
        rescue: (sessionId, key, section) => {
            // A newer compaction may have replaced the rescue before this compile landed.
            rescues.replace(sessionId, key, renderRescueSection(section));
        },
        // The same selection the headless runner uses for the agent itself. Read
        // while the context is active and remembered, so a compile still draining
        // during shutdown keeps its route.
        defaultRoute: cachedRoute(() => {
            const selection = ctx.agentDefaultModel?.currentSelection?.();
            return selection?.provider && selection?.model ? { provider: selection.provider, model: selection.model } : undefined;
        }),
    });
    // ------------------------------------------------------------ memory service
    // The compaction engine is mounted as a sibling plugin (headless profile) or
    // inside an agent preset (desktop/web). Exposing a small host service keeps
    // the workspace store, settings and compile chain in this plugin instead of
    // duplicating them in the engine (ADR-0021).
    const memoryHost = {
        async compileCompaction(session, shadowedSeqs, options) {
            const cwd = session?.header?.cwd;
            if (!cwd || session.header?.parentSession)
                return undefined;
            if (ingestor.isStopping)
                return undefined;
            options?.signal?.throwIfAborted();
            await ingestor.checkpointForCompaction(session, shadowedSeqs, options?.signal);
            options?.signal?.throwIfAborted();
            const store = storeFor(cwd);
            if (store.isClosed)
                return undefined;
            const sessionId = String(session.id);
            // A compile that produced nothing (no route, empty output, interrupted
            // chunks) must not replace the conversation with a pointer-only card.
            if (!(await store.covers(cwd, sessionId, shadowedSeqs)))
                return undefined;
            ingestor.markPrecompiled(sessionId, shadowedSeqs);
            return store.compactionCard(cwd, sessionId, options?.maxChars);
        },
    };
    ctx.provide('memory', memoryHost);
    // ------------------------------------------------------------ ingestion triggers
    const idleTimers = new Map();
    const seen = new Set();
    // Live sessions are tracked so teardown can run a final checkpoint even when
    // the host exits without disposing the session (the headless one-shot path).
    const liveSessions = new Map();
    // The browser UI (sidebar page + Settings section) talks to this host half.
    // Optional by construction: profiles without a web server (headless, TUI)
    // never mount the routes.
    mountMemoryUi({
        ctx,
        stores,
        contracts,
        ingestor,
        getSettings: () => settings,
        writeSettings: async (patch, cwd) => {
            if (!settingsWrite)
                throw new Error('设置服务不可用，请直接编辑 YAML');
            await settingsWrite.update(patch);
            // dsh 0.2 does not push this write back into the live Config, so merge
            // and apply it here. The YAML stays the source of truth for the restart.
            settings = { ...settings, ...patch };
            await syncRoot(cwd);
        },
        profileFor,
        overrideFor,
        onPurge: (cwd) => {
            for (const key of [...seen])
                if (key.startsWith(`${cwd}::`))
                    seen.delete(key);
        },
        log,
    });
    const createdAtOf = (session) => {
        const raw = session?.header?.createdAt;
        if (typeof raw === 'number' && Number.isFinite(raw))
            return raw;
        const parsed = Date.parse(raw ?? '');
        return Number.isFinite(parsed) ? parsed : Date.now();
    };
    const remember = (session) => {
        const cwd = session?.header?.cwd;
        if (!cwd || session.header?.parentSession)
            return undefined;
        const key = `${cwd}::${session.id}`;
        if (!seen.has(key)) {
            seen.add(key);
            background('refresh', storeFor(cwd).refresh());
        }
        return cwd;
    };
    const armIdle = (session) => {
        if (!config.ingest || idleMs <= 0)
            return;
        const id = String(session.id);
        const existing = idleTimers.get(id);
        if (existing)
            clearTimeout(existing);
        idleTimers.set(id, setTimeout(() => {
            idleTimers.delete(id);
            if (session.header?.parentSession)
                void ingestor.checkpointChild(session);
            else
                void ingestor.checkpoint(session, 'idle');
        }, idleMs));
    };
    ctx.on('session/created', (session) => {
        remember(session);
    });
    ctx.on('session/event', (session, event) => {
        const cwd = session?.header?.cwd;
        if (!cwd)
            return;
        liveSessions.set(String(session.id), session);
        const parentId = session.header?.parentSession;
        if (!parentId)
            remember(session);
        if (!parentId && event.type === 'user/message' && event.data?.source?.kind === 'user') {
            const first = sessionEvents(session).find((e) => e.type === 'user/message' && e.data?.source?.kind === 'user');
            if (first && first.seq === event.seq) {
                const text = (event.data.content ?? [])
                    .filter((b) => b.type === 'text')
                    .map((b) => b.text)
                    .join(' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                background('ensure session', storeFor(cwd).ensureSession({ id: String(session.id), cwd, createdAt: createdAtOf(session), title: text.slice(0, 60) || '(untitled session)' }, profileFor(cwd).numbers));
            }
        }
        if (event.type === 'turn/end') {
            armIdle(session);
            if (!parentId && config.ingest)
                background('note progress', storeFor(cwd).noteProgress(cwd, String(session.id), event.seq));
        }
        if (event.type === 'compaction/end' && !event.data?.error && config.ingest) {
            const summary = [...sessionEvents(session)].reverse().find((e) => e.type === 'compaction/summary' && e.data?.compactionId === event.data?.compactionId);
            if (!summary)
                return;
            if (parentId) {
                void ingestor.checkpointChild(session);
                return;
            }
            const shadowed = (summary.data.shadowedSeqs ?? []);
            // A memory-driven compaction already compiled this exact range and put
            // its own card in context; injecting the raw snapshot as well would
            // duplicate old content the card deliberately replaced.
            const precompiled = ingestor.takePrecompiled(String(session.id), shadowed);
            if (!precompiled) {
                rescues.begin(String(session.id), String(event.data.compactionId), sessionEvents(session).length - 1, ingestor.rawSnapshot(session, shadowed));
            }
            void ingestor.checkpoint(session, 'compaction', shadowed);
        }
        if (!parentId && event.type === 'assistant/message') {
            rescues.clear(String(session.id), event.seq);
        }
    });
    ctx.on('session/disposed', (session) => {
        const id = String(session.id);
        liveSessions.delete(id);
        const timer = idleTimers.get(id);
        if (timer)
            clearTimeout(timer);
        idleTimers.delete(id);
        lastRecall.delete(id);
        rescues.drop(id);
        if (!config.ingest)
            return;
        if (session.header?.parentSession)
            void ingestor.checkpointChild(session);
        else
            void ingestor.checkpoint(session, 'end');
    });
    // The one-shot host flushes the session once after the agent is idle, then
    // exits without disposing it. That flush is the only point where the model
    // adapters are still alive, so it has to carry the final Ingestion Checkpoint.
    // `finalizing` prevents the checkpoint's own LLM stream (which triggers a
    // durability flush) from re-entering this handler and deadlocking the chain.
    const finalizing = new Set();
    ctx.on('session/flush', async (session) => {
        if (!config.ingest)
            return;
        if (typeof ctx.get !== 'function' || ctx.get('headlessStartup') === undefined)
            return;
        const id = String(session.id);
        if (finalizing.has(id))
            return;
        const events = sessionEvents(session);
        const last = events[events.length - 1];
        if (!last || last.type !== 'turn/end')
            return;
        finalizing.add(id);
        try {
            if (session.header?.parentSession)
                await ingestor.checkpointChild(session);
            else
                await ingestor.checkpoint(session, 'end');
        }
        finally {
            finalizing.delete(id);
        }
    });
    // ------------------------------------------------------------ prompt contributions
    const lastRecall = new Map();
    if (ctx.systemPrompt) {
        ctx.systemPrompt.section({
            name: 'memory:contracts',
            order: 50,
            text: (context) => {
                const cwd = context?.agent?.session?.header?.cwd;
                if (!cwd)
                    return '';
                try {
                    // Synchronous on purpose: hand-edited contract files take effect on
                    // the very next assembly, with no one-turn cache lag.
                    return contracts.renderSync(cwd);
                }
                catch (error) {
                    log('contract section failed:', error);
                    return '';
                }
            },
        });
        ctx.systemPrompt.context({
            name: 'memory:rescue',
            order: 290,
            text: (context) => {
                const session = context?.agent?.session;
                if (!session)
                    return '';
                const rescue = rescues.get(String(session.id));
                if (!rescue)
                    return '';
                const body = rescue.compiled.length > 0
                    ? rescue.compiled.join('\n\n')
                    : rescue.raw.trim().length > 0
                        ? `（编译尚未完成，以下是原始日志摘录）\n${rescue.raw}`
                        : '';
                if (!body)
                    return '';
                return [
                    '<memory_rescue>',
                    '本轮 compaction 遮蔽了较早的对话。以下内容来自记忆库（原始摘录可能不如逐字原文完整）。需要精确细节时用 memory_read 读取对应段落；完整原文仍在会话日志中。',
                    '',
                    body,
                    '</memory_rescue>',
                ].join('\n');
            },
        });
        ctx.systemPrompt.context({
            name: 'memory:catalog',
            order: 300,
            text: (context) => {
                const cwd = context?.agent?.session?.header?.cwd;
                if (!cwd)
                    return '';
                const store = storeFor(cwd);
                // The index is built lazily per workspace; a stale or missing one is
                // rebuilt from Markdown before the catalog is rendered.
                if (store.all().length === 0)
                    background('catalog refresh', store.refresh());
                return standingCatalog(store.visible(), profileFor(cwd).numbers, new Date());
            },
        });
        ctx.systemPrompt.context({
            name: 'memory:recall',
            order: 310,
            text: (context) => {
                const session = context?.agent?.session;
                const cwd = session?.header?.cwd;
                if (!cwd)
                    return '';
                const lastUser = [...sessionEvents(session)].reverse().find((e) => e.type === 'user/message' && e.data?.source?.kind === 'user');
                if (!lastUser)
                    return '';
                const message = (lastUser.data.content ?? [])
                    .filter((b) => b.type === 'text')
                    .map((b) => b.text)
                    .join('\n');
                if (message.trim().length === 0)
                    return '';
                const profile = profileFor(cwd);
                const store = storeFor(cwd);
                // The current session's own record is already the context; recalling it
                // would spend tokens on the present and inflate its own strength.
                const self = store.refOf(store.sessionPath(cwd, String(session.id)));
                const candidates = store.visible().filter((card) => card.ref !== self);
                // Anchor strength/date math to the user message, not wall-clock time:
                // the same message must render byte-identically across assemblies or
                // the runtime context snapshot would churn every step.
                const at = Number(lastUser.time) > 0 ? new Date(Number(lastUser.time)) : new Date();
                const result = route(message, candidates, profile.numbers, at);
                if (result.cards.length === 0)
                    return '';
                const recallKey = `${lastUser.seq}:${result.cards.map((c) => c.ref).join(',')}`;
                if (lastRecall.get(String(session.id)) !== recallKey) {
                    lastRecall.set(String(session.id), recallKey);
                    for (const card of result.cards)
                        background('touch', store.touch(card, card.kind === 'topic' ? 'topic' : 'session', profile.numbers));
                    log(`recall signals=${result.signals.join(' ')} → ${result.cards.map((c) => c.ref).join(', ')}`);
                }
                return [
                    '<memory_recall>',
                    '用户这条消息可能涉及以下记忆。需要细节时先用 memory_read 读取，再回答：',
                    renderCards(result.cards, profile.numbers, result.cards.length, result.signals.join(' / '), at),
                    '</memory_recall>',
                ].join('\n');
            },
        });
    }
    // ------------------------------------------------------------ model tools
    if (ctx.tools) {
        const text = (value) => [{ type: 'text', text: value }];
        const cwdOf = (exec) => exec?.agent?.session?.header?.cwd ?? process.cwd();
        ctx.tools.register(defineTool({
            name: 'memory_search',
            description: 'Search this workspace’s memory wiki (Session Records, Topic Pages, Daily Digests). Use a keyword query, or a date like 2026-11-28 / last-Tuesday style expressions, to find what was discussed before. Other workspaces are never in scope.',
            parameters: {
                query: { type: 'string', description: 'Keywords or topic to look for. May be empty when `date` is given.' },
                date: { type: 'string', description: 'Optional date expression: 2026-11-28, 11月28日, 昨天, 上周三.' },
            },
            output: { schema: { type: 'string' }, render: (_args, value) => text(value) },
            async execute(args, exec) {
                const cwd = cwdOf(exec);
                let cards = storeFor(cwd).visible();
                const dates = parseDates(`${args.date ?? ''} ${args.query ?? ''}`);
                if (dates.length > 0) {
                    cards = cards.filter((c) => dates.some((d) => c.date === d ||
                        c.date.startsWith(`${d}-`) ||
                        (c.dates ?? []).some((x) => x === d || x.startsWith(`${d}-`))));
                }
                const query = (args.query ?? '').trim();
                if (query) {
                    const scored = bm25(query, cards).slice(0, 8).map((s) => s.card);
                    // A query that is mostly a date expression ("2026-11-21 聊了什么")
                    // still deserves the date-filtered cards when BM25 finds no keyword.
                    cards = scored.length > 0 ? scored : cards.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
                }
                else
                    cards = cards.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
                if (cards.length === 0)
                    return 'No memories matched.';
                return renderCards(cards, { ...DEFAULT_PROFILES.standard, recallBudgetChars: 20000 }, 8);
            },
        }));
        ctx.tools.register(defineTool({
            name: 'memory_read',
            description: 'Read one memory page, or a single Record Section of a Session Record, by the `ref` shown on a Memory Card or in the memory catalog (e.g. `sessions/x.md` or `sessions/x.md#s3`). Refs are always relative to the current workspace.',
            parameters: {
                ref: { type: 'string', required: true, description: 'Workspace-relative ref from a card or the catalog.' },
            },
            output: { schema: { type: 'string' }, render: (_args, value) => text(value) },
            async execute(args, exec) {
                const cwd = cwdOf(exec);
                const store = storeFor(cwd);
                let result;
                try {
                    result = await store.readRef(args.ref);
                }
                catch (error) {
                    return `Invalid memory ref: ${error?.message ?? String(error)}`;
                }
                if (!result)
                    return `No memory page at ${args.ref}`;
                if (!store.canRead(args.ref))
                    return `No memory page at ${args.ref}`;
                if (result.card)
                    background('touch', store.touch(result.card, result.card.kind === 'topic' ? 'topic' : 'session', profileFor(cwd).numbers));
                return result.text.length > 16_000 ? `${result.text.slice(0, 16_000)}\n…(truncated; read the file directly for the rest)` : result.text;
            },
        }));
        ctx.tools.register(defineTool({
            name: 'contract_propose',
            description: 'Propose a Contract — a rule or preference the user wants kept across sessions (e.g. "以后提交前都跑测试"). The proposal only becomes active after the user confirms it.',
            parameters: {
                text: { type: 'string', required: true, description: 'The rule as a single imperative or declarative sentence.' },
            },
            output: { schema: { type: 'string' }, render: (_args, value) => text(value) },
            async execute(args, exec) {
                const cwd = cwdOf(exec);
                const confirm = `确认契约：${args.text}`;
                if (ctx.userQuestions && exec.agent) {
                    try {
                        const answer = await ctx.userQuestions.ask({
                            questions: [{ id: 'confirm', question: confirm, header: 'Contract', options: [{ label: '确认', description: '作为长期契约写入，之后每个会话都会遵守' }, { label: '驳回', description: '不写入' }] }],
                            agent: exec.agent,
                            signal: exec.signal,
                        });
                        const selected = answer?.answers?.find((a) => a.id === 'confirm')?.selected ?? [];
                        if (selected.includes('确认')) {
                            const contract = await contracts.add(cwd, args.text);
                            return `Contract ${contract.id} confirmed and active in this workspace.`;
                        }
                        return 'The user dismissed the contract; nothing was written.';
                    }
                    catch (error) {
                        log('contract confirmation unavailable:', error);
                    }
                }
                const proposal = await contracts.propose(cwd, args.text, 'proposed by the model', '');
                return `No interactive confirmation available; queued as pending proposal ${proposal.id}. The user can confirm it with /memory contract confirm ${proposal.id}.`;
            },
        }));
    }
    // ------------------------------------------------------------ /memory command
    if (ctx.commands) {
        ctx.commands.register({
            name: 'memory',
            description: 'Inspect and correct this workspace’s memory wiki (status / pin / forget / profile / root / contract / repair / purge)',
            input: {
                hint: '[status|pin <title>|forget <title>|profile <standard|light|long>|root <path|default>|contract …|repair|purge]',
            },
            handler: async (invocation) => {
                const cwd = invocation.agent?.session?.header?.cwd ?? process.cwd();
                const profile = profileFor(cwd);
                const raw = String(invocation.rawInput ?? '').trim();
                const [verb, ...rest] = raw.split(/\s+/).filter(Boolean);
                const arg = rest.join(' ').trim();
                try {
                    switch (verb || 'status') {
                        case 'status': {
                            const store = storeFor(cwd);
                            await store.refresh();
                            const cards = store.visible();
                            const count = (k) => cards.filter((c) => c.kind === k).length;
                            const active = await contracts.active(cwd);
                            const proposals = await contracts.proposals(cwd);
                            const superseded = await contracts.superseded(cwd);
                            const hot = cards
                                .filter((c) => c.kind === 'topic' && !c.inInbox && c.state && tierOf(strength(c.state), profile.numbers) === 'hot')
                                .sort((a, b) => Number(b.state?.pinned ?? false) - Number(a.state?.pinned ?? false) ||
                                (b.state?.last_touch ?? 0) - (a.state?.last_touch ?? 0));
                            return {
                                kind: 'success',
                                text: [
                                    `Memory root: ${store.root}`,
                                    `Workspace: ${cwd} (workspace-only)`,
                                    `Profile: ${profile.name}${overrideFor(cwd) ? ' (workspace override)' : ''}`,
                                    `Cards here: ${count('session')} sessions · ${count('topic')} topics · ${count('daily')} daily digests`,
                                    `Contracts: ${active.length} active · ${proposals.length} pending proposals · ${superseded.length} superseded`,
                                    '',
                                    'Hot topics:',
                                    ...(hot.length > 0 ? hot.slice(0, 10).map((c) => `  - ${c.title} → ${c.ref}`) : ['  (none)']),
                                ].join('\n'),
                            };
                        }
                        case 'pin':
                        case 'forget': {
                            const store = storeFor(cwd);
                            const card = findCard(store.visible(), arg);
                            if (!card)
                                return { kind: 'error', text: `No memory titled like "${arg}".` };
                            if (card.kind === 'daily') {
                                return { kind: 'error', text: 'Daily Digests are addressed by date and never decay; there is nothing to pin or forget.' };
                            }
                            if (card.inInbox) {
                                return { kind: 'error', text: `"${card.title}" is still in the Topic Inbox (not part of the Hot Set yet).` };
                            }
                            if (verb === 'pin')
                                await store.setPinned(card, true);
                            else
                                await store.forget(card);
                            return { kind: 'success', text: `${verb === 'pin' ? 'Pinned' : 'Removed from the Hot Set (file kept)'}: ${card.title} → ${card.ref}` };
                        }
                        case 'profile': {
                            const wanted = (rest[0] ?? '');
                            if (!PROFILE_NAMES.includes(wanted))
                                return { kind: 'error', text: 'Usage: /memory profile <standard|light|long>' };
                            if (!settingsWrite)
                                return { kind: 'error', text: 'Settings service is not available in this composition; edit the YAML directly.' };
                            // Profiles are per workspace. Merge, never replace: switching one
                            // workspace must not erase the overrides of every other workspace.
                            const wantedPath = normalizePath(cwd);
                            const workspaceOverrides = Object.fromEntries(Object.entries(settings.workspaceOverrides ?? {}).filter(([key]) => normalizePath(key) !== wantedPath));
                            workspaceOverrides[cwd] = wanted;
                            await settingsWrite.update({ workspaceOverrides });
                            settings = { ...settings, workspaceOverrides };
                            return { kind: 'success', text: `Profile for ${cwd} set to ${wanted}.` };
                        }
                        case 'root': {
                            if (!settingsWrite)
                                return { kind: 'error', text: 'Settings service is not available in this composition; edit the YAML directly.' };
                            const next = !arg || arg === 'default' ? '' : arg;
                            let resolved;
                            try {
                                resolved = resolveStorageRoot(next, cwd);
                            }
                            catch (error) {
                                return { kind: 'error', text: `Invalid memory root: ${error?.message ?? String(error)}` };
                            }
                            await settingsWrite.update({ root: next });
                            settings = { ...settings, root: next };
                            await syncRoot(cwd);
                            return {
                                kind: 'success',
                                text: `Memory root for this workspace set to ${resolved}${next ? '' : ' (default <workspace>/.memory)'}. Existing files in the old root were not moved.`,
                            };
                        }
                        case 'repair': {
                            const result = await storeFor(cwd).repair();
                            const extra = [
                                result.topics > 0 ? `${result.topics} topic state(s)` : '',
                                result.sessions > 0 ? `${result.sessions} session topic index(es)` : '',
                            ].filter((part) => part.length > 0);
                            return {
                                kind: 'success',
                                text: `Rebuilt the index and Daily Digests: ${result.cards} cards, ${result.daily} day page(s)${extra.length > 0 ? `; filled in ${extra.join(' and ')}` : ''}.`,
                            };
                        }
                        case 'purge': {
                            if (arg && arg !== 'workspace') {
                                return {
                                    kind: 'error',
                                    text: 'Usage: /memory purge. Memory is workspace-only; this permanently deletes this workspace’s Markdown files (forgetting never does).',
                                };
                            }
                            const dir = await stores.purge(cwd);
                            // Let the next event re-register the workspace after a purge.
                            for (const key of [...seen])
                                if (key.startsWith(`${cwd}::`))
                                    seen.delete(key);
                            const sessionId = invocation.agent?.session?.id;
                            if (sessionId) {
                                lastRecall.delete(String(sessionId));
                                rescues.drop(String(sessionId));
                            }
                            return { kind: 'success', text: `Purged workspace memory at ${dir}. The raw session logs are untouched.` };
                        }
                        case 'contract': {
                            const [sub, ...tail] = rest;
                            const textArg = tail.join(' ');
                            if (sub === 'list' || !sub) {
                                const active = await contracts.active(cwd);
                                const proposals = await contracts.proposals(cwd);
                                const superseded = await contracts.superseded(cwd);
                                return {
                                    kind: 'success',
                                    text: [
                                        'Active contracts:',
                                        ...(active.length ? active.map((c) => `  - [${c.id}] ${c.text}`) : ['  (none)']),
                                        'Pending proposals:',
                                        ...(proposals.length ? proposals.map((p) => `  - [${p.id}] ${p.text} —— ${p.reason}`) : ['  (none)']),
                                        'Superseded (kept on disk, never injected):',
                                        ...(superseded.length
                                            ? superseded.map((c) => `  - [${c.id}] ${c.text}${c.until ? ` —— until ${c.until}` : ''}`)
                                            : ['  (none)']),
                                    ].join('\n'),
                                };
                            }
                            if (sub === 'add') {
                                if (!textArg)
                                    return { kind: 'error', text: 'Usage: /memory contract add <rule>' };
                                const conflicts = await contracts.conflicts(cwd, textArg);
                                const c = await contracts.add(cwd, textArg);
                                const warning = conflicts.length > 0
                                    ? `\nPossible conflict with ${conflicts.map((x) => `[${x.id}] ${x.text}`).join(' / ')}. If the new rule wins, retract the old one with /memory contract retract <C-id>.`
                                    : '';
                                return { kind: 'success', text: `Added ${c.id}.${warning}` };
                            }
                            if (sub === 'retract') {
                                const ok = await contracts.retract(cwd, tail[0]);
                                return ok ? { kind: 'success', text: `Retracted ${tail[0]} (kept on disk as superseded).` } : { kind: 'error', text: `No contract ${tail[0]}.` };
                            }
                            if (sub === 'confirm' || sub === 'dismiss') {
                                const id = tail[0];
                                if (!id)
                                    return { kind: 'error', text: `Usage: /memory contract ${sub} <P-id>${sub === 'confirm' ? ' [supersede <C-id>|keep]' : ''}` };
                                if (sub === 'dismiss') {
                                    const p = await contracts.resolveProposal(cwd, id, 'dismiss');
                                    return p ? { kind: 'success', text: `Dismissed ${p.id}: ${p.text}` } : { kind: 'error', text: `No proposal ${id}.` };
                                }
                                const proposals = await contracts.proposals(cwd);
                                const target = proposals.find((p) => p.id === id);
                                if (!target)
                                    return { kind: 'error', text: `No proposal ${id}.` };
                                const mode = tail[1];
                                const supersede = mode === 'supersede' ? tail[2] : undefined;
                                if (mode === 'supersede' && !supersede) {
                                    return { kind: 'error', text: `Usage: /memory contract confirm ${id} supersede <C-id>` };
                                }
                                const conflicts = await contracts.conflicts(cwd, target.text);
                                if (conflicts.length > 0 && mode !== 'keep' && !supersede) {
                                    return {
                                        kind: 'error',
                                        text: [
                                            `Proposal ${id} may conflict with an active workspace contract:`,
                                            ...conflicts.map((c) => `  - [${c.id}] ${c.text}`),
                                            '',
                                            `Decide: /memory contract confirm ${id} supersede <C-id> (new wins, old becomes superseded)`,
                                            `     or /memory contract confirm ${id} keep (both stay active)`,
                                            `     or /memory contract dismiss ${id} (new loses).`,
                                        ].join('\n'),
                                    };
                                }
                                const p = await contracts.resolveProposal(cwd, id, 'confirm', supersede);
                                return p
                                    ? { kind: 'success', text: `Confirmed ${p.id}: ${p.text}${supersede ? ` (superseded ${supersede})` : ''}` }
                                    : { kind: 'error', text: `No proposal ${id}${supersede ? ` or contract ${supersede}` : ''}.` };
                            }
                            return { kind: 'error', text: 'Usage: /memory contract list | add <rule> | retract <C-id> | confirm <P-id> [supersede <C-id>|keep] | dismiss <P-id>' };
                        }
                        default:
                            return {
                                kind: 'error',
                                text: 'Usage: /memory [status] | pin <title> | forget <title> | profile <standard|light|long> | root <path|default> | contract list|add|retract|confirm|dismiss | repair | purge',
                            };
                    }
                }
                catch (error) {
                    return { kind: 'error', text: `memory command failed: ${error?.message ?? String(error)}` };
                }
            },
        });
    }
    // ------------------------------------------------------------ teardown
    ctx.effect(() => () => {
        for (const timer of idleTimers.values())
            clearTimeout(timer);
        idleTimers.clear();
        // Deliberately no final checkpoint here. The host gives the whole plugin
        // tree a bounded grace period (5 s for the CLI) and disposes every plugin
        // at once, so a compile started now races the LLM adapter's own disposal
        // and is usually cut off. `session/disposed` still fires on long-lived
        // hosts while the tree is intact; whatever it misses, the next start's
        // backfill finishes. Only in-flight work is awaited.
        liveSessions.clear();
        return ingestor.settle();
    });
    if (config.ingest) {
        background('initial backfill', (async () => {
            if (ingestor.isStopping)
                return;
            // Backfill runs in the background so it never delays the first turn.
            // The host may already be exiting by the time it starts (e.g. `dsh`
            // started without a task): cordis marks the context inactive before
            // our disposer runs, so a late read is expected, not an error.
            const live = liveSessionIds();
            if (live === undefined)
                return;
            const result = await ingestor.backfill(live);
            if (result.scanned > 0)
                log(`backfill: ${result.scanned} stored session(s) checked, ${result.compiled} section(s) written`);
        })());
    }
}
/** A service read that failed only because cordis already marked our context inactive during host shutdown. */
function isHostExiting(error) {
    return /inactive context|INACTIVE_EFFECT|cannot get (required service|property)/.test(String(error?.message ?? error));
}
function findCard(cards, needle) {
    const n = needle.trim().toLowerCase();
    if (!n)
        return undefined;
    return cards.find((c) => c.title.toLowerCase() === n) ?? cards.find((c) => c.title.toLowerCase().includes(n) || c.ref.toLowerCase().includes(n));
}
/** One compiled Record Section rendered for the compaction-rescue snapshot. */
function renderRescueSection(section) {
    const lines = [`- 段落：${section.ref}`, section.summary.trim()];
    if (section.decisions.length > 0) {
        lines.push('决策：');
        for (const decision of section.decisions)
            lines.push(`- ${decision}`);
    }
    if (section.openThreads.length > 0) {
        lines.push('未决线：');
        for (const thread of section.openThreads)
            lines.push(`- ${thread}`);
    }
    if (section.excerpts.length > 0) {
        lines.push('关键摘录：');
        for (const excerpt of section.excerpts)
            lines.push(`- ${excerpt}`);
    }
    return lines.join('\n');
}
