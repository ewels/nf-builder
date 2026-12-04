# Plan: F-407, binary files in projects

Written by the planner (read-only) from `main` at `b090edf`. ADR 0089. Settled 2026-12-04: every recommendation in section 7 accepted.

## 0. Scope

Steps: (1) zip with a `.png` is stored, listed, opening it shows a notice; (2) export keeps it byte for byte; (3) an older build is told to reload, a v1 database migrates to v2 without loss; (4) a `.png` is listed but not opened (was F-605 step 2).

In scope: IndexedDB schema v2 storing bytes; the engine holds binary files as unparsed entries (Files view, folder move/delete, undo, export see them); zip and GitHub import store binaries; `openPath` routes a binary path to a notice; export writes stored bytes; copy changes in the import summary and export dialog; spec IO-12, IO-20, FI-32 and ADR 0089 (orchestrator writes these).

Out of scope: showing images (F-607), registry bundles with `base64` files (F-504 follow-up), backup contents (F-406, section 6), loose-file adds (UX-16, point 4), editing or previewing binaries.

## 1. Findings

- Spec today contradicts the feature: IO-12 ("skipped and listed, never stored"; GitHub skips binaries by extension before download; UX-16 adds skip them), IO-20 ("stored text byte for byte"). ADR 0089 amends ADRs 0045, 0053, 0057, 0059, 0062.
- Storage (`apps/web/src/workspace/project-db.ts`): `DB_VERSION = 1`, `MIGRATIONS[1]` creates `projects` and `files` (`{projectId, path, text}`). `VersionError` maps to `StorageVersionError`; `onversionchange` closes and reports "updated in another tab"; `onblocked` rejects at once. Missing: v2 and tests.
- Engine: `ProjectFile`/`FileText` are `{path, text}`; `TextPatch` create/delete/edit, inverse of delete re-creates from text (`edit/patches.ts`); `ProjectModel` parses every file; `readFile` text or null; `listFiles` → `FileSummary`. `deleteFile`/`moveFile` act on folders, so the engine must know binaries.
- Import: `read-zip.ts` skips recorded size > 1 MB before inflating and marks `decodeText(...) === null` binary; `select.ts` keeps `text !== null`; GitHub `planImport` skips `binaryByName`, `workspace.importProject` returns binaries as `skipped: not-text`, `github-import.ts` `skippedWithNotText`.
- Export: `zipProject(files: {path, text}[])` uses `TextEncoder`; `workspace.exportProject` reads `engine.readFile`; `export-dialog.tsx` has the "binary files, for example" note.
- UI: `canvas-store.ts` `openPath` calls `readFile`, opens a tab, `"missing"` on null; `import-summary.tsx` binary skip copy.
- Tests asserting binaries are skipped change because the requirement changes (ADR 0089), not weakened: sources `zip/read-zip`, `import/select`, `import/plan`; web `workspace`, `import-stage`, `github-import`, `import-summary`, `export-dialog`, `import-report-dialog`; e2e `zip-import`, `github-import`.

## 2. Design

2.1 Schema v2. Same `files` store and key `[projectId, path]`; a record is `{projectId, path, text}` or `{projectId, path, bytes: Uint8Array}`. `MIGRATIONS[2]` copies nothing (v1 records are valid v2) but opens a cursor and throws if any record lacks string `text` (aborting the upgrade, v1 untouched). The bump makes a v1 build get `VersionError` → `StorageVersionError`. Never edit `MIGRATIONS[1]`. `openProjectDb(factory, onClosed?, options?: {version?, migrations?})`, options for tests only.

2.2 Reload. Open old tab: `versionchange`, existing message. Old build loaded later: `StorageVersionError`. `onblocked`: report "Close other nf-builder tabs to finish updating." through `onBlocked` and keep waiting.

2.3 Representation. `ProjectFile = {path, text} | {path, bytes}` (`BinaryFile`, `isBinaryFile`). `FileText` gains `bytes?`; `{text: null}` without bytes is a delete. `TextPatch` gains `{kind: "create"; path; bytes}`; inverse of delete restores bytes. `ProjectModel` keeps binaries in its `FileTree` and a `#binary` map, never parsed. `fileSummaries`: `language: "text"`, `status: "plain"`, `binary: true`, `size`; `FileTreeRow` gains `binary`. `readFile` returns null for binaries; new `readBytes(path)` (amends ADR 0043's API list) for export. `deleteFile`/`moveFile` handle binaries; text-editing commands refuse them (`"invalid"`, "<path> is a binary file."). Binary files under `.nf-builder/` refused at import as unsafe.

2.4 Detection and limits. Binary = `decodeText` null. Text keeps 1 MB cap; `maxBinaryFileBytes` = 10 MB. `read-zip` inflates up to the binary cap then decodes: text over 1 MB → `too-large`; over binary cap → `binary-too-large` ("Binary files over 10 MB"). 200 MB total, 20,000 entries and plausibility limits unchanged. `ImportCandidate`/`ImportedFile` gain `bytes`; `selectFiles` keeps them. GitHub: `planImport` downloads `binaryByName` files up to the cap; `importProject` stores bytes when `decodeText` is null, applies the cap.

2.5 Files view and `openPath`. Binary rows with a "Binary" label and size; move, rename, delete work; no Code view. `openPath` returns `"binary"` when the summary is binary, before `readFile`, opens no tab; caller raises an info toast: "<name> is a binary file. nf-builder keeps it and exports it unchanged but can't open it." Files view, Markdown preview links and the test hook all use `openPath`.

2.6 Export. `ExportEntry = {path, text} | {path, bytes}`; `zipProject` writes bytes unchanged (modes, folder, names per ADR 0062). `exportProject` uses `readBytes`. Dialog note: "Files skipped when this project was imported (larger than the limits, for example) aren't in the export."

2.7 Persistence. `FileChange` gains `bytes?`; `saveFiles` puts byte records; `createProject` stores binaries from the stage. Change results crossing to the page replace `bytes` with `binary: true` (no bytes on the main thread).

## 3. Files

Create: `e2e/binary-files.spec.ts`, `e2e/binary.ts` (`PNG_BYTES` 1x1 PNG, `zipWithPng(page)`, `seedV1Database(page, projects)`).

Change: `apps/web/src/workspace/{project-db,types,workspace,import-stage,autosave}.ts`; `apps/web/src/engine/{expose,engine-client}.ts`; `packages/lang-core/src/edit.ts`; `packages/engine/src/{model/project.ts,edit/patches.ts,edit/commands/delete-file.ts,edit/commands/move-file.ts,service/service.ts,service/types.ts,files/types.ts,files/tree.ts}`; `packages/sources/src/{import/types,import/select,import/plan,import/limits,import/messages,zip/read-zip,export/zip-project}.ts`; `apps/web/src/{canvas/canvas-store.ts,files/file-tree.tsx,files/files-panel.tsx,import/import-summary.tsx,import/github-import.ts,project/export-dialog.tsx}`. (Adapt to actual names.)

Unchanged: runtime dependencies, package boundaries, dependency-cruiser rules, workflows, the zip layout.

## 4. Tests (write first)

- `apps/web/test/project-db.test.ts`: "F-407 IO-12: schema v2 stores and reads binary bytes"; "F-407: a v1 database migrates to v2 with every project and file"; "F-407: a v1 build opening a v2 database gets StorageVersionError"; "F-407: an open v1 connection is closed with the reload message when v2 opens"; "F-407: a blocked upgrade waits and reports it"; "F-407: a v1 record without text aborts the migration and leaves v1".
- `packages/engine/test/edit/patches.test.ts`: "F-407 AR-23: deleting a binary file and undoing restores its bytes".
- `packages/engine/test/files/binary.test.ts`: "F-407 FI-32: listFiles marks binary files, readFile returns null, readBytes returns the bytes"; "F-407: moveFile and deleteFile of a folder carry binary files"; "F-407: text commands refuse a binary file".
- `packages/sources/test/zip/read-zip.test.ts`: "F-407 IO-11 IO-12: a .png is kept with its bytes"; "F-407 IO-12: a binary file over the binary cap is skipped and listed"; "F-407 IO-12: text over 1 MB is still skipped".
- `select.test.ts`: "F-407 IO-12: selectFiles keeps binary files". `plan.test.ts`: "F-407 IO-12: binary files by extension are planned for download within the cap".
- `export/zip-project.test.ts`: "F-407 IO-20: binary entries are written byte for byte with ADR 0062 modes".
- `apps/web/test/workspace.test.ts`: "F-407 IO-11: createProject from a zip stage stores the png"; "F-407 IO-12: importProject (GitHub) stores the png"; "F-407 IO-20: exportProject writes the png byte for byte"; "F-407: autosave writes bytes after a move"; "F-407 AR-30: change results carry no bytes".
- `canvas-store.test.ts`: "F-407 FI-32: openPath on a binary file returns binary, opens no tab and raises the notice".
- `import-summary`, `export-dialog` tests: "F-407: copy without binary skips".
- e2e `binary-files.spec.ts`: "F-407 step 1 IO-11 FI-32: zip with a png is stored, listed, and opening it shows the notice"; "F-407 step 2 IO-20: export keeps the png byte for byte"; "F-407 step 3: v1 database migrates to v2; a v1 open is refused" (seed v1 via raw `indexedDB`, load app, check projects and `db.version === 2`, then `indexedDB.open(name, 1)` fails with `VersionError`); "F-407 step 4 FI-32 IO-12: a png imported from GitHub (`github-mock.ts`) is listed, and Files view Enter and a Markdown link both give the notice, with no tab and no Monaco".

## 5. Tasks

Each: `pnpm check` green plus the named command.

1. Spec and ADR (orchestrator).
2. Storage: schema v2, migration, options, blocked handling, project-db tests.
3. Types and patches.
4. Engine model and service. Then `pnpm test:corpus`.
5. Sources: cap, read-zip, select, plan, zipProject bytes, messages.
6. Workspace: stage → createProject, importProject, autosave bytes, exportProject `readBytes`, strip bytes from change results, expose/engine-client.
7. UI: binary rows, `openPath` `"binary"` + toast, summary/report/export dialog copy.
8. End to end; update zip and GitHub import specs. `pnpm test:e2e -- --grep F-407`, `pnpm smoke`.
9. F-406 hook, only if F-406 merged first (section 6).
10. Close (orchestrator).

## 6. Parallel features

F-406 (backup), once both exist: `addEntries` takes the `ExportEntry` union; `readAllProjects`/`createProjects` carry `bytes`; `readBackup` keeps binary candidates; the export-all dialog note drops "binary". Whichever merges second does it (if F-407 second: task 9; if F-406 second: it does it with a test "F-406 F-407: backup round-trips a png").

F-504: lifting its refusal of `base64` bundle files is a follow-up note.

## 7. Open points (settled, ADR 0089)

1. Binary per-file cap 10 MB; total and entry limits unchanged.
2. Blocked upgrade waits with "Close other nf-builder tabs to finish updating."
3. Notice is a toast (ADR 0071), no tab.
4. Loose-file and zip adds to an open project (UX-16) keep skipping binaries in F-407; recorded as a note.
5. Binary bytes live in the worker's engine model (undo of delete needs them).
6. Exported zip contents now include binaries: recorded in ADR 0089 as an exported-format change.
