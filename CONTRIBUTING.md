# Contributing to Archivist

Thanks for taking the time to improve Archivist. This project is a DeepSeek Harness memory plugin, so changes should preserve its core contracts: Markdown is the source of truth, the workspace is the isolation boundary, and the user owns every write.

## Development setup

Requirements:

- Node.js 22+
- DeepSeek Harness (`dsh`) for end-to-end testing
- Windows, macOS or Linux; the desktop app is verified on Windows

```bash
git clone https://github.com/ztruane/dsh-archivist.git dsh-archivist
cd dsh-archivist
npm install
npm run typecheck
npm run build
npm run selftest
node --check client/client.js
```

`npm install` resolves the `@deepseek-ai/dsh-*` peer packages from npm. If you develop against a local dsh checkout or a desktop installation, link those packages into `node_modules/@deepseek-ai` before typechecking.

## Project layout

```text
src/          host plugin: storage, ingestion, recall, contracts, compaction, tools
client/       browser module for the Memory Studio panel
presets/      memory-compaction preset (0.2.x bundle + 0.1.x directory files)
dev/          local e2e patches and test artifacts (ignored)
```

## Design rules

Please keep these invariants in mind:

- **Markdown is the source of truth.** Indexes and Daily Digests must be rebuildable from Session Records.
- **The workspace is the only scope.** Do not add a global layer or cross-workspace reads.
- **Forgetting is eviction.** Never delete files outside an explicit user `purge`.
- **Contracts are user-owned.** Proposals never take effect without confirmation; the model cannot write contracts directly.
- **The model is read-only.** `memory_search`, `memory_read` and `contract_propose` are the only model tools.
- **Compaction must not block.** Memory compilation failure, cancellation, timeout, or a card that is not smaller than the shadowed range must fall back to the basic summarizer.

## Tests

`npm run selftest` covers redaction, storage roots, routing, decay, contracts, compaction cards, the effects outbox, cross-process locks, repair and backfill. Add a focused case for every behavior change.

The `dev/` directory is local-only and ignored. Create your own end-to-end patches there; they may contain local credentials, absolute paths or generated memory, so never commit them.

## Preset changes

`presets/memory-compaction` is a copy of the shipped `standard` preset with only the `compaction` group replaced. Presets are copy-only; do not introduce an `extends` mechanism or edit a shipped preset. After a dsh upgrade, re-copy the shipped `standard.patch.yml` and re-apply the memory-compaction group.

## Pull requests

- Keep changes focused; separate refactors from behavior changes.
- Describe the user-visible behavior and the compatibility impact (0.1.x / 0.2.x).
- Update `README.md` and `README.en.md` when the user-visible design changes; long-form design notes and ADRs are kept locally and are not part of this repository.
- Run typecheck, build, selftest and the client syntax check before opening the PR.
- Never include API keys, tokens, credentials, real session logs or private memory files.

By contributing, you agree that your contribution is licensed under the MIT License.
