# 0075. Rename, move and delete files and folders from the Files view as edit commands

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

UX-16 listed new file, new folder and upload only, so a file added by mistake could be removed only by an export round trip (ADR 0055: "undo of CreateFile is the only deletion"). `MoveFile` exists since F-303 (ADR 0066) for a renamed process's module folder; it rewrites script includes but not `includeConfig` sources, and it would rewrite `include { X } from 'nf-core/x'` to a relative path when a registry module folder moved. The pinned Nextflow 26.10.7 resolves `includeConfig 'other.config'` against the including config file (checked with `nextflow config` and `nextflow lint` on the cases `f313-move-config` and `f313-move-config-after`).

## Decision

- **`DeleteFile {path}`** is a new edit command (AR-21, `EDIT_COMMAND_KINDS`): one file, or every file under a folder (a `.gitkeep` included), as `delete` patches. Its inverse recreates them byte for byte, so it is one undo step (AR-23). Includes that point at a deleted file are left as written and report `include-target`; AR-24 has nothing to refuse because deleted files aren't parsed. Its label is "Delete <path>", with a trailing `/` for a folder (set by the service, which knows it was a folder).
- **`MoveFile` is the one command for rename and move** from the Files view. It now also rewrites `includeConfig` sources that are plain string literals, relative to the including config file, in the moved configs and in configs that include a moved file; `./` is kept off a source that didn't have it. A `file:` source keeps its scheme and is rewritten only when its target moves; parentheses around a source are kept. A `"${projectDir}/…"` or `"${baseDir}/…"` source that names a moved file is refused, naming the includer ("Edit it in the Code view first."); other interpolated sources resolve to nothing the model knows and are left alone. A script that includes a registry module (`from 'nf-core/x'`) keeps that include as written when it still resolves to the same module from its new place, and is refused, naming the file, when it wouldn't. Its label is "Rename <old> to <new name>" when only the last segment changes, else "Move <a> to <b>".
- **Protected paths** (`protectedPathReason` in `packages/engine/src/files/paths.ts`, shared by the engine's refusals and the page's disabled menu items): `.nf-builder/**` can't be renamed, moved or deleted; the root `main.nf` holds the default workflow whose tab can't close (ADR 0068), so it can't be renamed, moved or deleted; a registry module folder, what is inside it and any folder that holds one can't be renamed or moved, and nothing can be moved into one (it would turn a registry include into a local one; F-506 adds the full read-only rule), but their files may be deleted.
- **The Files view** offers Rename… (F2, name only, the stem preselected), Move to… (a list of the project's folders and the top of the project, the current folder disabled) and Delete (Delete key) on each row, from a context menu (right click, Shift+F10, the ContextMenu key) and from the keys. A disabled item says why; a refused key press toasts the reason. There is no confirmation: a toast with Undo follows each change, and one for a delete says how many files' includes now fail. The toast's Undo acts only while its change is still the newest history step, else it says "Already changed.". Read-only (ADR 0056) offers none and the store refuses.
- **Tabs follow.** A deleted file's file tab and its script's workflow tabs close; a moved file's tab, and its workflow tabs and their breadcrumbs, follow it. Positions of a deleted script's workflows are dropped from the sidecar and an undo brings the file back unplaced, as for an undo of `CreateProcess` (ADR 0052).
- **Folders are implicit** (ADR 0055): moving or deleting the last file of a folder makes the folder vanish. Accepted; no `.gitkeep` is written for the user.
- Dragging rows onto folders to move them is out of scope.

## Consequences

AR-21 gains `DeleteFile` and `MoveFile` from the Files view; UX-16 gains the three actions. This amends ADR 0055 (deletion is no longer only the undo of `CreateFile`) and ADR 0066 (`MoveFile`'s scope). No new dependency, package boundary, stored or exported format. A delete is not confirmed, so a mistaken one costs one Undo, and only while the undo history lasts (it is in memory, AR-23). Checked by `packages/engine/test/edit/delete-file.test.ts` and `move-file.test.ts`, the oracle cases `f313-move-module`, `f313-move-config` and `f313-move-config-after`, `apps/web/test/file-actions.test.ts`, `files-store.test.ts` and `move-dialog.test.tsx`, and `e2e/files-manage.spec.ts`.

## Alternatives

- One "Rename or move" field taking a path: fewer dialogs, less discoverable.
- Allow the root `main.nf` to move and let the default workflow fall to the next entry workflow: surprising, and the default tab can't close.
- Keep the registry rewrite on a move: silently turns a registry module into a local one.
- Confirm a delete: undo already covers it.
- Keep sidecar entries so an undo restores a deleted script's layout: more state for a rare case.
