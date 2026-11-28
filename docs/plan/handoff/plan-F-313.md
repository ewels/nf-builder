# Plan: F-313, rename, move and delete in the Files view

Written by the planner on 2026-11-28 from `main` at `f837314`, for the state after `feat/F-318` (Files view Configuration button) and `feat/F-319` (toasts in `apps/web/src/ui/`, `ContextMenu`) merge. I changed nothing except this file. Paths are relative to the repository root.

## 0. Scope

**Steps:** (1) rename a module file and move it into another folder from the Files view: includes that point at it are updated, the project still parses without new problems, each change is one undo step; (2) delete a file and a folder: they leave the tree, their tabs close, the change persists after reload, and undo restores them.

**In scope:** a `DeleteFile` command (file or folder); the existing `MoveFile` (F-303) reached from the Files view for rename and move, extended to config includes; Rename, Move to and Delete on tree rows (context menu, keys, dialogs); toasts for outcomes; read-only refusals (ADR 0056); `.nf-builder/` stays read-only.

**Out of scope:** dragging rows to move them (open point 5); read-only registry files (F-506); case-clash warnings (F-404); moving the Files view's own notices to toasts (it keeps its live region, F-319 left it alone).

## 1. Findings

- **UX-16** lists new file, new folder and upload only; ADR 0055: "A user who adds the wrong file can't remove it in the app until … F-313 lands". **AR-21** has `CreateFile` and `MoveFile` ("a renamed process's module folder, ADR 0066"), no delete. **AR-23**: one command, one undo step, exact bytes. **AR-24**: deleted files aren't parsed, so the guard has nothing to refuse.
- **`MoveFile` already exists** (`packages/engine/src/edit/commands/move-file.ts`): file or folder, refuses `.nf-builder/`, a move into itself and clashes (`newPathProblem`), rewrites `include` sources in the moved scripts and in their dependants (`relativeSource`), keeps the quote style, emits delete+create patches. Label "Move <a> to <b>" (`history/labels.ts`). The layout carry follows it (`layout/carry.ts` `carryHints` → `moves`), and `canvas-store.ts` `changed()` moves file tabs (`movedPath`) and closes file tabs whose file text is null.
- **Gaps in `MoveFile` for F-313:**
  - it only rewrites script includes (`model_.source.language === "nextflow"`); **config includes are not rewritten**. Checked with the pinned 26.10.7: `includeConfig 'other.config'` resolves relative to the including config file (`nextflow config` merged `conf/other.config` from `conf/base.config`), and moving the included file makes `nextflow lint` report an error. So a move of a config file, or of a config that includes others, adds problems today;
  - it rewrites registry includes (`include { FASTQC } from 'nf-core/fastqc'`, `include.kind === "script"`, target `file`) to a relative path when a registry folder moves, which silently turns a registry module into a local one (open point 3).
- **Files view** (`apps/web/src/files/`): `files-panel.tsx` (header actions, tree, dialogs; F-318 adds a Configuration button), `file-tree.tsx` (rows `[data-path]`), `tree-keys.ts` (`treeKey` pure, WAI-ARIA tree, type-ahead consumes letters), `new-path-dialog.tsx` (name field with inline `check`), `files-store.ts` (`createFile`, `createFolder`, `reveal`, `targetFolder`, `notify`). Store actions go through `canvasStore` `apply`, which refuses in read-only (ADR 0056); the left column isn't rendered in read-only.
- **F-319** (post-merge): `apps/web/src/ui/toast-store.ts` `toast({text, tone, key, action})`; `apps/web/src/ui/context-menu.tsx` `ContextMenu({items: MenuAction[], at, label, onClose, fallbackFocus})`, `MenuAction {id, label, shortcut?, disabled?: string | null, removes?, run}`. The canvas list lives in `canvas/canvas-actions.ts`; the Files view gets its own pure list (no canvas action is added by F-313).
- Oracle: a hello-world tree with `modules/local/say_hello/main.nf` renamed and moved to `modules/greetings/hello.nf` and `include { SAY_HELLO } from './modules/greetings/hello.nf'` lints clean and stub-runs on 26.10.7 (checked by the planner in a scratch copy). Existing related cases: `f303-rename-moved`.

## 2. Design

### 2.1 Engine
- **`DeleteFile {kind: "deleteFile"; path: string}`** (lang-core `edit.ts`, `EDIT_COMMAND_KINDS`). A file, or every file under a folder, as `{kind: "delete"}` patches (the shape `CreateFile`'s inverse already uses); the inverse recreates them byte for byte. Refuses: no such path (`not-found`), `.nf-builder/**` (same message as `MoveFile`), the root `main.nf` (open point 2). Includes that point at deleted files are left: they now report `include-target`, which the success toast mentions (open point 4). Label "Delete <path>" (folders "Delete <path>/").
- **`MoveFile` extensions** (same command, no new kind):
  - rewrite config includes whose source is a plain string literal, relative to the including config file, in moved configs and in configs that include a moved file; an interpolated source that points at a moved file (`"${projectDir}/conf/x.config"`) refuses, naming the includer ("<file> includes <path> through an expression nf-builder can't rewrite. Edit it in the Code view first."). Builder: confirm the resolution rule in `packages/lang-2610` `configInclude` and docs.seqera.io `config` page before writing it;
  - refuse moving a path inside, or the whole of, a registry module folder (open point 3);
  - label "Rename <old> to <new name>" when only the last segment changes, else "Move <a> to <b>".
- **Carry:** `carryHints` gains `deleteFile` → nothing new is needed if vanished workflows already drop their positions; a test pins the behaviour (open point 6).

### 2.2 Page
- **`apps/web/src/files/file-actions.ts`** (new, pure, like `canvas-actions.ts`): `fileActionsFor(row, state): MenuAction[]` → Rename… (F2), Move to…, Delete (Delete), each `disabled` with a reason for `.nf-builder/**`, the root `main.nf`, and registry folder contents (rename and move only).
- **Keys** (`tree-keys.ts`): F2 → `rename`, Delete → `delete`, Shift+F10 and ContextMenu → `menu` on the focused row; `files-panel.tsx` maps them. Right-click on a row selects it, then opens the menu (UX-26's rule).
- **Dialogs:** `new-path-dialog.tsx` generalised to a `PathNameDialog` (title, initial value, submit label, `check`), used for Rename (name only, preselects the stem); `move-dialog.tsx` (new): a listbox of the project's folders plus "Top of the project", the current folder disabled, inline problem from `newPathProblem`. No confirmation for Delete; one toast with Undo instead (open point 4).
- **Store** (`files-store.ts`): `rename(path, name, at)`, `move(path, folder, at)`, `remove(path, at)` → `canvasStore.apply(...)`; on success `reveal` the new path (or the parent for delete) and toast "Renamed …", "Moved …", "Deleted <path>." (+ " 2 files include it." when includes now fail) with action Undo; refusals toast with `tone: "error"`. Tabs follow or close through the existing `changed()` path; a deleted script's workflow tabs close (tested).

## 3. Files

| Path | Change |
|---|---|
| `packages/lang-core/src/edit.ts` | `export interface DeleteFile { readonly kind: "deleteFile"; readonly path: string }`; add to `EditCommand` and `EDIT_COMMAND_KINDS` |
| `packages/engine/src/edit/commands/delete-file.ts` (new) | `export function deleteFile(state: EditState, command: DeleteFile): TextPatch[]` |
| `packages/engine/src/edit/commands/move-file.ts` | config include rewrite, registry refusal |
| `packages/engine/src/edit/apply.ts`, `history/labels.ts`, `layout/carry.ts` | switch case, labels, hint |
| `packages/engine/src/files/paths.ts` | `export function protectedPathReason(path: string, registry: readonly RegistryFolder[], action: "rename" \| "move" \| "delete"): string \| null` (shared by engine refusals and page menu) |
| `apps/web/src/files/file-actions.ts` (new) | `export interface FileActionHandlers { rename(path: string): void; move(path: string): void; remove(path: string): void }`; `export function fileActionsFor(row: FileTreeRow, state: { readOnly: boolean; registry: readonly RegistryFolder[]; run: FileActionHandlers }): readonly MenuAction[]` |
| `apps/web/src/files/move-dialog.tsx` (new) | `export function MoveDialog(props: { path: string; folders: readonly string[]; check(folder: string): string \| null; onSubmit(folder: string): Promise<string \| null>; onClose(): void }): JSX.Element` |
| `apps/web/src/files/new-path-dialog.tsx` | generalised (`PathNameDialog`), New file/folder unchanged in behaviour |
| `apps/web/src/files/files-store.ts` | `rename(path: string, name: string, at: CreateAt): Promise<string \| null>`; `move(path: string, folder: string, at: CreateAt): Promise<string \| null>`; `remove(path: string, at: CreateAt): Promise<string \| null>` |
| `apps/web/src/files/tree-keys.ts`, `file-tree.tsx`, `files-panel.tsx` | keys, `onContextMenu`, menu and dialogs |
| `tools/oracle/cases/cases.yaml`, `tools/oracle/cases/f313-move-module/`, `f313-move-config/` | section 4.4 |
| `e2e/files-manage.spec.ts` (new), `e2e/files.ts` | helpers `rowMenu(page, path)`, `renameRow`, `moveRow`, `deleteRow` |
| Docs | UX-16 clause, AR-21 entries (`DeleteFile`; `MoveFile` from the Files view), new ADR, `docs/adr/README.md` row |

## 4. Tests (write first)

### 4.1 Engine (`pnpm --filter @nf-builder/engine test`)
- `test/edit/delete-file.test.ts`:
  - "F-313 step 2 AR-21: deleteFile removes a file; undo's inverse recreates it byte for byte (AR-23)".
  - "F-313 step 2: deleting a folder removes every file under it, `.gitkeep` included, as one command".
  - "F-313 ADR-0055: `.nf-builder/layout.json`, `.nf-builder/` and the root `main.nf` are refused; an unknown path is `not-found`".
  - "F-313 AR-22: every declaration in the files left is unchanged".
- `test/edit/move-file.test.ts` (extend):
  - "F-313 step 1 UX-16: renaming `modules/local/say_hello/main.nf` to `hello.nf` rewrites the include in main.nf; the model has no new diagnostics".
  - "F-313 step 1: moving it into `modules/greetings/` rewrites the include; the model has no new diagnostics".
  - "F-313: moving `conf/base.config` rewrites `includeConfig` in nextflow.config and the relative includes inside it; a `${projectDir}` include of a moved file refuses naming the includer".
  - "F-313 ADR-0055: a path inside a registry module folder, or the folder, refuses to move (open point 3)".
- `test/history/labels.test.ts`: "F-313: 'Rename a to b.nf', 'Move a to b', 'Delete x', 'Delete dir/'".
- `test/layout/carry.test.ts` (or service layout test): "F-313: a deleted script's workflow positions follow the rule settled in open point 6".
- `test/edit/harness.ts` + `properties.test.ts`: `deleteFile` fixed examples and random runs (the corpus harness iterates `EDIT_COMMAND_KINDS`).
- `test/edit/oracle-goldens.test.ts`: "template-hello-world -> f313-move-module" (two `moveFile`s), "f313-move-config start -> after" byte for byte.

### 4.2 Web (`pnpm --filter @nf-builder/web test`)
- `test/file-actions.test.ts`: "F-313 UX-26: rows list Rename…, Move to…, Delete; `.nf-builder/` rows and the root main.nf show them disabled with the reason; registry folder contents disable Rename and Move".
- `test/tree-keys.test.ts` (extend): "F-313 UX-70: F2 renames, Delete deletes, Shift+F10 and ContextMenu open the menu; letters still type ahead".
- `test/files-store.test.ts` (extend): "F-313: rename, move and remove apply one command each and reveal the result; a refusal returns its message and toasts an error; read-only refuses with no engine call (ADR-0056)".
- `test/move-dialog.test.tsx`: "F-313: the current folder is disabled; a clash shows inline and disables Move".
- `test/canvas-store.test.ts` (extend): "F-313 UX-20: a deleted script's workflow and file tabs close; a moved file's tab follows".

### 4.3 End-to-end (`pnpm test:e2e -- --grep F-313`), `e2e/files-manage.spec.ts`
- "F-313 step 1 UX-16 AR-21 AR-23: rename say_hello's main.nf to hello.nf and move it to modules/greetings: main.nf's include follows, the problems count doesn't rise, and two undos restore every byte": from Hello world; F2 rename, menu Move to…; compare `projectFiles` with `f313-move-module`; undo, undo, compare with the template.
- "F-313 step 2 UX-16 AR-23: delete a file and a folder: rows and tabs go, reload keeps them gone, undo brings them back": open the file in a tab first; Delete key on its row, then menu Delete on a folder: rows and tabs go; Undo twice restores both byte for byte; delete both again and reload: still gone (history is in memory per open, AR-23, so undo is checked before the reload).
- "F-313 ADR-0056: read-only renders no Files view and the store refuses".

### 4.4 Oracle (`pnpm oracle`, CI `oracle`)
- `f313-move-module`: hello-world with `modules/greetings/hello.nf` and `include { SAY_HELLO } from './modules/greetings/hello.nf'`; `lint: {expect: ok, clean: true}`, `run: {expect: ok}` (both checked by the planner on 26.10.7).
- `f313-move-config`: blank template plus `conf/base.config` (`includeConfig 'other.config'`, `process.cpus = 2`) and `conf/other.config`, nextflow.config `includeConfig 'conf/base.config'`; and its after-state with `conf/` moved to `config/`. `lint: {expect: ok, clean: true}`. Sources: docs.seqera.io config page (`includeConfig`), verified by the builder.

## 5. Tasks

Branch `feat/F-313`, after F-318 and F-319 merge. `pnpm format && pnpm check` before each commit.

1. **DeleteFile.** Type, command, label, harness, tests in 4.1. Done: `pnpm --filter @nf-builder/engine test && pnpm check`.
2. **MoveFile extensions.** Config includes, registry refusal, rename label, tests. Done: same, plus `pnpm test:corpus` (edit harness over the corpus).
3. **Oracle cases and goldens.** Done: `pnpm oracle` (local Java) or CI `oracle` green; `pnpm --filter @nf-builder/engine test`.
4. **Actions and keys.** `protectedPathReason`, `file-actions.ts`, `tree-keys.ts`, tests. Done: `pnpm --filter @nf-builder/web test`.
5. **Dialogs, store, panel, toasts.** Done: `pnpm --filter @nf-builder/web test && pnpm test:e2e -- --grep "F-210|F-318"` (with `PW_CHROMIUM_EXECUTABLE`).
6. **End-to-end.** Done: `pnpm test:e2e -- --grep F-313`, `pnpm smoke`.
7. **Records:** ADR, UX-16, AR-21, `features.json` (`passes`, notes), `progress.md`, delete this plan. Done: `pnpm check`.

## 6. Open points

1. **Rename vs move UI.** Recommend two actions, Rename… (name only, F2) and Move to… (folder list), both `MoveFile`. Alternative: one "Rename or move" field taking a path (fewer dialogs, less discoverable).
2. **Root `main.nf`.** It holds the default workflow, whose tab can't close (ADR 0068). Recommend refusing rename, move and delete of the root `main.nf` ("main.nf holds the pipeline's entry workflow."). Alternative: allow and let the default fall to the next entry workflow.
3. **Registry module folders.** Moving one would rewrite `from 'nf-core/x'` to a relative path. Recommend refusing rename and move inside or of a registry folder (delete allowed); F-506 adds the full read-only rule (FI-22). Alternative: allow and keep the rewrite.
4. **Delete confirmation.** Recommend none: delete is one undoable step, and the toast has Undo and says how many files' includes now fail. Alternative: confirm when other files include what is deleted, or for folders.
5. **Drag rows onto folders to move.** Recommend out of scope (pointer-only shortcut for Move to…); a later design-pass item.
6. **Layout positions of deleted workflows.** Recommend whatever the carry does for vanished workflows today (positions dropped, ELK places them after undo, as for undo of CreateProcess), pinned by a test. Alternative: keep sidecar entries so undo restores the layout.
7. **Emptied folders.** Folders are implicit (ADR 0055), so moving or deleting the last file makes the folder vanish. Recommend accept and say so in the ADR. Alternative: write a `.gitkeep` (an extra file the user didn't ask for).

**Decide and record (AGENTS.md):** user-visible spec change (UX-16 clause, AR-21 entry), so a new ADR `Accepted (agent)`; it amends ADR 0055 ("undo of CreateFile is the only deletion") and ADR 0066 (MoveFile scope). No new dependency, no package-boundary change, no stored or exported format change, no workflow edits, no `features.json` change beyond `passes`/notes.

## Settled (orchestrator, 2026-11-28)

Every recommendation in the open points is accepted. Each feature takes the next free ADR number when it lands.
