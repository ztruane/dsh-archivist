# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| `0.0.x` | Yes |
| `0.1.0` (Git-only) | No — replace with the npm release |

## Reporting a vulnerability

Please do **not** open a public issue for a security problem. Use GitHub's private vulnerability reporting on this repository so the report stays private until a fix is available.

If private reporting is unavailable, open a minimal issue asking for a private contact channel; do not include exploit details, credentials or private memory content in the issue.

Include:

- The affected version and dsh version.
- A short description of the impact.
- Reproduction steps that do not contain real secrets or private data.
- Whether the issue affects the host plugin, the browser module, the preset, or the storage layer.

## Security boundaries

Archivist is a local-first plugin, but it has explicit boundaries worth reviewing before you report:

- **Compilation calls an LLM.** Memory files and indexes are local; the text sent for compilation goes to the configured model route. This is documented in the README.
- **Redaction is best effort and rule-based.** It covers common key formats before compiled text is written or sent, but it is not a guarantee for arbitrary secret formats.
- **Raw session logs are outside the plugin's boundary.** Archivist does not copy or rewrite dsh's raw session logs.
- **Memory files are user data.** The plugin writes Markdown under the workspace memory root. Protect that directory with filesystem permissions; do not commit it to a public repository.
- **`purge` is the only physical delete path.** Forgetting never deletes files.

## Scope

Reports are especially useful for:

- Path traversal or reading outside the current workspace memory root.
- Cross-workspace memory leakage.
- A model tool that can write contracts, pin/forget memories, or delete data.
- Redaction bypasses for common credential formats.
- Compaction paths that lose data, duplicate sections, or write after a purge barrier.
- Cross-process lock or atomic-write failures that leave a page corrupted.
- Preset or bundle steps that modify shipped presets or user presets without consent.

## Disclosure

Please allow time for a fix and a coordinated release before public disclosure. Credit will be given in the release notes unless you ask to remain anonymous.
