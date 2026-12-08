import { CONTRACT_BUDGET_CHARS } from './contracts.js';
import { DEFAULT_PROFILES, PROFILE_CHOICES, strength, tierOf, } from './model.js';
import { bm25, parseDates } from './search.js';
import { normalizePath, oneLine, resolveStorageRoot, sessionEvents } from './util.js';
const API_PREFIX = '/dsh-archivist/api';
const MAX_BODY = 512 * 1024;
const PROFILE_SET = new Set(PROFILE_CHOICES);
export function mountMemoryUi(deps) {
    deps.ctx.inject(['webServer'], (httpCtx) => {
        httpCtx.effect(() => httpCtx.webServer.register({
            kind: 'prefix',
            path: '/dsh-archivist',
            handler: (req, res) => handle(deps, req, res),
        }), 'archivist: studio routes');
    });
}
async function handle(deps, req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
        if (!trusted(req))
            return send(res, 403, { ok: false, error: 'untrusted request origin' });
        if (!path.startsWith(API_PREFIX))
            return send(res, 404, { ok: false, error: 'not found' });
        const action = path.slice(API_PREFIX.length) || '/';
        const method = (req.method ?? 'GET').toUpperCase();
        if (method === 'GET') {
            switch (action) {
                case '/context':
                    return await getContext(deps, url, res);
                case '/snapshot':
                    return await getSnapshot(deps, url, res);
                case '/page':
                    return await getPage(deps, url, res);
                case '/search':
                    return await getSearch(deps, url, res);
                default:
                    return send(res, 404, { ok: false, error: 'not found' });
            }
        }
        if (method !== 'POST')
            return send(res, 405, { ok: false, error: 'method not allowed' });
        if (String(req.headers['x-dsh-archivist'] ?? '') !== '1') {
            return send(res, 403, { ok: false, error: 'missing archivist request header' });
        }
        const body = await readJson(req);
        switch (action) {
            case '/pin':
                return await postPin(deps, body, res);
            case '/forget':
                return await postForget(deps, body, res);
            case '/contracts/add':
                return await postContractAdd(deps, body, res);
            case '/contracts/retract':
                return await postContractRetract(deps, body, res);
            case '/contracts/resolve':
                return await postContractResolve(deps, body, res);
            case '/settings':
                return await postSettings(deps, body, res);
            case '/reindex':
                return await postReindex(deps, body, res);
            case '/topics/promote':
                return await postTopicPromote(deps, body, res);
            case '/compile':
                return await postCompile(deps, body, res);
            case '/purge':
                return await postPurge(deps, body, res);
            default:
                return send(res, 404, { ok: false, error: 'not found' });
        }
    }
    catch (error) {
        const message = error?.message ?? String(error);
        deps.log('ui request failed:', message);
        if (!res.writableEnded)
            send(res, 400, { ok: false, error: message });
    }
}
// ---------------------------------------------------------------- reads
async function getContext(deps, url, res) {
    const cwd = await resolveCwd(deps, url.searchParams.get('cwd') ?? '');
    const store = deps.stores.get(cwd);
    await store.refresh();
    send(res, 200, {
        ok: true,
        cwd,
        root: store.root,
        rootDefault: resolveStorageRoot('', cwd),
        live: liveSessions(deps),
        workspaces: await listWorkspaces(deps, cwd),
    });
}
async function getSnapshot(deps, url, res) {
    const cwd = await resolveCwd(deps, url.searchParams.get('cwd') ?? '');
    const store = deps.stores.get(cwd);
    if (url.searchParams.get('refresh') === '1' || store.all().length === 0)
        await store.refresh();
    const profile = deps.profileFor(cwd);
    const now = Date.now();
    const cards = store
        .visible()
        .map((card) => cardView(card, profile.numbers, now))
        .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
    const active = await deps.contracts.active(cwd);
    const proposals = await deps.contracts.proposals(cwd);
    const superseded = await deps.contracts.superseded(cwd);
    const prompt = deps.contracts.renderSync(cwd);
    send(res, 200, {
        ok: true,
        cwd,
        root: store.root,
        rootDefault: resolveStorageRoot('', cwd),
        profile: {
            name: profile.name,
            override: deps.overrideFor(cwd) ?? null,
            numbers: numbersView(profile.numbers),
            compileProvider: profile.compileProvider,
            compileModel: profile.compileModel,
        },
        presets: Object.fromEntries(Object.entries(DEFAULT_PROFILES).map(([name, numbers]) => [name, numbersView(numbers)])),
        settings: deps.getSettings(),
        counts: {
            sessions: cards.filter((c) => c.kind === 'session').length,
            topics: cards.filter((c) => c.kind === 'topic' && !c.inInbox).length,
            daily: cards.filter((c) => c.kind === 'daily').length,
            inbox: cards.filter((c) => c.inInbox).length,
            hot: cards.filter((c) => c.tier === 'hot').length,
            warm: cards.filter((c) => c.tier === 'warm').length,
            cold: cards.filter((c) => c.tier === 'cold').length,
        },
        cards,
        contracts: {
            active: active.map((c) => ({ ...c })),
            proposals,
            superseded,
            budget: { chars: prompt.length, limit: CONTRACT_BUDGET_CHARS, rendering: prompt.length > 0 },
        },
        workspaces: await listWorkspaces(deps, cwd),
        live: liveSessions(deps, cwd),
    });
}
async function getPage(deps, url, res) {
    const ref = url.searchParams.get('ref') ?? '';
    if (!ref)
        return send(res, 400, { ok: false, error: 'ref is required' });
    const cwd = await resolveCwd(deps, url.searchParams.get('cwd') ?? '');
    const store = deps.stores.get(cwd);
    let result;
    try {
        result = await store.readRef(ref);
    }
    catch (error) {
        return send(res, 400, { ok: false, error: error.message });
    }
    if (!result)
        return send(res, 404, { ok: false, error: `no memory page at ${ref}` });
    const profile = deps.profileFor(cwd);
    send(res, 200, {
        ok: true,
        ref,
        text: result.text,
        card: result.card ? cardView(result.card, profile.numbers, Date.now()) : null,
    });
}
async function getSearch(deps, url, res) {
    const cwd = await resolveCwd(deps, url.searchParams.get('cwd') ?? '');
    const query = (url.searchParams.get('q') ?? '').trim();
    const profile = deps.profileFor(cwd);
    let cards = deps.stores.get(cwd).visible();
    const dates = parseDates(query);
    if (dates.length > 0) {
        cards = cards.filter((card) => dates.some((date) => card.date === date ||
            card.date.startsWith(`${date}-`) ||
            (card.dates ?? []).some((value) => value === date || value.startsWith(`${date}-`))));
    }
    const scored = query
        ? bm25(query, cards).slice(0, 24)
        : cards
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((card) => ({ card, score: 0 }));
    const results = scored.map(({ card, score }) => ({
        ...cardView(card, profile.numbers, Date.now()),
        score: Number(score.toFixed(3)),
        snippet: snippet(card.text, query),
    }));
    send(res, 200, { ok: true, cwd, query, results, fallback: query.length > 0 && results.length === 0 && dates.length > 0 });
}
// ---------------------------------------------------------------- writes
async function postPin(deps, body, res) {
    const cwd = await resolveCwd(deps, typeof body?.cwd === 'string' ? body.cwd : '');
    const store = deps.stores.get(cwd);
    const card = requireCard(store, body?.ref);
    if (card.kind === 'daily')
        throw new Error('日摘要不需要置顶');
    await store.setPinned(card, Boolean(body?.pinned));
    const next = store.card(card.ref) ?? card;
    send(res, 200, { ok: true, card: cardView(next, deps.profileFor(cwd).numbers, Date.now()) });
}
async function postForget(deps, body, res) {
    const cwd = await resolveCwd(deps, typeof body?.cwd === 'string' ? body.cwd : '');
    const store = deps.stores.get(cwd);
    const card = requireCard(store, body?.ref);
    if (card.kind === 'daily')
        throw new Error('日摘要不参与遗忘曲线');
    await store.forget(card);
    send(res, 200, { ok: true });
}
async function postContractAdd(deps, body, res) {
    const cwd = requireCwd(deps, body?.cwd);
    const text = String(body?.text ?? '').replace(/\s+/g, ' ').trim();
    if (!text)
        throw new Error('契约内容不能为空');
    if (text.length > 1000)
        throw new Error('契约内容超过 1000 字');
    const conflicts = await deps.contracts.conflicts(cwd, text);
    const contract = await deps.contracts.add(cwd, text);
    send(res, 200, { ok: true, contract, conflicts });
}
async function postContractRetract(deps, body, res) {
    const cwd = requireCwd(deps, body?.cwd);
    const id = String(body?.id ?? '').trim();
    if (!id)
        throw new Error('契约 id 不能为空');
    const ok = await deps.contracts.retract(cwd, id);
    send(res, 200, { ok, retracted: ok });
}
async function postContractResolve(deps, body, res) {
    const cwd = requireCwd(deps, body?.cwd);
    const id = String(body?.id ?? '').trim();
    const action = body?.action === 'dismiss' ? 'dismiss' : 'confirm';
    if (!id)
        throw new Error('提案 id 不能为空');
    const proposal = (await deps.contracts.proposals(cwd)).find((item) => item.id === id);
    if (!proposal)
        throw new Error(`没有待确认提案 ${id}`);
    const supersede = typeof body?.supersede === 'string' && body.supersede.trim() ? body.supersede.trim() : undefined;
    if (action === 'confirm' && !supersede && body?.keep !== true) {
        const conflicts = await deps.contracts.conflicts(cwd, proposal.text);
        if (conflicts.length > 0) {
            send(res, 200, { ok: true, resolved: false, conflicts });
            return;
        }
    }
    const resolved = await deps.contracts.resolveProposal(cwd, id, action, supersede);
    send(res, 200, { ok: true, resolved: true, proposal: resolved });
}
async function postSettings(deps, body, res) {
    const cwd = requireCwd(deps, body?.cwd);
    const patch = sanitizeSettings(body);
    if (Object.keys(patch).length === 0)
        throw new Error('没有可保存的设置');
    if (typeof patch.root === 'string')
        resolveStorageRoot(patch.root, cwd);
    await deps.writeSettings(patch, cwd);
    const store = deps.stores.get(cwd);
    send(res, 200, {
        ok: true,
        settings: deps.getSettings(),
        root: store.root,
        rootDefault: resolveStorageRoot('', cwd),
    });
}
async function postReindex(deps, body, res) {
    const cwd = requireCwd(deps, body?.cwd);
    const result = await deps.stores.get(cwd).repair();
    send(res, 200, { ok: true, cards: result.cards, daily: result.daily, topics: result.topics, sessions: result.sessions });
}
async function postTopicPromote(deps, body, res) {
    const cwd = requireCwd(deps, body?.cwd);
    const store = deps.stores.get(cwd);
    const card = requireCard(store, body?.ref);
    if (card.kind !== 'topic' || !card.inInbox)
        throw new Error('只有主题收件箱中的条目可以晋升');
    const promoted = await store.promoteTopic(cwd, card.ref, deps.profileFor(cwd).numbers);
    send(res, 200, { ok: true, promoted });
}
async function postCompile(deps, body, res) {
    if (deps.ingestor.isStopping)
        throw new Error('宿主正在退出，无法编译');
    const cwd = await resolveCwd(deps, typeof body?.cwd === 'string' ? body.cwd : '');
    const wanted = typeof body?.sessionId === 'string' ? body.sessionId : '';
    const sessions = liveSessionObjects(deps).filter((session) => normalizePath(String(session.header?.cwd ?? '')) === normalizePath(cwd) && (!wanted || String(session.id) === wanted));
    if (sessions.length === 0) {
        send(res, 200, { ok: true, compiled: 0, message: '当前工作区没有可编译的活跃会话' });
        return;
    }
    const errors = [];
    for (const session of sessions) {
        try {
            if (session.header?.parentSession)
                await deps.ingestor.checkpointChild(session);
            else
                await deps.ingestor.checkpoint(session, 'idle');
        }
        catch (error) {
            errors.push(`${session.id}: ${error?.message ?? String(error)}`);
        }
    }
    send(res, 200, { ok: true, compiled: sessions.length - errors.length, errors });
}
async function postPurge(deps, body, res) {
    const cwd = requireCwd(deps, body?.cwd);
    if (String(body?.confirm ?? '') !== 'PURGE')
        throw new Error('请输入 PURGE 以确认永久删除');
    const dir = await deps.stores.purge(cwd);
    deps.onPurge?.(cwd);
    send(res, 200, { ok: true, dir });
}
// ---------------------------------------------------------------- helpers
/** JSON-safe profile numbers: an uncapped (`Infinity`) cap is sent as 0. */
function numbersView(numbers) {
    return {
        ...numbers,
        sessionCapDays: Number.isFinite(numbers.sessionCapDays) ? numbers.sessionCapDays : 0,
        topicCapDays: Number.isFinite(numbers.topicCapDays) ? numbers.topicCapDays : 0,
    };
}
function cardView(card, numbers, now) {
    const state = card.state ?? null;
    const value = state && card.kind !== 'daily' && !card.inInbox ? strength(state, now) : null;
    return {
        ref: card.ref,
        kind: card.kind,
        title: card.title,
        date: card.date,
        dates: card.dates ?? [],
        synopsis: oneLine(card.synopsis, 260),
        topics: card.topics,
        aliases: card.aliases,
        inInbox: card.inInbox,
        sessionCount: card.sessionCount ?? 0,
        sections: (card.text.match(/^## §/gm) ?? []).length,
        state,
        strength: value,
        tier: value === null ? null : tierOf(value, numbers),
    };
}
function snippet(text, query) {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!query)
        return clean.slice(0, 160);
    const lower = clean.toLowerCase();
    const needle = query.toLowerCase().split(/\s+/).find((part) => part.length >= 2 && lower.includes(part));
    if (!needle)
        return clean.slice(0, 160);
    const at = lower.indexOf(needle);
    const from = Math.max(0, at - 56);
    return `${from > 0 ? '…' : ''}${clean.slice(from, from + 180)}${from + 180 < clean.length ? '…' : ''}`;
}
function requireCard(store, ref) {
    const value = String(ref ?? '').trim();
    if (!value)
        throw new Error('ref is required');
    const card = store.card(value) ?? store.all().find((c) => c.ref === value);
    if (!card)
        throw new Error(`没有记忆 ${value}`);
    return card;
}
function requireCwd(deps, value) {
    const cwd = typeof value === 'string' ? value.trim() : '';
    if (cwd)
        return cwd;
    const live = liveSessionObjects(deps);
    if (live.length > 0)
        return String(live[0].header.cwd);
    return process.cwd();
}
async function resolveCwd(deps, requested) {
    if (requested.trim())
        return requested.trim();
    const live = liveSessions(deps);
    if (live.length > 0)
        return live[0].cwd;
    return process.cwd();
}
/**
 * The Studio no longer keeps a cross-workspace registry. It lists the
 * workspaces that currently have a live session, which is enough for the
 * switcher and cannot leak the names of projects this process never opened.
 */
async function listWorkspaces(deps, cwd) {
    const rows = [];
    for (const session of liveSessions(deps)) {
        if (rows.some((row) => normalizePath(row.cwd) === normalizePath(session.cwd)))
            continue;
        rows.push({
            cwd: session.cwd,
            dir: deps.stores.rootOf(session.cwd),
            lastSeen: '',
            current: normalizePath(session.cwd) === normalizePath(cwd),
        });
    }
    if (!rows.some((row) => row.current)) {
        rows.push({ cwd, dir: deps.stores.rootOf(cwd), lastSeen: '', current: true });
    }
    return rows.sort((a, b) => Number(b.current) - Number(a.current));
}
function liveSessionObjects(deps) {
    try {
        const sessions = deps.ctx.sessions?.list?.() ?? [];
        return [...sessions].filter((session) => typeof session?.header?.cwd === 'string' && !session.header.parentSession);
    }
    catch {
        return [];
    }
}
function liveSessions(deps, cwd) {
    const wanted = cwd ? normalizePath(cwd) : '';
    return liveSessionObjects(deps)
        .filter((session) => !wanted || normalizePath(String(session.header?.cwd ?? '')) === wanted)
        .map((session) => {
        const events = sessionEvents(session);
        const last = events[events.length - 1];
        const time = Number(last?.time) || Number(session.header?.createdAt) || 0;
        const lastUser = [...events].reverse().find((event) => event.type === 'user/message' && event.data?.source?.kind === 'user');
        const text = (lastUser?.data?.content ?? [])
            .filter((block) => block?.type === 'text')
            .map((block) => String(block.text ?? ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
        return {
            id: String(session.id),
            title: String(session.header?.title ?? '').trim() || text.slice(0, 80) || '未命名会话',
            cwd: String(session.header.cwd),
            updatedAt: time,
        };
    })
        .sort((a, b) => b.updatedAt - a.updatedAt);
}
/** Only accept the settings keys this plugin owns, with bounded values. */
function sanitizeSettings(body) {
    const patch = {};
    if (typeof body?.root === 'string')
        patch.root = body.root.trim().slice(0, 1024);
    if (PROFILE_SET.has(String(body?.profile)))
        patch.profile = String(body.profile);
    if (body?.custom && typeof body.custom === 'object') {
        const custom = {};
        for (const [key, value] of Object.entries(body.custom)) {
            if (typeof value !== 'number' || !Number.isFinite(value))
                continue;
            if (value < 0)
                continue;
            if (key.endsWith('Threshold') && value > 1)
                continue;
            custom[key] = value;
        }
        if (Object.keys(custom).length > 0)
            patch.custom = custom;
    }
    if (typeof body?.compileProvider === 'string')
        patch.compileProvider = body.compileProvider.trim().slice(0, 120);
    if (typeof body?.compileModel === 'string')
        patch.compileModel = body.compileModel.trim().slice(0, 120);
    if (body?.workspaceOverrides && typeof body.workspaceOverrides === 'object') {
        const overrides = {};
        for (const [key, value] of Object.entries(body.workspaceOverrides)) {
            if (!key.trim() || !PROFILE_SET.has(String(value)))
                continue;
            overrides[key] = String(value);
            if (Object.keys(overrides).length >= 128)
                break;
        }
        patch.workspaceOverrides = overrides;
    }
    return patch;
}
// ---------------------------------------------------------------- wire
function trusted(req) {
    const host = String(req.headers.host ?? '').toLowerCase();
    if (host && !loopbackAuthority(host) && !host.endsWith('.localhost'))
        return false;
    if (String(req.headers['sec-fetch-site'] ?? '').toLowerCase() === 'cross-site')
        return false;
    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin && origin !== 'null') {
        try {
            const parsed = new URL(origin);
            if (host && parsed.host.toLowerCase() !== host)
                return false;
        }
        catch {
            return false;
        }
    }
    return true;
}
function loopbackAuthority(host) {
    const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
    if (name === 'localhost' || name === '[::1]')
        return true;
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
    return Boolean(match && Number(match[1]) === 127 && [match[2], match[3], match[4]].every((part) => Number(part) <= 255));
}
function readJson(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY) {
                reject(new Error('request body too large'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (chunks.length === 0)
                return resolve({});
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            }
            catch {
                reject(new Error('invalid JSON body'));
            }
        });
        req.on('error', reject);
    });
}
function send(res, status, body) {
    if (res.writableEnded)
        return;
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
}
