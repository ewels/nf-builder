# 0089. Store binary files as bytes in IndexedDB schema v2 and keep them unparsed in the engine

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-407 (pulled into v0.1 by ADR 0071) asks that projects keep binary files: stored, listed, exported byte for byte, never opened. Until now projects held text only: ADR 0045 (schema v1, `{projectId, path, text}`), ADR 0053 and ADR 0057 (both import routes skip binaries, GitHub by extension before download), ADR 0059 (no binary code path in the Files view) and ADR 0062 (export writes text through `TextEncoder`). Folder moves and deletes, undo and export all run in the engine, so a binary file kept outside it would be orphaned by a folder operation. Plan: `docs/plan/handoff/plan-F-407.md` (deleted on merge).

## Decision

- **Schema v2.** The `files` store and key `[projectId, path]` are unchanged; a record holds `text: string` or `bytes: Uint8Array`. The v2 migration copies nothing but checks every v1 record has string text, and throws (aborting the upgrade, leaving v1) if not; `MIGRATIONS[1]` is never edited. The bump makes an older build fail with `VersionError`, which it already reports as "from a newer nf-builder. Reload to update."; an open older tab closes on `versionchange` with its existing message. A blocked upgrade waits and says "Close other nf-builder tabs to finish updating." instead of failing. This changes a persisted format.
- **Engine.** `ProjectFile` is text or bytes. Binary files sit in the model's file tree, never parsed; `listFiles` marks them `binary` with their size; `readFile` returns null and `readBytes` (added to ADR 0043's API) returns the bytes for export. `deleteFile` and `moveFile` carry them and undo restores bytes; text-editing commands refuse them. Results that cross to the page carry `binary: true`, never bytes.
- **Import.** Binary = IO-12's rule. Each binary file may be up to 10 MB (text keeps 1 MB); entries over 1 MB are inflated up to 10 MB to classify; the 20,000-entry, 200 MB and plausibility limits are unchanged, so QA-32's bounds hold. GitHub downloads binaries within the cap. Binary files under `.nf-builder/` are refused as unsafe. Adds to an open project (UX-16) keep skipping binary files in v0.1.
- **Files view.** Binary rows show "Binary" and the size; opening one raises an info toast (ADR 0071) and opens no tab.
- **Export.** `zipProject` writes stored bytes unchanged; exported zips now contain binary files (an exported-format change, same layout).

## Consequences

- Images and other assets survive import and export. Bytes live in the worker's model (up to the 200 MB import limit), which undo needs.
- The backup (F-406, ADR 0087) must carry bytes too; registry bundles with base64 files (F-504) can now be lifted as a follow-up; UX-16 adds of binaries are a follow-up.
- Checked by `e2e/binary-files.spec.ts` (F-407 steps 1 to 4) and the project-db, engine, sources and workspace unit tests. Tests that asserted binaries are skipped changed with this requirement.

## Alternatives

- Bytes only in IndexedDB, outside the engine: folder operations would orphan them and undo of a delete would lose them.
- A separate `blobs` store: a second key space to keep in step for every rename.
- Failing at once on a blocked upgrade: the user sees an error for something that resolves when another tab closes.
- A tab with a notice panel: the F-605 note says not to open a file tab.
