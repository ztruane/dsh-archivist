/**
 * Contracts (ADR-0015): durable rules that ride in the system prompt every
 * turn. Two sources only — the user-edited contract files, and Contract
 * Proposals the user confirmed. Nothing here is ever auto-dropped or
 * summarized to fit a budget; an overflow is reported to the user instead.
 *
 * The Markdown body is the source of truth so a user can hand-edit the file;
 * frontmatter is kept in sync for machines and older readers.
 * @module ./contracts.ts
 */
import { readPage, readPageSync, shortId, stableId, toDateKey, writePage } from './util.js';
/** Rendered budget for the system-prompt section (≈1500 tokens of mixed CJK/ASCII). */
export const CONTRACT_BUDGET_CHARS = 4500;
function normalized(text) {
    return text.replace(/\s+/g, ' ').trim().toLowerCase();
}
/** Character-bigram set of a rule, ignoring punctuation and whitespace. */
function bigrams(text) {
    const clean = normalized(text).replace(/[^\p{L}\p{N}]+/gu, '');
    const out = new Set();
    if (clean.length === 1)
        out.add(clean);
    for (let i = 0; i + 1 < clean.length; i++)
        out.add(clean.slice(i, i + 2));
    return out;
}
/** Rough "same subject" test: enough shared bigrams to be worth a human look. */
function similar(a, b) {
    const left = bigrams(a);
    const right = bigrams(b);
    if (left.size === 0 || right.size === 0)
        return false;
    let shared = 0;
    for (const gram of left)
        if (right.has(gram))
            shared++;
    return shared / (left.size + right.size - shared) >= 0.45;
}
/** Split a contract page body into its active and superseded sections. */
function splitSections(body) {
    const active = [];
    const superseded = [];
    let target = 'active';
    for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
        if (/^##\s+/.test(line)) {
            if (/生效中/.test(line))
                target = 'active';
            else if (/已撤回|被取代|superseded/i.test(line))
                target = 'superseded';
            else
                target = 'other';
            continue;
        }
        if (target === 'active')
            active.push(line);
        else if (target === 'superseded')
            superseded.push(line);
    }
    return { active: active.join('\n'), superseded: superseded.join('\n') };
}
/** Parse one `- [C-id] text _since date_` line; missing ids get a stable one. */
function parseItemLine(line, prefix) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('-'))
        return undefined;
    let rest = trimmed.slice(1).trim();
    if (!rest || rest === '（无）')
        return undefined;
    let since = '';
    let until = '';
    // `_until` sits after `_since`, so strip it first when both are present.
    const untilMatch = /\s*_until\s+(\d{4}-\d{2}-\d{2})_\s*$/.exec(rest);
    if (untilMatch) {
        until = untilMatch[1];
        rest = rest.slice(0, untilMatch.index).trim();
    }
    const sinceMatch = /\s*_since\s+(\d{4}-\d{2}-\d{2})_\s*$/.exec(rest);
    if (sinceMatch) {
        since = sinceMatch[1];
        rest = rest.slice(0, sinceMatch.index).trim();
    }
    let id = '';
    const idMatch = /^\[([^\]]+)\]\s*(.*)$/.exec(rest);
    if (idMatch) {
        id = idMatch[1].trim();
        rest = idMatch[2].trim();
    }
    if (!rest)
        return undefined;
    return { id: id || stableId(prefix, rest), text: rest, since, ...(until ? { until } : {}) };
}
function parseItems(section, prefix) {
    const out = [];
    for (const line of section.split('\n')) {
        const item = parseItemLine(line, prefix);
        if (item)
            out.push(item);
    }
    return out;
}
function metaItems(value, prefix) {
    if (!Array.isArray(value))
        return [];
    const out = [];
    for (const raw of value) {
        const item = raw;
        if (typeof item.text !== 'string' || item.text.trim().length === 0)
            continue;
        out.push({
            id: typeof item.id === 'string' ? item.id : stableId(prefix, item.text),
            text: item.text.trim(),
            since: typeof item.since === 'string' ? item.since : '',
            ...(typeof item.until === 'string' && item.until ? { until: item.until } : {}),
        });
    }
    return out;
}
function renderItems(items) {
    return items.length > 0
        ? items
            .map((c) => `- [${c.id}] ${c.text}${c.since ? `  _since ${c.since}_` : ''}${c.until ? `  _until ${c.until}_` : ''}`)
            .join('\n')
        : '（无）';
}
export class Contracts {
    stores;
    constructor(stores) {
        this.stores = stores;
    }
    store(cwd) {
        return this.stores.get(cwd);
    }
    fileFor(cwd) {
        return this.store(cwd).contractPath();
    }
    proposalsFile(cwd) {
        return this.store(cwd).proposalsPath();
    }
    /** Active Contracts for this workspace (stable order for the KV cache). */
    async active(cwd) {
        const page = await readPage(this.fileFor(cwd));
        if (!page)
            return [];
        return this.itemsOf(page.body, page.meta).map((item) => ({ ...item, scope: 'workspace' }));
    }
    /**
     * Same as {@link active} but synchronous, for the system-prompt section
     * provider. Contract files are tiny, and a sync read means a hand-edited
     * rule is visible on the very next assembly (ADR-0015).
     */
    activeSync(cwd) {
        const page = readPageSync(this.fileFor(cwd));
        if (!page)
            return [];
        return this.itemsOf(page.body, page.meta).map((item) => ({ ...item, scope: 'workspace' }));
    }
    /** Retracted Contracts, kept on disk for audit but never injected (ADR-0015). */
    async superseded(cwd) {
        const page = await readPage(this.fileFor(cwd));
        if (!page)
            return [];
        return this.readBody(page.body, page.meta).superseded.map((item) => ({
            ...item,
            scope: 'workspace',
            ...(item.until ? { until: item.until } : {}),
        }));
    }
    async proposals(cwd) {
        const page = await readPage(this.proposalsFile(cwd));
        const items = Array.isArray(page?.meta.proposals) ? page.meta.proposals : [];
        return items
            .filter((p) => typeof p.id === 'string')
            .map((p) => ({ ...p, scope: 'workspace' }));
    }
    /** Whether the same rule is already active (used to avoid duplicate proposals). */
    async hasActive(cwd, text) {
        const wanted = normalized(text);
        return (await this.active(cwd)).some((c) => normalized(c.text) === wanted);
    }
    /**
     * Active Contracts that look like they may contradict `text` (high bigram
     * overlap, different wording). Deterministic heuristic: the user makes the
     * final call, this only brings the pair forward (ADR-0015).
     */
    async conflicts(cwd, text) {
        const wanted = normalized(text);
        if (!wanted)
            return [];
        return (await this.active(cwd))
            .filter((c) => normalized(c.text) !== wanted && similar(c.text, text))
            .map(({ scope: _scope, ...contract }) => contract);
    }
    /** Add a confirmed Contract; used by `/memory contract add`, the UI and proposal confirmation. */
    async add(cwd, text) {
        const path = this.fileFor(cwd);
        const clean = text.replace(/\s+/g, ' ').trim();
        if (!clean)
            throw new Error('contract text must not be empty');
        return this.store(cwd).locked(path, async () => {
            const page = (await readPage(path)) ?? { meta: { type: 'contracts', scope: 'workspace' }, body: '' };
            const { active, superseded } = this.readBody(page.body, page.meta);
            const wanted = normalized(clean);
            const duplicate = active.find((c) => normalized(c.text) === wanted);
            if (duplicate)
                return duplicate;
            const contract = { id: shortId('C'), text: clean, since: toDateKey(Date.now()) };
            active.push(contract);
            await this.writeContractPage(path, page.meta, active, superseded);
            return contract;
        });
    }
    /** Retract a Contract: it becomes a Superseded Contract (kept on disk, never injected). */
    async retract(cwd, id) {
        const path = this.fileFor(cwd);
        return this.store(cwd).locked(path, async () => {
            const page = await readPage(path);
            if (!page)
                return false;
            const { active, superseded } = this.readBody(page.body, page.meta);
            const target = active.find((c) => c.id === id);
            if (!target)
                return false;
            const rest = active.filter((c) => c.id !== id);
            superseded.push({ ...target, until: toDateKey(Date.now()) });
            await this.writeContractPage(path, page.meta, rest, superseded);
            return true;
        });
    }
    /** Queue a Contract Proposal detected by the compiler or offered by the model (inert until confirmed). */
    async propose(cwd, text, reason, session) {
        const clean = text.replace(/\s+/g, ' ').trim();
        if (!clean)
            throw new Error('proposal text must not be empty');
        const proposal = {
            id: shortId('P'),
            text: clean,
            scope: 'workspace',
            reason: reason.replace(/\s+/g, ' ').trim(),
            since: toDateKey(Date.now()),
            session,
        };
        const path = this.proposalsFile(cwd);
        return this.store(cwd).locked(path, async () => {
            const page = (await readPage(path)) ?? { meta: { type: 'proposals' }, body: '' };
            const proposals = Array.isArray(page.meta.proposals) ? [...page.meta.proposals] : [];
            const existing = proposals.find((p) => normalized(p.text) === normalized(proposal.text));
            if (existing)
                return existing;
            proposals.push(proposal);
            await writePage(path, { ...page.meta, proposals }, this.renderProposals(proposals));
            return proposal;
        });
    }
    /** Confirm (→ active Contract) or dismiss a Proposal. */
    async resolveProposal(cwd, id, action, supersede) {
        const path = this.proposalsFile(cwd);
        return this.store(cwd).locked(path, async () => {
            const page = await readPage(path);
            const proposals = page?.meta.proposals ?? [];
            const target = proposals.find((p) => p.id === id);
            if (!target)
                return undefined;
            if (action === 'confirm') {
                if (supersede) {
                    const done = await this.retract(cwd, supersede);
                    if (!done)
                        return undefined;
                }
                await this.add(cwd, target.text);
            }
            const rest = proposals.filter((p) => p.id !== id);
            await writePage(path, { ...page.meta, proposals: rest }, this.renderProposals(rest));
            return target;
        });
    }
    /** The system-prompt section text for `cwd`; empty when there is nothing to inject. */
    async render(cwd) {
        return this.renderList(await this.active(cwd));
    }
    /** Synchronous variant for {@link SystemPrompt.section}. */
    renderSync(cwd) {
        return this.renderList(this.activeSync(cwd));
    }
    renderList(contracts) {
        if (contracts.length === 0)
            return '';
        const body = [
            '## 长期契约（用户确认的规则）',
            '',
            '以下是用户明确确认、需要跨会话持续遵守的规则。更具体者优先：当前对话的直接指令 > 项目契约。',
            '',
            ...contracts.map((c) => `- ${c.text}`),
        ].join('\n');
        // ADR-0015: never truncate or summarize a Contract to fit the budget.
        // Report the overflow and let the user prune the file.
        if (body.length > CONTRACT_BUDGET_CHARS) {
            return `${body}\n\n（注意：以上 ${contracts.length} 条契约约 ${body.length} 字，超过约 1500 token 的预算。未自动裁剪任何契约；请用 /memory contract 修剪。）`;
        }
        return body;
    }
    /** Active items from the body when it carries the canonical headings, else frontmatter. */
    itemsOf(body, meta) {
        const bodyIsSource = /##\s*生效中/.test(body) || /^\s*-\s+/m.test(body);
        return bodyIsSource ? parseItems(splitSections(body).active, 'C') : metaItems(meta.contracts, 'C');
    }
    readBody(body, meta) {
        const split = splitSections(body);
        const bodyIsSource = /##\s*生效中/.test(body) || /^\s*-\s+/m.test(body);
        if (bodyIsSource) {
            return { active: parseItems(split.active, 'C'), superseded: parseItems(split.superseded, 'C') };
        }
        return { active: metaItems(meta.contracts, 'C'), superseded: metaItems(meta.superseded, 'C') };
    }
    renderProposals(proposals) {
        const lines = proposals.map((p) => `- [${p.id}] ${p.text} —— ${p.reason} · ${p.since}`);
        return `# 待确认的 Contract 提案\n\n${lines.length > 0 ? lines.join('\n') : '（无）'}\n`;
    }
    async writeContractPage(path, meta, contracts, superseded) {
        const body = [
            '# Contracts',
            '',
            '## 生效中',
            '',
            renderItems(contracts),
            '',
            '## 已撤回 / 被取代',
            '',
            renderItems(superseded),
            '',
        ].join('\n');
        await writePage(path, { ...meta, type: 'contracts', scope: 'workspace', contracts, superseded }, body);
    }
}
