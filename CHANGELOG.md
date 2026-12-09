# Changelog

All notable changes to Archivist (`dsh-archivist`) are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.0.1] - 2026-12-09

First npm release. The plugin and its preset are now installed by version instead of from Git. Numbering starts over at `0.0.1` for the npm line; the `0.1.0` below was distributed from Git only and is superseded by this release despite the lower number.

### Added

- Documented installing the plugin and its preset from npm by version (`dsh-archivist@0.0.1`, `@dsh-archivist/compaction-preset@0.0.1`), keeping the git spec documented only for unreleased code.
- Documented that each dsh profile needs its own install, since desktop and Web keep separate `node_modules`.
- Topic Pages now carry a rewritable **Topic State** (`## 当前结论` / `## 未决线`) above the append-only `## 笔记` evidence trail, and their `synopsis` is the state's first conclusion instead of the latest note (ADR-0022).
- Session Records gained a **Session Topic Index** (`## 主题`): one deterministic line per topic the session touched, each with that section's conclusion and anchor, so a session that spans several topics reads as several topics.
- Compiler replies accept an optional `state` per topic; the compiler is handed the current state only for topics the chunk pre-matches by name/alias, keeping the prompt proportional to the chunk rather than the wiki.
- A `state_through` watermark (note count) on Topic Pages makes later compiles fold in notes a pre-match missed, and lets concurrent compiles recover each other's notes.
- Memory Studio gained a **重新综合主题** button, which rebuilds derived pages and gives never-synthesized Topic Pages their deterministic placeholder state.
- `repair` (also `/memory repair`) now migrates pages written before ADR-0022 in one model-free pass: Session Records gain their `## 主题` index from the sections' own `**涉及主题**` lines, and Topic Pages gain a count-carrying placeholder state. Re-running it is a no-op.

### Fixed

- Corrected the Windows install note: the `&` in a `#path:` spec must be quoted because the calling PowerShell or bash shell splits it, not because `dsh` forwards with `shell: true` and leaves arguments unquoted.
- One session no longer collapses to one topic: per-topic conclusions live on the Session Topic Index and each Topic Page, while the session `synopsis` (now 120 chars) describes only the session as a whole.
- `standingCatalog` in the self-tests now pins its clock, so a several-days-old digest no longer falls outside the recent window and fails the assertion on any later date.

### Changed

- The package is published to npm instead of being installed from git: both `dsh-archivist` and `@dsh-archivist/compaction-preset` are public, carry `publishConfig` for `registry.npmjs.org`, and declare an `engines.dsh` range so Plugin Manager can check a target version before upgrading.
- Renamed the memory-compaction preset bundle from `@local/dsh-archivist-compaction-preset` to `@dsh-archivist/compaction-preset`, so the preset shares the host plugin's namespace instead of the `@local` placeholder scope. Existing installations must reinstall the preset bundle under the new name.
- `Topic Page` `synopsis` is no longer the last attached note; `store.repair()` remains model-free and only writes placeholder states, while real synthesis stays on the compile path (ADR-0020).

## [0.1.0] - 2026-12-05

### Added

- Workspace-scoped Markdown memory wiki with Session Records, Daily Digests, Topic Pages, Topic Inbox and Contracts.
- Asynchronous ingestion checkpoints for compaction, idle, session end and startup backfill.
- Progressive recall: Standing Catalog, deterministic Router cards, page/section reads, and Compaction Rescue.
- User-confirmed contracts injected into the system prompt; no automatic trimming or summarization.
- Strength-based hot/warm/cold tiers with eviction-only forgetting and an explicit `purge` path.
- Memory Studio panel for overview, timeline, topics, contracts, settings, search and reading.
- Read-only model tools: `memory_search`, `memory_read` and `contract_propose`.
- Memory-driven compaction engine and a copy-only preset bundle for dsh 0.2.x, plus a legacy directory preset for dsh 0.1.x.
- Deterministic redaction of common credential formats before compiled text is written or sent to the model.
- Atomic page writes, cross-process lock directories, an effects outbox, purge write barriers and rebuildable indexes.
- Self-tests covering redaction, storage roots, profiles, routing, contracts, compaction cards, the outbox, locks, repair and backfill.

### Compatibility

- Verified with dsh 0.1.0-rc.8 and desktop 0.2.2-rc.5.
- Desktop/Web use the bundle-form preset; dsh 0.1.x uses `~/.dsh/.agent-presets/memory-compaction/`.

### Notes

- Manual `/compact` still uses the generic summary path in this MVP; memory-driven compaction takes over automatic pressure and overflow.
- Compilation calls an LLM; storage and indexes stay local.
- Raw session logs are outside the plugin's redaction boundary.
