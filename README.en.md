<div align="center">

<p><img src="icon.svg" alt="Archivist logo" width="72" height="72"></p>

<h1>Archivist</h1>

<p><strong>Durable, Markdown-first memory for DeepSeek Harness.</strong></p>

<p><code>dsh-archivist</code> · workspace-scoped · no vector database · memory-driven compaction</p>

<p>
<a href="#quick-start">Quick start</a> ·
<a href="#highlights">Highlights</a> ·
<a href="#how-it-works">How it works</a> ·
<a href="#commands-and-tools">Commands &amp; tools</a> ·
<a href="#documentation">Documentation</a>
</p>

<p>
<a href="https://github.com/ztruane/dsh-archivist/actions/workflows/ci.yml"><img src="https://github.com/ztruane/dsh-archivist/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License: MIT"></a>
<a href="#compatibility"><img src="https://img.shields.io/badge/dsh-0.1.x%20%7C%200.2.x-4f46e5" alt="dsh 0.1.x / 0.2.x"></a>
<a href="#storage-layout"><img src="https://img.shields.io/badge/storage-Markdown-0f766e" alt="Markdown storage"></a>
</p>

<p><a href="README.md">简体中文</a> · <a href="README.en.md">English</a></p>

</div>

> **English** — Archivist (`dsh-archivist`) is a workspace-scoped memory plugin for DeepSeek Harness. It compiles sessions into a local Markdown wiki, recalls pages progressively, keeps user-confirmed contracts in the system prompt, and turns compaction into durable memory checkpoints instead of one-off summaries. Markdown is the source of truth, the index is rebuildable, and forgetting never deletes data.

> **One line** — Markdown stores the facts, ingestion checkpoints compile them, a standing catalog plus cards recall them progressively, strength only decides attention, contracts are always injected, and the model is read-only while the user owns every write.

It is not a vector database, not a resident memory service, and not a "replay the whole transcript" wrapper. It is closer to a local library: **Markdown is the collection, the index is the catalog, recall is borrowing, and forgetting only takes a book off the recommendation shelf — the book is still there.**

<p align="center">
  <img src="assets/archivist-memory.png" alt="Archivist Memory Studio panel" width="900">
  <br>
  <em>The Memory Studio panel, Archivist's browser half.</em>
</p>

---

## Four kinds of amnesia

| Amnesia | Symptom | What Archivist does |
| --- | --- | --- |
| Cross-session amnesia | A new session does not know what was decided last time | Compiles sessions into Session Records, Daily Digests and Topic Pages for later recall |
| Compaction amnesia | After a long session is compacted, early details disappear from the model's view | Compiles the shadowed range into the wiki when compaction happens, and injects a raw excerpt as a Rescue bridge until compilation finishes |
| Contract amnesia | Important rules get truncated by a budget, hidden by compaction, or exist only in one turn | Contracts bypass recall and are injected every turn; they are never auto-dropped or summarized |
| Scope amnesia | You want the model to read only the current project, but old projects leak in | The workspace is the only scope: default `<workspace>/.memory`; elsewhere the model has no memory |

---

## Highlights

- **Markdown is the source of truth; the index is a shadow.** Titles, synopses, decisions, topics, contracts and decay state live in local Markdown files you can search, diff, edit, back up and migrate. The in-memory card index is rebuildable at any time.
- **The workspace is the isolation boundary.** One working directory, one `MemoryStore`; no global layer and no cross-workspace registry. Switching projects switches memory.
- **Progressive recall, not full replay.** Standing Catalog → Memory Card → full page → single Record Section. The model first learns what is available, then drills down on demand.
- **Forgetting is eviction, not deletion.** Strength decay only decides whether a memory still enters the Hot Set; files are kept. The only physical delete is an explicit user `purge`.
- **Contracts are always injected.** User-confirmed rules do not compete in recall. If the budget overflows, nothing is silently dropped or summarized; the user decides what to trim.
- **The model is read-only; the user owns writes.** The model has only `memory_search`, `memory_read` and `contract_propose`; Pin, Forget, contract confirmation and physical deletion are user actions.
- **Deterministic first.** Date parsing, topic matching, BM25 and decay are plain code. The LLM only compiles a conversation into structured memory and proposes candidate contracts.
- **Memory-driven compaction.** Near the context threshold, the range about to be shadowed is compiled into memory first, then replaced with a compact checkpoint card. Compilation failure, timeout, or a card that is not smaller than the shadowed range falls back to the basic summary.

---

## How it works

```text
 Session events
    │
    ├─ after every turn: stamp last_seq only (no LLM, non-blocking)
    │
    └─ Ingestion Checkpoint (compaction / idle / end / startup backfill)
          │
          ├─ deterministic redaction
          ├─ LLM compilation
          └─ write local Markdown
                ├─ Session Record (synopsis + frozen sections)
                ├─ Daily Digest (by date)
                ├─ Topic Page / Topic Inbox (cross-session)
                └─ Contract proposals (waiting for user confirmation)
                        │
                        │ rebuild from Markdown
                        ▼
                 in-memory card index (disposable)
                        │
      ┌─────────────────┼─────────────────┐
      ▼                 ▼                 ▼
 System prompt      Dynamic context     Model tools
 Contracts          Standing Catalog    memory_search
 (always injected)  Router cards        memory_read
                    Compaction Rescue   contract_propose
```

**Compilation happens at checkpoints, not inside conversation turns.** Each turn only records progress; the actual LLM work is triggered by compaction, idleness, session end, or the next startup backfill. The session-end checkpoint is best effort: a one-shot host may not finish it, while a long-lived host completes it in the background.

---

## Quick start

### Requirements

- DeepSeek Harness (`dsh`) is installed.
- Desktop, Web or headless profiles all work; the memory scope is always the current working directory.
- `dsh plugin` forwards to pnpm, so pnpm must be on `PATH` (`corepack enable pnpm` or `npm i -g pnpm`); otherwise it fails with `pnpm not found on PATH`.

### 1. Install the host plugin

Pick one. Use the git install if you only **consume** the plugin; use the local link if you intend to **change** it.

#### Option A: install straight from git (recommended)

No clone, no build. The published `files` already include the built `lib/`, and there is no `prepare` script, so pnpm does not block the install on a build:

```text
dsh plugin --profile desktop add github:ztruane/dsh-archivist
```

Restart dsh afterwards. pnpm pins the resolved commit in the profile's `pnpm-lock.yaml`, so the install stays reproducible:

```text
version: https://codeload.github.com/ztruane/dsh-archivist/tar.gz/<40-char commit>#path:...
```

To make the **Update** button on the Plugins page usable, pin a full commit instead:

```text
dsh plugin --profile desktop add github:ztruane/dsh-archivist#<40-char commit>
```

> **Windows**: `dsh plugin` forwards to pnpm with `shell: true` and does not quote arguments, so a spec must not contain `&`. A combined `#<sha>&path:presets/memory-compaction` is split by cmd.

#### Option B: clone and link (for development)

```bash
git clone https://github.com/ztruane/dsh-archivist.git dsh-archivist
cd dsh-archivist
npm install
npm run build
```

If `npm install` cannot resolve the dsh peer packages, install the `@deepseek-ai/dsh-*` dependencies that match your dsh version first (they are usually provided by the dsh installation), then build again.

Link the plugin into the target profile:

```text
dsh plugin --profile desktop add link:/path/to/dsh-archivist
```

On Windows, write the path as `link:D:/path/to/dsh-archivist`, then restart dsh. Local edits take effect immediately with a link; with the git install they need a push and a reinstall.

The package ships its own `cordis.patch.yml`, which inserts the host plugin into the profile. The browser half is discovered through `dsh.client` in `package.json`; no HTML editing is required.

> If `dsh plugin` is unavailable because of pnpm or shell quoting, edit the profile's `package.json` directly: set `dsh-archivist` to `github:ztruane/dsh-archivist` and run `pnpm install` in the profile directory. That path needs neither pnpm on `PATH` nor a separate bundle-sync step.

### 2. First use

1. Open dsh and have a normal conversation.
2. Wait for an idle checkpoint (10 minutes by default) or trigger compaction.
3. Open the **Memory** panel in the sidebar, or the **Memory** section in Settings.
4. Confirm the memory directory and profile in Settings.
5. Run `/memory status` to see the workspace, memory root, profile and Hot Topics.

New memories do not appear immediately: they need one checkpoint compilation. Long-lived desktop/Web hosts do it in the background; a one-shot headless session may backfill on the next start.

<details>
<summary><strong>Optional: enable the memory-compaction preset (desktop / Web)</strong></summary>

The host plugin only provides the memory service. To let it take over context compaction, install the agent preset. Desktop and Web isolate the `compaction` service per preset, so **do not edit the shipped `standard` preset**.

`presets/memory-compaction` is a complete preset bundle: it copies the shipped `standard` declaration and replaces only `compaction-basic` with `dsh-archivist/compaction`. Presets are copy-only; after a dsh upgrade, re-copy the shipped `standard.patch.yml` and re-apply this one group.

**dsh 0.2.x (current desktop / Web)**: `.agent-presets` is no longer read; a preset must be a bundle declaration.

Both packages can be installed in one command (local links):

```text
dsh plugin --profile <profile> add link:/path/to/dsh-archivist link:/path/to/dsh-archivist/presets/memory-compaction
```

**For a git install the preset needs its own command with a `#path:` subdirectory** — its `package.json` lives in `presets/memory-compaction/`, and without `#path:` the spec resolves to the repository-root package instead:

```text
dsh plugin --profile <profile> add github:ztruane/dsh-archivist
dsh plugin --profile <profile> add "github:ztruane/dsh-archivist#path:presets/memory-compaction"
```

That spec resolves to the package name `@dsh-archivist/compaction-preset`, not the repository root, and `pnpm-lock.yaml` pins the commit the same way. Both entry names already match the existing `dsh.profile.bundles` list, so nothing needs editing by hand.

> Do **not** merge the two git installs into one command: `dsh plugin` does not quote arguments on Windows, and a `#path:...` spec needs quoting, so letting the shell join them is fragile.

Installing the two local links separately works too:

```text
dsh plugin --profile <profile> add link:/path/to/dsh-archivist
dsh plugin --profile <profile> add link:/path/to/dsh-archivist/presets/memory-compaction
```

On 0.2.2-rc.5, `dsh plugin add` appends every newly installed package that declares `dsh.bundle` to `dsh.profile.bundles` in the profile's `package.json` once the dependencies are in place; installing a local bundle from the **Plugins** page has the same effect. On an earlier 0.2.x release that does not write it, add `@dsh-archivist/compaction-preset` to `dsh.profile.bundles` by hand.

**dsh 0.1.x (legacy)**: copy the directory-style preset files.

```powershell
# Windows PowerShell
New-Item -ItemType Directory -Force "$HOME/.dsh/.agent-presets/memory-compaction" | Out-Null
Copy-Item /path/to/dsh-archivist/presets/memory-compaction/preset.yml "$HOME/.dsh/.agent-presets/memory-compaction/"
Copy-Item /path/to/dsh-archivist/presets/memory-compaction/agent.cordis.yml "$HOME/.dsh/.agent-presets/memory-compaction/"
```

```bash
# macOS / Linux
mkdir -p "$HOME/.dsh/.agent-presets/memory-compaction"
cp /path/to/dsh-archivist/presets/memory-compaction/preset.yml /path/to/dsh-archivist/presets/memory-compaction/agent.cordis.yml "$HOME/.dsh/.agent-presets/memory-compaction/"
```

Neither installation method activates the preset by itself: after restarting dsh, select **“记忆压缩模式”** in the agent picker. Near the threshold it compiles the shadowed range into memory first and injects a `【记忆检查点】` card; compilation failure, timeout, or an oversized card falls back to the basic summary.

> The memory plugin works without this preset; dsh keeps using the built-in `compaction-basic`. Manual `/compact` still uses the generic path in the current MVP.

</details>

---

## Commands and tools

### Model tools (read-only / proposal only)

| Tool | Purpose | Boundary |
| --- | --- | --- |
| `memory_search(query?, date?)` | Search by keyword or date; returns up to 8 Memory Cards | Current workspace only; does not change strength |
| `memory_read(ref)` | Read a whole page or a single `page.md#s3` section | Only refs under the current workspace root; touches the page |
| `contract_propose(text)` | Submit a **pending** contract proposal | Never takes effect directly; only after user confirmation |

### `/memory` commands (user only)

Command output is shown to the user and does not enter model history.

| Command | Purpose |
| --- | --- |
| `/memory` or `/memory status` | Show workspace root, profile, card stats, Hot Topics and contract stats |
| `/memory pin <title>` | Pin a Session/Topic memory and remove it from the decay curve |
| `/memory forget <title>` | Evict a memory from the Hot Set; the file remains |
| `/memory profile <standard / light / long>` | Switch the current workspace profile |
| `/memory root <path / default>` | Switch the storage root; old files are not migrated |
| `/memory contract list` | List active, pending and superseded contracts |
| `/memory contract add <rule>` | Add a user contract to the current workspace |
| `/memory contract confirm <P-id>` | Confirm a proposal; optionally supersede an old contract or keep both |
| `/memory contract retract <C-id>` | Retract a contract and mark it superseded |
| `/memory repair` | Rebuild the index and Daily Digests from Session Records |
| `/memory purge` | Physically delete the current workspace's memory; the only delete path |

### Memory Studio panel

The **Memory** panel in the desktop app provides:

- **Overview**: memory constellation, hot/warm/cold stats, recently surfaced memories, contract summary, memory catalog and workspace.
- **Timeline**: browse Session Records and Daily Digests by date.
- **Topics**: Topic Pages and Topic Inbox promotion.
- **Contracts**: active/pending/superseded lists, budget usage, conflict decisions and manual additions.
- **Settings**: storage root, profile and curve preview, custom numbers, compile model, rebuild and purge.
- **Search and reader**: keyword/date search, full page or single Section reading, Pin/Forget.

The UI follows the desktop light/dark theme and switches to a single-column layout in narrow windows.

---

## Configuration

Settings can be changed from the desktop Settings page or by editing the dsh YAML configuration directly.

| Setting | Default | Description |
| --- | --- | --- |
| `root` | empty | Empty = `<workspace>/.memory`; relative paths resolve inside the workspace; `~`/absolute paths become a shared base with `ws-<hash>` partitions. Hot-switched; old files are kept |
| `profile` | `standard` | `standard` / `light` / `long` / `custom` |
| `custom` | — | Numbers used when `profile: custom` |
| `workspaceOverrides` | — | Absolute working-directory path → profile, overriding the installation default |
| `compileProvider` / `compileModel` | empty | Model route used for compilation; empty = follow the session's own model |
| `idleSeconds` | `600` | Idle checkpoint delay; `0` disables the idle checkpoint |
| `ingest` | `true` | Set to `false` to pause all checkpoints; raw session logs are unaffected |
| `log` | `false` | Emit ingestion/recall logs to stderr |

### Storage root

With the default empty `root`, each workspace keeps its memory in `<workspace>/.memory`. The project carries its own memory, moving or deleting the project moves the memory, and a backup is just a project backup.

Relative paths (for example `.dsh/memory`) still resolve inside the workspace. `~` or an absolute path is a shared base; each workspace gets its own `ws-<hash>` subdirectory and partitions never read each other.

Switching the root is hot: the plugin switches the current store, rescans the new root, and leaves the old files untouched.

### Memory profiles

| Profile | Session half-life | Topic half-life | Catalog cap | Recent days | Recall budget |
| --- | --- | --- | --- | --- | --- |
| **Standard** | 3 → 90 days | 7 → 365 days | 20 | 7 days | 2400 chars |
| **Light** | 1 → 14 days | 3 → 60 days | 10 | 3 days | 1200 chars |
| **Long** | 14 → 365 days | 30 → unlimited | 40 | 14 days | 4000 chars |
| **Custom** | custom | custom | custom | custom | custom |

Profiles only change numbers: the decay formula, touch rules, tiers and recall path share one code path in every profile.

---

## Storage layout

With the default empty `root`:

```text
<workspace>/.memory/
├── sessions/<session-id>.md    # Session Record
├── daily/<YYYY-MM-DD>.md       # Daily Digest
├── topics/<slug>.md            # Topic Page
├── inbox/<slug>.md             # Topic Inbox
├── contracts/
│   ├── workspace.md            # active contracts for this workspace
│   └── proposals.md            # pending proposals
└── .locks/                     # cross-process write locks (short-lived)
```

With an absolute `root` or `~`:

```text
<shared base>/
└── ws-<hash>/                  # one partition per workspace
    └── ...
```

In every configuration, a workspace's store scans only its own root and never reads a sibling partition.

---

## Memory-driven compaction

The default `compaction-basic` writes a one-off generic summary when context approaches the threshold. Archivist's preset replaces it with `dsh-archivist/compaction`:

1. Before compaction commits, compile the `shadowedSeqs` that are about to be hidden into the workspace wiki.
2. Replace the original summary with a compact **Memory Checkpoint** card carrying the session synopsis, the latest Record Sections, topic refs and a `memory_read` pointer.
3. The next user message decides whether to recall a full page; not every detail is pushed back into context.
4. If compilation fails, is cancelled, times out, or the card is not smaller than the shadowed range, fall back to the basic summary. A memory outage never blocks compaction.

The fallback is implemented by `MemoryCompactionEngine`, so compaction can still commit when memory compilation is unavailable.

---

## Privacy and boundaries

### Local storage does not mean local compilation

Memory files, indexes and contracts are written locally. **Ingestion calls an LLM**: the compiled conversation text is sent to the model route you configure (by default the session's own model, or `compileProvider` / `compileModel`). This is the honest local-first boundary: storage and indexing are local, compilation is still a model call.

### Redaction at compile time

Before event text reaches the compiler or Markdown, a deterministic regex pass redacts:

- PEM private keys
- JWTs
- `sk-` API keys
- GitHub tokens
- AWS access keys
- Slack tokens
- `Bearer` tokens
- `password:` / `api_key=` / `token:` assignments

Matches become `[REDACTED:<category>]`. Redaction is rule-based and auditable, not an LLM call.

### Raw logs are outside the boundary

Redaction applies to **compiled output**. Raw session logs belong to dsh; the plugin does not copy or rewrite them, so secrets in raw logs are outside this plugin's protection. This boundary is documented explicitly.

### Deletion

- **Forgetting never deletes files.**
- The only physical delete is an explicit `/memory purge` or typing `PURGE` in the panel.
- There is no automatic retention deletion; a memory directory stays after the workspace is removed until the user cleans it up.
- Purge deletes only the current workspace's memory directory; raw session logs and other workspaces are unaffected.

---

## Compatibility

> Naming: the project, repository and package are **Archivist** / `dsh-archivist`; the preset bundle is `@dsh-archivist/compaction-preset`, and the internal preset id remains `memory-compaction` so existing sessions keep their selection.

- **dsh 0.2.x (desktop / Web)**: use the bundle-form preset; verified on desktop `0.2.2-rc.5`.
- **dsh 0.1.x**: use the directory-form preset under `~/.dsh/.agent-presets/memory-compaction/`.
- No vector database, external service or resident daemon is required.
- Long-lived desktop/Web hosts backfill in the background; a one-shot headless session may not surface the previous session's memory until the next start.

---

## Development

Development requires Node.js 22+ (`selftest` uses `--experimental-strip-types`).

```bash
npm install
npm run typecheck      # tsc --noEmit
npm run build          # emit lib/
npm run selftest       # redaction, storage, routing, decay, compaction card, ...
node --check client/client.js
```

Project layout:

```text
src/          host plugin: storage, ingestion, recall, contracts, compaction, tools
client/       browser module for the Memory Studio panel
presets/      memory-compaction preset (0.2.x bundle + 0.1.x directory files)
dev/          local e2e patches and test artifacts (not committed)
```

---

## Documentation

This README covers the main design, storage, recall, privacy boundary and trade-offs. The long-form design guide and ADRs are kept locally and are not part of this repository.

Precise terminology lives in [GLOSSARY.md](GLOSSARY.md).

---

## Status and limits

This is a working MVP, not a fully automatic memory black box. Current boundaries:

- Manual `/compact` still uses the generic summary path; memory-driven compaction only takes over automatic pressure/overflow.
- Topics are not merged automatically; Topic Inbox only buffers a first appearance.
- Storage keeps growing; there is no automatic retention deletion. Cold tiers and explicit `purge` are the controls.
- The workspace is the isolation boundary; reuse across projects means explicitly copying Markdown files.
- Contract overflow is the user's call; the plugin never trims it for you.

---

## Contributing

- Development, tests and pull-request guidance: [CONTRIBUTING.md](CONTRIBUTING.md)
- Security reports: follow [SECURITY.md](SECURITY.md) and report privately; never post credentials, session logs or private memory in a public issue.
- Release history: [CHANGELOG.md](CHANGELOG.md)

---

## License

[MIT](LICENSE)

---

> A conversation can end. The rules you confirmed and the decisions you made should not disappear with it.
