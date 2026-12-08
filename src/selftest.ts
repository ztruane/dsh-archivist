/**
 * Dependency-free checks for the pure halves and the persistence guarantees:
 * redaction, the workspace store, the router, the forgetting arithmetic, the
 * effects outbox, startup backfill, cross-process locking and purge barriers.
 * Run: `npm run selftest`
 * @module ./selftest.ts
 */
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, rm, utimes } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Contracts } from './contracts.ts'
import { Ingestor, cachedRoute, hasPendingRange, parseCompiled } from './ingest.ts'
import { DEFAULT_PROFILES, applyTouch, freshState, strength, tierOf, withOverrides } from './model.ts'
import { hasSecretShape, redact } from './redact.ts'
import { Rescues } from './rescue.ts'
import { parseDates, route, standingCatalog, tokenize } from './search.ts'
import { MemoryStore, covered, rangesOf } from './store.ts'
import { pathHash, readPage, resolveStorageRoot, writePage } from './util.ts'
import { WorkspaceStores } from './workspaces.ts'

const profile = DEFAULT_PROFILES.standard

/** Stores rooted at `<cwd>/.memory`, matching the plugin default. */
function localStores(): WorkspaceStores {
  return new WorkspaceStores((cwd) => resolveStorageRoot('', cwd))
}

// ---------------------------------------------------------------- redaction
{
  const src = 'key = "abcdefgh12345678" token: sk-abcdefghijklmnopqrstuvwxyz0123 Bearer QWERTYUIOPASDFGHJK1234 password=hunter2secret max_tokens: 4096'
  const out = redact(src)
  assert.ok(!out.includes('sk-abcdef'), 'api key redacted')
  assert.ok(!out.includes('hunter2secret'), 'password redacted')
  assert.ok(!out.includes('QWERTYUIOP'), 'bearer redacted')
  assert.ok(!out.includes('abcdefgh12345678'), 'assigned secret redacted')
  assert.ok(out.includes('max_tokens: 4096'), 'innocent token count kept')
  assert.ok(!hasSecretShape(out), 'nothing secret-shaped remains')
  console.log('ok redaction')
}

// ---------------------------------------------------------------- tokenizer / dates
{
  assert.deepEqual(tokenize('Hello 记忆插件 v2'), ['hello', 'v2', '记忆', '忆插', '插件'])
  const now = new Date(2026, 10, 29, 10) // Sunday 2026-11-29
  assert.deepEqual(parseDates('2026-11-28 聊了什么', now), ['2026-11-28'])
  assert.deepEqual(parseDates('11月28日 的事', now), ['2026-11-28'])
  assert.deepEqual(parseDates('回顾 2025年12月', now), ['2025-12'])
  assert.ok(parseDates('昨天和上周三', now).includes('2026-11-28'))
  assert.ok(parseDates('昨天和上周三', now).includes('2026-11-18'))
  assert.equal(parseDates('3天前', now)[0], '2026-11-26')
  assert.equal(parseDates('这个功能没问题', now).length, 0)
  console.log('ok dates')
}

// ---------------------------------------------------------------- forgetting arithmetic
{
  const now = Date.now()
  let state = freshState('topic', profile, now)
  assert.equal(strength(state, now), 1)
  assert.equal(strength(state, now + 7 * 86_400_000).toFixed(3), '0.500', 'one half-life halves strength')
  assert.equal(tierOf(strength(state, now + 8 * 86_400_000), profile), 'warm')
  assert.equal(tierOf(strength(state, now + 30 * 86_400_000), profile), 'cold')
  state = applyTouch(state, 'topic', profile, now)
  assert.equal(state.half_life_days, 14, 'first touch doubles')
  state = applyTouch(state, 'topic', profile, now)
  assert.equal(state.half_life_days, 28, 'second touch doubles again')
  for (let i = 0; i < 10; i++) state = applyTouch(state, 'topic', profile, now)
  assert.equal(state.half_life_days, 365, 'capped')
  assert.equal(strength({ ...state, pinned: true }, now + 10 * 365 * 86_400_000), 1, 'pinned never decays')
  console.log('ok strength')
}

// ---------------------------------------------------------------- workspace stores, contracts, router
{
  const base = await mkdtemp(join(tmpdir(), 'dsh-archivist-'))
  try {
    const cwdA = join(base, 'project-a')
    const cwdB = join(base, 'project-b')
    const stores = localStores()
    const store = stores.get(cwdA)
    assert.equal(store.root, join(resolve(cwdA), '.memory'), 'default root is workspace-local')
    assert.equal(stores.get(cwdA), store, 'the hub caches one store per cwd')
    assert.equal(stores.get(cwdB).root, join(resolve(cwdB), '.memory'), 'each workspace gets its own root')

    const createdAt = new Date(2026, 10, 29, 10).getTime()
    await store.ensureSession({ id: 's1', cwd: cwdA, createdAt, title: '讨论记忆插件的路由设计' }, profile)
    const sessionRef = store.refOf(store.sessionPath(cwdA, 's1'))

    const section = {
      key: 'abc123',
      cause: 'compaction' as const,
      seqFrom: 10,
      seqTo: 40,
      through: 40,
      lastSurfaceSeq: 40,
      date: '2026-11-29',
      summary: '决定 Router 用 BM25 先行。',
      decisions: ['Router 规则/BM25 优先'],
      openThreads: ['LLM 兜底阈值未定'],
      excerpts: ['用户：一定要有设置界面'],
      topics: ['记忆插件', '上下文压缩'],
    }
    const first = await store.appendSection(cwdA, 's1', section, profile)
    assert.ok(first?.ref.endsWith('#s1'), `anchor ref ${first?.ref}`)
    assert.equal(await store.appendSection(cwdA, 's1', section, profile), undefined, 'idempotent on key')
    await store.setSynopsis(cwdA, 's1', '会话讨论了记忆插件的路由设计，决定 BM25 先行。')
    await store.appendSection(cwdA, 's1', { ...section, key: 'idle-60', cause: 'idle', summary: '后半段聊了设置界面。', through: 60 }, profile)

    const page = await store.readRef(first!.ref)
    assert.ok(page?.text.includes('决定 Router 用 BM25 先行'), 'anchor read returns only the section')
    assert.ok(!page!.text.includes('后半段'), 'anchor read excludes later sections')
    const whole = await store.readRef(store.refOf(store.sessionPath(cwdA, 's1')))
    assert.ok(whole!.text.includes('## Synopsis\n\n会话讨论了记忆插件的路由设计'))
    assert.ok(whole!.text.includes('<a id="s2"></a>'))

    await store.attachTopic(cwdA, '记忆插件', 'BM25 先行', first!.ref, '2026-11-29', profile)
    let card = store.findTopic(cwdA, '记忆插件')
    assert.ok(card?.inInbox, 'first sighting lands in the inbox')
    await store.attachTopic(cwdA, '记忆插件', '再次提到', first!.ref, '2026-11-29', profile)
    assert.ok(store.findTopic(cwdA, '记忆插件')?.inInbox, 'same session does not promote')
    await store.ensureSession({ id: 's2', cwd: cwdA, createdAt, title: '又一个会话' }, profile)
    const ref2 = store.refOf(store.sessionPath(cwdA, 's2'))
    await store.attachTopic(cwdA, '记忆插件', '第二个会话也提到', `${ref2}#s1`, '2026-11-29', profile)
    card = store.findTopic(cwdA, '记忆插件')
    assert.ok(card && !card.inInbox, 'second session promotes to a Topic Page')
    assert.equal(card.state?.touches, 1)

    const cards = store.visible()
    assert.ok(cards.some((c) => c.kind === 'daily'), 'daily digest exists for today')
    const other = stores.get(cwdB)
    assert.equal(other.all().length, 0, 'another workspace starts empty')
    assert.equal(await other.readRef('sessions/s1.md'), undefined, 'another workspace cannot read the page')
    assert.equal(store.canRead('sessions/s1.md'), true, 'own page is readable')
    assert.equal(store.canRead('contracts/workspace.md'), false, 'contracts are plugin metadata, not model pages')

    const hit = route('上次讨论记忆插件的时候怎么说的', cards, profile)
    assert.ok(hit.cards.some((c) => c.kind === 'topic' && c.title === '记忆插件'), 'topic title hit')
    assert.ok(hit.signals.includes('cue'))
    const byDate = route('2026-11-29 聊了什么', cards, profile)
    assert.ok(byDate.cards.some((c) => c.kind === 'daily'), 'date → daily digest')
    const none = route('今天天气怎么样', cards, profile)
    assert.equal(none.cards.length, 0, 'irrelevant message recalls nothing')

    const catalog = standingCatalog(cards, profile, new Date(2026, 10, 29, 12))
    assert.ok(catalog.includes('<memory_catalog>') && catalog.includes('日摘要'), catalog)
    assert.ok(!catalog.includes('来源：'), 'the catalog has no cross-workspace labels')

    const contracts = new Contracts(stores)
    await contracts.add(cwdA, '提交前跑测试')
    assert.equal((await contracts.active(cwdB)).length, 0, 'contracts are workspace-only')
    assert.ok((await contracts.render(cwdA)).includes('提交前跑测试'))
    const p = await contracts.propose(cwdA, '以后都先给方案再动手', '用户说以后都', sessionRef)
    assert.equal((await contracts.proposals(cwdA)).length, 1)
    await contracts.resolveProposal(cwdA, p.id, 'confirm')
    assert.equal((await contracts.active(cwdA)).length, 2)
    assert.equal((await contracts.proposals(cwdA)).length, 0)

    assert.throws(() => store.resolveRef('../../etc/passwd'), 'path traversal refused')
    console.log('ok workspace store / contracts / router')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- compaction card
{
  const base = await mkdtemp(join(tmpdir(), 'dsh-archivist-card-'))
  try {
    const cwd = join(base, 'project')
    const store = localStores().get(cwd)
    await store.ensureSession({ id: 'card', cwd, createdAt: Date.now(), title: '压缩卡片测试' }, profile)
    await store.appendSection(
      cwd,
      'card',
      {
        key: 'k1',
        cause: 'compaction',
        seqFrom: 1,
        seqTo: 4,
        date: '2026-12-04',
        summary: '第一段总结',
        decisions: ['决定一'],
        openThreads: ['待办一'],
        excerpts: [],
        topics: ['记忆插件'],
      },
      profile,
    )
    await store.appendSection(
      cwd,
      'card',
      {
        key: 'k2',
        cause: 'idle',
        seqFrom: 5,
        seqTo: 8,
        date: '2026-12-04',
        summary: '第二段总结',
        decisions: ['决定二'],
        openThreads: ['待办二'],
        excerpts: ['关键原文二'],
        topics: ['上下文压缩'],
      },
      profile,
    )
    await store.setSynopsis(cwd, 'card', '整个会话的梗概：压缩改由记忆库生成索引。')
    const card = await store.compactionCard(cwd, 'card')
    assert.ok(card, 'card exists for a compiled session')
    assert.ok(card!.includes('压缩卡片测试'), 'card names the session')
    assert.ok(card!.includes('整个会话的梗概'), 'card carries the session synopsis')
    assert.ok(card!.includes('s1') && card!.includes('s2'), 'card points at record anchors')
    assert.ok(card!.includes('第二段总结'), 'card carries the latest section')
    assert.ok(card!.includes('涉及主题'), 'card lists topics')
    assert.ok(card!.includes('memory_read'), 'card tells the model how to drill down')
    assert.ok(card!.length <= 2_400, 'default card cap')
    const small = await store.compactionCard(cwd, 'card', 200)
    assert.ok(small && small.length <= 200, 'explicit cap is respected')
    assert.ok(small!.includes('…'), 'clipped card is marked')
    assert.equal(await store.compactionCard(cwd, 'missing'), undefined, 'missing session has no card')
    console.log('ok compaction card')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- root resolution and shared bases
{
  const base = await mkdtemp(join(tmpdir(), 'dsh-archivist-base-'))
  try {
    const cwdA = join(base, 'project-a')
    const cwdB = join(base, 'project-b')
    assert.equal(resolveStorageRoot('', cwdA), join(resolve(cwdA), '.memory'), 'empty setting is workspace-local')
    assert.equal(resolveStorageRoot('state/memory', cwdA), join(resolve(cwdA), 'state', 'memory'), 'relative paths stay in the workspace')
    assert.equal(resolveStorageRoot('~/dsh-archivist', cwdA), join(homedir(), 'dsh-archivist', `ws-${pathHash(resolve(cwdA))}`), '~ is expanded and partitioned')
    assert.equal(resolveStorageRoot('~', cwdA), join(homedir(), `ws-${pathHash(resolve(cwdA))}`), 'bare ~ is expanded')
    assert.throws(() => resolveStorageRoot('bad\0path', cwdA), /NUL/, 'NUL bytes are refused')

    // An absolute setting is a shared base partitioned per workspace. One
    // installation setting still cannot leak pages across projects.
    const shared: WorkspaceStores = new WorkspaceStores((cwd) => resolveStorageRoot(base, cwd))
    const a = shared.get(cwdA)
    const b = shared.get(cwdB)
    assert.equal(a.root, join(resolve(base), `ws-${pathHash(resolve(cwdA))}`))
    assert.notEqual(a.root, b.root)
    await a.ensureSession({ id: 'only-a', cwd: cwdA, createdAt: Date.now(), title: 'A only' }, profile)
    assert.ok(a.all().some((card) => card.title === 'A only'))
    assert.equal(b.all().length, 0, 'the shared base does not expose A to B')
    console.log('ok storage roots')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- profiles, ranges, dates, topics, contracts, purge
{
  const now = new Date(2026, 11, 1, 12)
  const custom = withOverrides(DEFAULT_PROFILES.standard, {
    topicCapDays: Number.POSITIVE_INFINITY,
    hotThreshold: 0,
    warmThreshold: 0.2,
  })
  assert.equal(custom.topicCapDays, Number.POSITIVE_INFINITY, 'uncapped half-life accepted')
  assert.equal(custom.hotThreshold, 0.2, 'thresholds stay ordered')
  assert.equal(custom.warmThreshold, 0, 'zero threshold accepted')
  assert.equal(
    withOverrides(DEFAULT_PROFILES.standard, { topicCapDays: 0 }).topicCapDays,
    Number.POSITIVE_INFINITY,
    'zero cap is the YAML-safe spelling of uncapped',
  )
  console.log('ok profiles')

  const root = await mkdtemp(join(tmpdir(), 'dsh-archivist-'))
  try {
    const cwd = join(root, 'project-c')
    const stores = localStores()
    const store = stores.get(cwd)
    const createdAt = new Date(2026, 10, 20, 9).getTime()
    await store.ensureSession({ id: 's1', cwd, createdAt, title: '旧会话' }, profile)
    const base = {
      cause: 'idle' as const,
      decisions: [] as string[],
      openThreads: [] as string[],
      excerpts: [] as string[],
      topics: [] as string[],
    }
    await store.appendSection(cwd, 's1', { ...base, key: 'late', seqFrom: 100, seqTo: 120, through: 120, lastSurfaceSeq: 120, date: '2026-11-21', summary: '后编译的一段' }, profile)
    await store.appendSection(cwd, 's1', { ...base, key: 'early', seqFrom: 10, seqTo: 20, through: 20, lastSurfaceSeq: 120, date: '2026-11-20', summary: '先编译的一段' }, profile)
    const record = await readPage(store.sessionPath(cwd, 's1'))
    assert.deepEqual(rangesOf(record!.meta), [[10, 20], [100, 120]], 'out-of-order ranges merge')
    assert.ok(covered(rangesOf(record!.meta), 15), 'early range covered')
    assert.ok(!covered(rangesOf(record!.meta), 50), 'gap stays uncovered')
    assert.ok(await readPage(store.dailyPath(cwd, '2026-11-21')), 'section filed under its own date')
    assert.ok(!(await readPage(store.dailyPath(cwd, '2026-12-01'))), 'no phantom digest for today')

    const sessionRef = store.refOf(store.sessionPath(cwd, 's1'))
    await store.attachTopic(cwd, '同会话主题', '第一段', `${sessionRef}#s1`, '2026-11-20', profile)
    assert.ok(store.findTopic(cwd, '同会话主题')?.inInbox, 'first section lands in the inbox')
    await store.attachTopic(cwd, '同会话主题', '第二段', `${sessionRef}#s2`, '2026-11-21', profile, '旧结论被推翻')
    const topic = store.findTopic(cwd, '同会话主题')
    assert.ok(topic && !topic.inInbox, 'a second section promotes within the same session')
    const topicPage = await store.readRef(topic!.ref)
    assert.ok(topicPage?.text.includes('## 被推翻的结论') && topicPage.text.includes('旧结论被推翻'), 'refuted section is maintained')

    await store.attachTopic(cwd, 'A/B', '斜杠第一段', `${sessionRef}#s3`, '2026-11-20', profile)
    await store.attachTopic(cwd, 'A/B', '斜杠第二段', `${sessionRef}#s4`, '2026-11-21', profile)
    await store.attachTopic(cwd, 'A:B', '冒号第一段', `${sessionRef}#s5`, '2026-11-20', profile)
    await store.attachTopic(cwd, 'A:B', '冒号第二段', `${sessionRef}#s6`, '2026-11-21', profile)
    const slash = store.findTopic(cwd, 'A/B')
    const colon = store.findTopic(cwd, 'A:B')
    assert.ok(slash && colon && slash.ref !== colon.ref, 'titles that slugify alike get distinct pages')
    assert.ok((await store.readRef(colon!.ref))?.text.includes('冒号第二段'), 'second colliding page keeps its own notes')

    await store.attachTopic(cwd, '手动晋升主题', '用户亲手确认', `${sessionRef}#s7`, '2026-11-20', profile)
    const inboxCard = store.findTopic(cwd, '手动晋升主题')
    assert.ok(inboxCard?.inInbox, 'explicit confirmation starts from the inbox')
    assert.equal(await store.promoteTopic(cwd, inboxCard!.ref, profile), true, 'user confirmation promotes the inbox entry')
    const promoted = store.findTopic(cwd, '手动晋升主题')
    assert.ok(promoted && !promoted.inInbox, 'promoted topic leaves the inbox')
    assert.ok((await store.readRef(promoted!.ref))?.text.includes('用户亲手确认'), 'promotion carries the occurrence notes')
    assert.equal(await store.promoteTopic(cwd, promoted!.ref, profile), false, 'promotion is not repeatable')

    await store.noteProgress(cwd, 's1', 130, 120)
    const progressed = (await readPage(store.sessionPath(cwd, 's1')))!
    assert.equal(progressed.meta.last_seq, 130, 'per-turn progress stamped')
    assert.equal(progressed.meta.last_surface_seq, 120, 'surface watermark ignores turn/end holes')
    assert.equal(hasPendingRange(progressed.meta), false, 'a turn/end hole does not look pending')

    const cards = store.visible()
    const old = standingCatalog(cards, profile, now)
    assert.ok(!old.includes('2026-11-21'), 'old daily digest leaves the catalog')
    const explicit = route('2026-11-21 聊了什么', cards, profile, now)
    assert.ok(explicit.cards.some((c) => c.kind === 'daily' && c.date === '2026-11-21'), 'explicit date still reaches it')

    await store.forget(topic!)
    const forgotten = store.findTopic(cwd, '同会话主题')!
    assert.equal(tierOf(strength(forgotten.state!, now.getTime()), profile), 'cold', 'forget forces cold')
    const named = route('同会话主题 怎么说的', store.visible(), profile, now)
    assert.ok(named.cards.some((c) => c.title === '同会话主题'), 'explicit topic name reaches cold memory')

    const contracts = new Contracts(stores)
    const contractFile = store.contractPath()
    await contracts.add(cwd, '旧规则')
    await writePage(
      contractFile,
      { type: 'contracts' },
      '# Contracts\n\n## 生效中\n\n- 手改的规则\n\n## 已撤回 / 被取代\n\n- 旧规则\n',
    )
    const active = await contracts.active(cwd)
    assert.deepEqual(active.map((c) => c.text), ['手改的规则'], 'body is authoritative')
    assert.ok(contracts.renderSync(cwd).includes('手改的规则'), 'sync render sees hand edits')
    const duplicate = await contracts.add(cwd, '手改的规则')
    assert.equal(duplicate.id, active[0].id, 'identical active rule is deduped')
    assert.ok((await contracts.conflicts(cwd, '不要手改的规则')).length > 0, 'conflict heuristic fires')
    const temporary = await contracts.add(cwd, '临时规则')
    assert.ok(await contracts.retract(cwd, temporary.id), 'retract succeeds')
    const superseded = await contracts.superseded(cwd)
    assert.ok(
      superseded.some((c) => c.id === temporary.id && c.until),
      'retracted rule is kept as superseded with an until date',
    )
    assert.ok(!(await contracts.active(cwd)).some((c) => c.id === temporary.id), 'retracted rule is no longer injected')

    const purged = await stores.purge(cwd)
    assert.equal(purged, store.root)
    assert.equal(store.isClosed, true, 'purged store rejects further writes')
    await assert.rejects(store.ensureSession({ id: 'after', cwd, createdAt, title: 'after' }, profile), /purged/)
    assert.equal(await readPage(store.sessionPath(cwd, 's1')), undefined, 'purge deletes the workspace')
    const fresh = stores.get(cwd)
    assert.notEqual(fresh, store, 'the hub discards the purged store')
    assert.equal(fresh.isClosed, false, 'the next lookup gets a live store')
    assert.equal(fresh.all().length, 0)
    console.log('ok ranges / topics / contracts / purge barrier')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- compaction rescue timing
{
  const rescues = new Rescues()
  rescues.begin('s1', 'k1', 10, 'raw excerpt')
  assert.equal(rescues.get('s1')?.compiled.length, 0, 'rescue starts with the raw excerpt')
  assert.ok(rescues.replace('s1', 'k1', 'compiled section'), 'matching compile attaches')
  assert.deepEqual(rescues.get('s1')?.compiled, ['compiled section'], 'compiled section replaces raw')
  assert.ok(!rescues.clear('s1', 10), 'a response at the compaction seq does not clear')
  assert.ok(rescues.clear('s1', 11), 'a response past the compaction seq clears')
  assert.equal(rescues.get('s1'), undefined, 'cleared rescue is gone')

  rescues.begin('s1', 'old', 20, 'old raw')
  rescues.begin('s1', 'new', 30, 'new raw')
  assert.ok(!rescues.replace('s1', 'old', 'stale section'), 'a stale compile is ignored')
  assert.ok(rescues.replace('s1', 'new', 'fresh section'), 'the newest compile attaches')
  assert.deepEqual(rescues.get('s1')?.compiled, ['fresh section'], 'only the newest section survives')
  rescues.drop('s1')
  assert.equal(rescues.size, 0, 'drop forgets the session')
  console.log('ok rescue timing')
}

// ---------------------------------------------------------------- ingestion: child folding + compaction rescue
{
  const root = await mkdtemp(join(tmpdir(), 'dsh-archivist-'))
  try {
    const cwd = join(root, 'project-ingest')
    const stores = localStores()
    const store = stores.get(cwd)
    const createdAt = new Date(2026, 11, 1, 9).getTime()
    const reply = JSON.stringify({
      synopsis: '父会话梗概',
      section: {
        summary: '子代理完成了检索。',
        decisions: ['采用 BM25'],
        open_threads: [],
        excerpts: ['子：已跑完测试'],
      },
      topics: [{ name: '子代理协作', note: '子会话结果回填父会话' }],
      contract_candidates: [],
    })
    const streamOf = (text: string) =>
      (async function* () {
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    let calls = 0
    const parent: any = {
      id: 'parent',
      header: { cwd, createdAt: new Date(createdAt).toISOString() },
      events: [],
      requestHeader: () => ({ config: { provider: 'fake', model: 'm' } }),
    }
    const ctx = {
      sessions: { get: (id: string) => (id === 'parent' ? parent : undefined) },
      llm: {
        stream: () => {
          calls++
          return streamOf(reply)
        },
      },
    }
    const rescues: Array<{ session: string; key: string; ref: string }> = []
    const ingestor = new Ingestor({
      ctx,
      storeFor: (where) => stores.get(where),
      contracts: { propose: async () => ({}), active: async () => [], hasActive: async () => false },
      profileFor: () => ({ name: 'standard', numbers: profile, compileProvider: '', compileModel: '' }),
      log: () => {},
      rescue: (sessionId, key, section) => rescues.push({ session: sessionId, key, ref: section.ref }),
    })
    const human = (seq: number, text: string) => ({
      seq,
      type: 'user/message',
      time: createdAt + seq * 1000,
      data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
    })
    const assistant = (seq: number, text: string) => ({
      seq,
      type: 'assistant/message',
      time: createdAt + seq * 1000,
      data: { message: { content: [{ type: 'text', text }] } },
    })
    parent.events.push(human(0, '帮我看一下记忆插件'), assistant(1, '好的'))
    const child: any = {
      id: 'child',
      header: { cwd, parentSession: 'parent', createdAt: new Date(createdAt).toISOString() },
      events: [human(0, '检索相关实现'), assistant(1, '已找到')],
      requestHeader: () => ({ config: { provider: 'fake', model: 'm' } }),
    }
    await store.ensureSession({ id: 'parent', cwd, createdAt, title: '父会话' }, profile)
    await ingestor.checkpointChild(child)
    let parentPage = await readPage(store.sessionPath(cwd, 'parent'))
    assert.deepEqual(rangesOf(parentPage!.meta), [], 'child seqs never enter parent ranges')
    assert.equal((parentPage!.meta.absorbed_children as Record<string, number>).child, 1, 'child high-water mark recorded')
    assert.ok(parentPage!.body.includes('§1 · child'), 'child section appended to the parent')
    assert.ok(parentPage!.body.includes('子代理完成了检索'), 'child compile content landed')
    assert.ok(store.findTopic(cwd, '子代理协作')?.inInbox, 'child topics attach to the parent workspace')

    const before = calls
    await ingestor.checkpointChild(child)
    assert.equal(calls, before, 'no compile when the child has no new events')

    parent.events.push(
      { seq: 2, type: 'compaction/start', time: createdAt + 2000, data: { compactionId: 'k1' } },
      { seq: 3, type: 'compaction/summary', time: createdAt + 3000, data: { compactionId: 'k1', shadowedSeqs: [0, 1] } },
      { seq: 4, type: 'compaction/end', time: createdAt + 4000, data: { compactionId: 'k1' } },
    )
    await ingestor.checkpoint(parent, 'compaction', [0, 1])
    assert.equal(rescues.length, 1, 'rescue callback fired once')
    assert.equal(rescues[0].session, 'parent', 'rescue is addressed to the compacted session')
    assert.equal(rescues[0].key, 'k1', 'rescue is keyed by the compaction id')
    assert.ok(rescues[0].ref.endsWith('#s2'), `rescue ref points at the compiled section (${rescues[0].ref})`)
    parentPage = await readPage(store.sessionPath(cwd, 'parent'))
    assert.ok(parentPage!.body.includes('§2 · compaction'), 'compaction section appended')
    assert.equal((parentPage!.body.match(/§1 · child/g) ?? []).length, 1, 'child section not duplicated')
    console.log('ok ingestion / child folding / rescue')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- effects outbox + startup backfill
{
  const root = await mkdtemp(join(tmpdir(), 'dsh-archivist-'))
  try {
    assert.equal(hasPendingRange({ sections: 0 }), true, 'a bare stub may have unseen events')
    assert.equal(hasPendingRange({ sections: 1, last_seq: 5, compiled_ranges: [[0, 5]] }), false, 'fully covered')
    assert.equal(hasPendingRange({ sections: 1, last_seq: 9, compiled_ranges: [[0, 5]] }), true, 'log grew past the compiled range')
    assert.equal(hasPendingRange({ sections: 2, last_seq: 9, compiled_ranges: [[0, 2], [4, 9]] }), true, 'a hole inside the range is pending')
    assert.equal(
      hasPendingRange({ sections: 2, last_seq: 610, last_surface_seq: 608, compiled_ranges: [[7, 608]] }),
      false,
      'turn/end seqs after the last surface event are not pending',
    )
    assert.equal(
      hasPendingRange({ sections: 2, last_seq: 611, last_surface_seq: 610, compiled_ranges: [[7, 608]] }),
      true,
      'a new surface event past the range is pending',
    )

    const cwd = join(root, 'project-backfill')
    const stores = localStores()
    const store = stores.get(cwd)
    const createdAt = new Date(2026, 11, 1, 9).getTime()
    const reply = JSON.stringify({
      synopsis: '补录后的梗概',
      section: { summary: '上次会话的结论。', decisions: [], open_threads: [], excerpts: [] },
      topics: [],
      contract_candidates: [],
    })
    const human = (seq: number, text: string) => ({
      seq,
      type: 'user/message',
      time: createdAt + seq * 1000,
      data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
    })
    const assistant = (seq: number, text: string) => ({
      seq,
      type: 'assistant/message',
      time: createdAt + seq * 1000,
      data: { message: { content: [{ type: 'text', text }] } },
    })
    const logs: any = {
      s_old: [human(0, '上次的第一个问题'), assistant(1, '答'), human(2, '第二个问题'), assistant(3, '答')],
      s_live: [human(0, '正在进行的会话'), assistant(1, '答')],
      s_unknown: [human(0, '插件安装前的会话'), assistant(1, '答')],
    }
    let calls = 0
    let routes = 0
    const proposals: Array<{ text: string; reason: string }> = []
    const ctx = {
      llm: {
        stream: () => {
          calls++
          return (async function* () {
            yield { type: 'text-delta', index: 0, text: reply }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      },
      sessionPersistence: {
        list: async () => Object.keys(logs).map((id) => ({ id, cwd, createdAt })),
        readFrom: async (id: string) => ({ meta: { id }, events: logs[id] }),
      },
    }
    const ingestor = new Ingestor({
      ctx,
      storeFor: (where) => stores.get(where),
      contracts: {
        propose: async (_cwd, text, reason) => {
          proposals.push({ text, reason })
          return {}
        },
        active: async () => [],
        hasActive: async () => false,
      },
      profileFor: () => ({ name: 'standard', numbers: profile, compileProvider: '', compileModel: '' }),
      log: () => {},
      defaultRoute: () => {
        routes++
        return { provider: 'fake', model: 'default' }
      },
    })
    await store.ensureSession({ id: 's_old', cwd, createdAt, title: '上次会话' }, profile)
    await store.ensureSession({ id: 's_live', cwd, createdAt, title: '活跃会话' }, profile)
    await store.noteProgress(cwd, 's_old', 3, 3)

    // A section committed by a process that died before its projections: the
    // outbox must replay on startup even though the log itself is covered.
    await store.ensureSession({ id: 's_effects', cwd, createdAt, title: '带副作用' }, profile)
    const effectSection = {
      key: 'end:0-1',
      cause: 'end' as const,
      seqFrom: 0,
      seqTo: 1,
      through: 1,
      lastSurfaceSeq: 1,
      date: '2026-12-01',
      summary: '已提交但投影中断。',
      decisions: [],
      openThreads: [],
      excerpts: [],
      topics: ['投影主题'],
      effects: {
        topics: [{ name: '投影主题', note: '从 outbox 重放' }],
        contracts: [{ text: '以后先重放副作用', reason: '崩溃恢复' }],
      },
    }
    await store.appendSection(cwd, 's_effects', effectSection, profile)
    assert.equal((await store.pendingEffects(cwd, 's_effects')).length, 1, 'effects are committed with the section')
    assert.equal(hasPendingRange((await readPage(store.sessionPath(cwd, 's_effects')))!.meta), false, 'the section covers the log')
    logs.s_effects = [human(0, '带副作用'), assistant(1, '好')]

    const first = await ingestor.backfill(['s_live'])
    assert.equal(first.compiled, 1, 'only the stale session with pending progress is compiled')
    assert.equal(calls, 1)
    assert.ok(routes >= 1, 'a stored session has no request header, so the default route is used')
    const page = await readPage(store.sessionPath(cwd, 's_old'))
    assert.ok(page!.body.includes('§1 · end'), 'backfilled section is labelled as an end checkpoint')
    assert.ok(page!.body.includes('上次会话的结论'), 'compiled content landed')
    assert.equal(hasPendingRange(page!.meta), false, 'coverage now reaches the stamped progress')
    assert.ok(!(await readPage(store.sessionPath(cwd, 's_unknown'))), 'an unknown session never gets a record')

    assert.equal((await store.pendingEffects(cwd, 's_effects')).length, 0, 'the startup replay clears the outbox')
    assert.ok(store.findTopic(cwd, '投影主题')?.inInbox, 'replayed topic reached the inbox')
    assert.deepEqual(proposals, [{ text: '以后先重放副作用', reason: '崩溃恢复' }], 'replayed contract proposal queued once')

    const second = await ingestor.backfill(['s_live'])
    assert.deepEqual(second, { scanned: 0, compiled: 0 }, 'a second start finds nothing to do')
    assert.equal(calls, 1, 'no repeated model call')
    assert.equal(proposals.length, 1, 'a cleared effect is not replayed again')

    // A crash between promoting a topic and clearing the outbox must not append
    // the note twice or apply a second Touch on replay.
    const secondRef = 'sessions/s_other.md#s1'
    await store.attachTopic(cwd, '投影主题', '第二条投影', secondRef, '2026-12-02', profile)
    const topic = store.findTopic(cwd, '投影主题')!
    assert.equal(topic.inInbox, false, 'the second occurrence promoted the topic')
    const beforeReplay = await readPage(topic.path)
    await store.attachTopic(cwd, '投影主题', '第二条投影', secondRef, '2026-12-02', profile)
    const afterReplay = await readPage(topic.path)
    assert.equal(afterReplay!.meta.touches, beforeReplay!.meta.touches, 'replayed promotion does not Touch twice')
    assert.equal((afterReplay!.body.match(/第二条投影/g) ?? []).length, 1, 'replayed promotion keeps one note')

    // Teardown while a backfill is in flight: it must stop taking sessions,
    // never lose the one in hand, and settle() must not return early.
    logs.s_third = [human(0, '第三个历史会话'), assistant(1, '答')]
    logs.s_fourth = [human(0, '第四个历史会话'), assistant(1, '答')]
    await store.ensureSession({ id: 's_third', cwd, createdAt, title: '三' }, profile)
    await store.ensureSession({ id: 's_fourth', cwd, createdAt, title: '四' }, profile)
    const callsBefore = calls
    const inFlight = ingestor.backfill([])
    await ingestor.settle()
    const drained = await inFlight
    const written = drained.compiled
    assert.ok(written >= 0 && written <= 2, `at most the two stale sessions are compiled (${written})`)
    assert.equal(calls - callsBefore, written, 'every model call corresponds to a written section')
    const after = await ingestor.backfill([])
    assert.deepEqual(after, { scanned: 0, compiled: 0 }, 'a stopped ingestor takes no new work')

    // A checkpoint queued after settle (e.g. session/disposed firing during
    // host shutdown) must not touch the context, which is already inactive.
    const callsAtStop = calls
    await ingestor.checkpoint({ id: 's_live', header: { cwd }, events: logs.s_live }, 'end')
    await ingestor.checkpointChild({ id: 'c', header: { cwd, parentSession: 's_live' }, events: [] })
    assert.equal(calls, callsAtStop, 'no compile starts after settle')
    console.log('ok effects outbox / backfill / stopped ingestor')

    // The route read only works while the context is active.
    let active = true
    const route = cachedRoute(() => {
      if (!active) throw new Error('inactive context')
      return { provider: 'fake', model: 'default' }
    })
    assert.deepEqual(route(), { provider: 'fake', model: 'default' })
    active = false
    assert.deepEqual(route(), { provider: 'fake', model: 'default' }, 'last known route survives an inactive context')
    assert.equal(cachedRoute(() => undefined)(), undefined, 'nothing to fall back to')
    console.log('ok backfill')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- cross-process lock
{
  const root = await mkdtemp(join(tmpdir(), 'dsh-archivist-lock-'))
  try {
    const cwd = join(root, 'project-lock')
    const a = new MemoryStore(root, cwd)
    const b = new MemoryStore(root, cwd)
    let active = 0
    let maxActive = 0
    const task = async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((done) => setTimeout(done, 120))
      active--
    }
    await Promise.all([a.locked('shared-page', task), b.locked('shared-page', task)])
    assert.equal(maxActive, 1, 'two stores on one root serialize the same page')

    const lockDir = join(root, '.locks')
    const lock = join(lockDir, `${pathHash('stale-page')}.lock`)
    await mkdir(lock, { recursive: true })
    const old = new Date(Date.now() - 60_000)
    await utimes(lock, old, old)
    const started = Date.now()
    await a.locked('stale-page', async () => {
      active++
    })
    assert.ok(Date.now() - started < 5_000, 'a stale lock is broken instead of blocking forever')
    await assert.rejects(access(lock), 'the lock directory is removed after the write')

    await a.locked('clean-page', async () => {
      await access(join(lockDir, `${pathHash('clean-page')}.lock`))
    })
    await assert.rejects(access(join(lockDir, `${pathHash('clean-page')}.lock`)), 'no lock survives a successful write')

    // A rejected write must not poison the queue for that path: the next writer
    // still runs instead of inheriting the old failure.
    await assert.rejects(
      a.locked('failing-page', async () => {
        throw new Error('write failed')
      }),
      /write failed/,
    )
    let recovered = false
    await a.locked('failing-page', async () => {
      recovered = true
    })
    assert.equal(recovered, true, 'a failed write does not wedge later writes')
    console.log('ok cross-process lock')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- atomic refresh
{
  // Boot queues two full refreshes back to back; the first must not resolve
  // onto an index that the second has already emptied.
  const root = await mkdtemp(join(tmpdir(), 'dsh-archivist-'))
  try {
    const cwd = join(root, 'project-a')
    const store = new MemoryStore(root, cwd)
    await store.ensureSession({ id: 's1', cwd, createdAt: Date.now(), title: 't' }, DEFAULT_PROFILES.standard)
    await store.refresh()
    const baseline = store.all().length
    assert.ok(baseline > 0, 'baseline index')
    const first = store.refresh()
    const second = store.refresh()
    await first
    assert.equal(store.all().length, baseline, 'index stays complete while a second refresh is queued')
    await second
    assert.equal(store.all().length, baseline)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
  console.log('ok atomic refresh')
}

// ---------------------------------------------------------------- derived pages
{
  const root = await mkdtemp(join(tmpdir(), 'dsh-archivist-'))
  try {
    const cwd = join(root, 'project-repair')
    const stores = localStores()
    const store = stores.get(cwd)
    const createdAt = new Date(2026, 11, 1, 9).getTime()
    await store.ensureSession({ id: 's1', cwd, createdAt, title: '派生页会话' }, profile)
    await store.appendSection(
      cwd,
      's1',
      {
        key: 'end:0-1',
        cause: 'end',
        seqFrom: 0,
        seqTo: 1,
        through: 1,
        lastSurfaceSeq: 1,
        date: '2026-12-01',
        summary: '用于重建日摘要。',
        decisions: [],
        openThreads: [],
        excerpts: [],
        topics: [],
      },
      profile,
    )
    // Simulate a derived Daily Digest that drifted from the Session Record.
    const daily = store.dailyPath(cwd, '2026-12-01')
    await writePage(daily, { type: 'daily', date: '2026-12-01', sessions: [], topics: [] }, '# 2026-12-01\n')
    const result = await store.repair()
    assert.ok(result.cards > 0, 'repair reindexes the pages')
    const rebuilt = await readPage(daily)
    assert.equal((rebuilt!.meta.sessions as unknown[]).length, 1, 'the digest is rebuilt from Session Records')
    assert.ok(rebuilt!.body.includes('派生页会话'), 'the rebuilt digest carries the session title')
    console.log('ok derived-page repair')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- compiler output parsing
{
  const parsed = parseCompiled('```json\n{"synopsis":"s","section":{"summary":"m","decisions":["d"],"open_threads":[],"excerpts":[]},"topics":[{"name":"t","note":"n"}],"contract_candidates":[{"text":"以后都 x","scope":"global","reason":"r"}]}\n```')
  assert.equal(parsed.synopsis, 's')
  assert.deepEqual(parsed.section.decisions, ['d'])
  assert.equal('scope' in parsed.contract_candidates[0], false, 'compiler candidate scope is discarded')
  const refuted = parseCompiled('{"topics":[{"name":"t","note":"n","refuted":"旧说法"}],"section":{"summary":"m"}}')
  assert.equal(refuted.topics[0].refuted, '旧说法')
  const withState = parseCompiled(
    JSON.stringify({
      topics: [
        { name: 't', note: 'n', state: { conclusions: ['结论一', '  '], open_threads: ['待定'] } },
        { name: 'u', note: 'n', state: { conclusions: [], open_threads: [] } },
      ],
      section: { summary: 'm' },
    }),
  )
  assert.deepEqual(withState.topics[0].state, { conclusions: ['结论一'], openThreads: ['待定'] })
  assert.equal(withState.topics[1].state, undefined, 'an empty state is dropped rather than stored')
  assert.throws(() => parseCompiled('no json here'))
  console.log('ok parseCompiled')
}

// ---------------------------------------------------------------- topic state and session topic index (ADR-0022)
{
  const base = await mkdtemp(join(tmpdir(), 'dsh-archivist-state-'))
  try {
    const cwd = join(base, 'project')
    const stores = localStores()
    const store = stores.get(cwd)
    const createdAt = new Date(2026, 11, 1, 10).getTime()
    await store.ensureSession({ id: 's1', cwd, createdAt, title: '一次会话里聊了两件事' }, profile)
    const ref = store.refOf(store.sessionPath(cwd, 's1'))
    const section = {
      key: 'k1',
      cause: 'idle' as const,
      seqFrom: 1,
      seqTo: 10,
      through: 10,
      lastSurfaceSeq: 10,
      date: '2026-12-01',
      summary: '聊了 A 和 B。',
      decisions: [],
      openThreads: [],
      excerpts: [],
      topics: ['主题 A', '主题 B'],
      effects: {
        topics: [
          { name: '主题 A', note: 'A 的结论', state: { conclusions: ['A 成立'], openThreads: ['A 待验'] } },
          { name: '主题 B', note: 'B 的结论' },
        ],
        contracts: [],
      },
    }
    await store.appendSection(cwd, 's1', section, profile)

    // The Session Topic Index lists every topic of the section, with anchors.
    const sessionPage = await store.readRef(ref)
    assert.ok(sessionPage!.text.includes('## 主题'), 'the session page gains a topic index')
    assert.ok(sessionPage!.text.includes('- 主题 A — A 的结论 · ← #s1'), sessionPage!.text)
    assert.ok(sessionPage!.text.includes('- 主题 B — B 的结论 · ← #s1'), 'both topics, one section')
    assert.ok(
      sessionPage!.text.indexOf('## 主题') < sessionPage!.text.indexOf('<a id="s1">'),
      'the index sits above the record sections',
    )

    // A second section that returns to A replaces its line instead of appending.
    await store.appendSection(
      cwd,
      's1',
      {
        ...section,
        key: 'k2',
        seqFrom: 11,
        seqTo: 20,
        through: 20,
        lastSurfaceSeq: 20,
        summary: '又回到 A。',
        topics: ['主题 A'],
        effects: { topics: [{ name: '主题 A', note: 'A 的新结论' }], contracts: [] },
      },
      profile,
    )
    const again = await store.readRef(ref)
    assert.ok(again!.text.includes('- 主题 A — A 的新结论 · ← #s2'), 'latest conclusion wins')
    assert.equal(again!.text.split('- 主题 A —').length - 1, 1, 'the topic occupies exactly one line')

    // First sighting lands in the inbox; a note from a second session promotes
    // it to a Topic Page, which must carry a deterministic placeholder state.
    await store.attachTopic(cwd, '主题 A', 'A 的结论', `${ref}#s1`, '2026-12-01', profile)
    const inbox = store.findTopic(cwd, '主题 A')!
    assert.ok(inbox.inInbox, 'one session stays in the inbox')
    await store.ensureSession({ id: 's2', cwd, createdAt, title: '另一个会话' }, profile)
    const ref2 = store.refOf(store.sessionPath(cwd, 's2'))
    await store.attachTopic(cwd, '主题 A', 'A 的第二条', `${ref2}#s1`, '2026-12-02', profile)
    const promoted = store.findTopic(cwd, '主题 A')!
    assert.ok(!promoted.inInbox, 'the second session promotes it')
    const promotedPage = await store.readRef(promoted.ref)
    assert.ok(promotedPage!.text.includes('## 当前结论'), 'promotion writes a topic state block')
    assert.ok(promotedPage!.text.includes('（待综合'), 'an unsynthesized page carries the placeholder')
    assert.ok(
      promotedPage!.text.indexOf('## 当前结论') < promotedPage!.text.indexOf('## 笔记'),
      'the state blocks sit above the evidence trail',
    )
    const promotedFile = (await readPage(promoted.ref.length > 0 ? join(store.root, promoted.ref) : ''))!
    assert.equal(promotedFile.meta.state_through, 2, 'state_through counts the notes it covers')

    // A synthesized state replaces the blocks in place and drives the synopsis.
    await store.attachTopic(
      cwd,
      '主题 A',
      'A 的第三条笔记',
      `${ref}#s3`,
      '2026-12-03',
      profile,
      undefined,
      { conclusions: ['A 成立', 'A 的第二条'], openThreads: [] },
    )
    const updated = store.findTopic(cwd, '主题 A')!
    assert.equal(updated.synopsis, 'A 成立', 'the synopsis is the first conclusion')
    const updatedPage = await store.readRef(updated.ref)
    assert.ok(updatedPage!.text.includes('- A 的第二条'), 'the new state is written')
    assert.ok(!updatedPage!.text.includes('（待综合'), 'the placeholder is gone')
    assert.ok(updatedPage!.text.includes('A 的第三条笔记'), 'the note is still appended as evidence')

    // Pre-matching hands only the mentioned topics' states to the compiler.
    const matched = await store.topicStatesFor(cwd, '继续讨论主题 A 的实现')
    assert.deepEqual(matched.map((m) => m.name), ['主题 A'])
    assert.deepEqual(matched[0].state.conclusions, ['A 成立', 'A 的第二条'])
    assert.equal((await store.topicStatesFor(cwd, '完全无关的内容')).length, 0)

    // A concurrent compile that read the page before this note landed folds in
    // fewer notes than the page now has; the surplus must stay above the
    // watermark so a later compile folds it (ADR-0022 §5).
    await store.attachTopic(
      cwd,
      '主题 A',
      'A 的第四条笔记',
      `${ref}#s4`,
      '2026-12-04',
      profile,
      undefined,
      { conclusions: ['A 成立'], openThreads: ['A 待验'] },
      1,
    )
    const behind = (await readPage(join(store.root, store.findTopic(cwd, '主题 A')!.ref)))!
    assert.equal(behind.meta.state_through, 1, 'the watermark records what the state folded in')
    assert.equal((await store.topicStatesFor(cwd, '完全无关的内容', 6)).length, 1, 'the lagging topic is re-fed')

    // `repair` is model-free and only fills in placeholders.
    const repaired = await store.repair()
    assert.equal(repaired.topics, 0, 'a page with a real state is not re-touched by repair')
    assert.equal((await store.topicStatesFor(cwd, '完全无关的内容')).length, 1, 'repair keeps the pending lag')
    console.log('ok topic state / session topic index')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- migrating pages written before ADR-0022
{
  const base = await mkdtemp(join(tmpdir(), 'dsh-archivist-migrate-'))
  try {
    const cwd = join(base, 'project')
    const stores = localStores()
    const store = stores.get(cwd)
    const createdAt = new Date(2026, 11, 1, 10).getTime()
    await store.ensureSession({ id: 'old', cwd, createdAt, title: '旧版会话' }, profile)
    const ref = store.refOf(store.sessionPath(cwd, 'old'))

    // A pre-ADR-0022 Session Record: sections with `**涉及主题**`, no `## 主题`.
    const legacyBody = [
      '# 旧版会话',
      '',
      '## Synopsis',
      '',
      '旧版的一行式梗概，混着两个主题。',
      '',
      '<a id="s1"></a>',
      '## §s1 · idle · seq 1–10',
      '',
      '第一段聊了甲和乙。',
      '',
      '**涉及主题**: 旧主题甲、旧主题乙',
      '',
      '<a id="s2"></a>',
      '## §s2 · idle · seq 11–20',
      '',
      '第二段又回到甲。',
      '',
      '**涉及主题**: 旧主题甲',
      '',
    ].join('\n')
    await writePage(store.sessionPath(cwd, 'old'), { type: 'session', title: '旧版会话', date: '2026-12-01' }, legacyBody)
    // Its attachments exist (topic notes carry the anchors), but topic pages have
    // no state block yet — exactly the shape an upgrade leaves behind.
    const topicPath = join(store.root, 'topics', '旧主题甲.md')
    await writePage(
      topicPath,
      { type: 'topic', title: '旧主题甲', synopsis: '旧的最后一条笔记', aliases: [] },
      [
        '# 旧主题甲',
        '',
        '## 笔记',
        '',
        '- 2026-12-01 · 甲的第一条结论 · ← sessions/old.md#s1',
        '- 2026-12-01 · 甲的第二条结论 · ← sessions/old.md#s2',
        '',
        '## 被推翻的结论',
        '',
        '（暂无）',
        '',
      ].join('\n'),
    )

    await store.refresh()
    const result = await store.repair()
    assert.equal(result.sessions, 1, 'the legacy session page gains its topic index')
    assert.equal(result.topics, 1, 'the legacy topic page gains a placeholder state')

    const sessionPage = await store.readRef(ref)
    assert.ok(sessionPage!.text.includes('## 主题'), 'the index block is inserted')
    assert.ok(sessionPage!.text.includes('- 旧主题甲 — 甲的第二条结论 · ← #s2'), 'the latest conclusion wins')
    assert.ok(!sessionPage!.text.includes('- 旧主题甲 — 甲的第一条结论'), 's2 replaces the s1 line')
    assert.ok(
      sessionPage!.text.indexOf('## 主题') < sessionPage!.text.indexOf('<a id="s1">'),
      'the migrated index sits above the sections',
    )

    const migratedTopic = await store.readRef(store.findTopic(cwd, '旧主题甲')!.ref)
    assert.ok(migratedTopic!.text.includes('## 当前结论'), 'the topic page gains a state block')
    assert.ok(migratedTopic!.text.includes('（待综合 · 由 2 条笔记自动汇总）'), 'with a count-carrying placeholder')
    const topicFile = (await readPage(join(store.root, 'topics', '旧主题甲.md')))!
    assert.equal(topicFile.meta.state_through, 2, 'the watermark starts at the notes it covers')

    // Idempotent: a second repair changes nothing.
    const again = await store.repair()
    assert.equal(again.sessions, 0, 'a second repair writes no session page')
    assert.equal(again.topics, 0, 'a second repair writes no topic page')
    console.log('ok legacy migration')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
}

console.log('all selftests passed')
