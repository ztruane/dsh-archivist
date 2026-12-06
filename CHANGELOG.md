# Changelog

All notable changes to Archivist (`dsh-archivist`) are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Documented installing the plugin and its preset bundle straight from git, without cloning or building, including the `#path:presets/memory-compaction` subdirectory spec the preset needs, commit pinning in `pnpm-lock.yaml`, the pnpm-on-PATH requirement of `dsh plugin`, and the Windows `&` quoting limitation.

### Changed

- Renamed the memory-compaction preset bundle from `@local/dsh-archivist-compaction-preset` to `@dsh-archivist/compaction-preset`, so the preset shares the host plugin's namespace instead of the `@local` placeholder scope. Existing installations must reinstall the preset bundle under the new name.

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
