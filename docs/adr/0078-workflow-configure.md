# 0078. Configure workflows in the edit popup, remove and rename takes and emits with their call sites, and address every form

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

UX-51 asks for removing and renaming takes and emits to update every call site, but F-307 added only `AddTake` and `AddEmit` (ADR 0068), and `DeleteNodes` refuses take and emit pills. The edit popup (ADR 0066, 0069) works for typed processes only, and every part of it (the store, `popupTarget`, `ReplaceDeclaration`, the service calls) is keyed by `{path, name}`. F-305 and F-306 add forms for params, outputs, records, functions, includes, chains, factories and legacy processes, so the addressing has to grow once, not per kind. Checked on Nextflow 26.10.7 (oracle cases `f316-start`, `f316-rename-emit`, `f316-remove-emit`, and the scratch trees in `docs/plan/handoff/plan-F-305-F-306-F-316.md`): removing a take and its arguments lints clean and stub-runs; a typed caller of a workflow with two emits reads `SORT(reads).sorted`; with one emit left the call result is the value, so `SORT(reads)` is read directly; a legacy caller reads `SORT.out.sorted` or `SORT.out` either way; a typed caller reading a legacy single-emit workflow by name passes lint and fails the run (`docs/research/upstream-bugs.md` 34).

## Decision

- **`FormAddress`** says what a form edits: a declaration `{path, name}`, the params block, the output block, an include or a workflow statement. Only declarations have forms now. `EngineApi.formAt(at)` reads any form; `declarationForm(path, workflow, node)` stays and goes through `popupTarget`. `DeclarationFormResult.at` replaces `.target`; `DeclarationCode` and `declarationText` take `at`. The popup store opens by address, with the node optional (it is only for selecting and returning focus), so a workflow's summary can open it.
- **`PopupTarget`** is `form`, `workflow` or `unavailable`, each with the address and a title ("Edit process X", "Edit workflow X"). A workflow call still opens its tab on double-click and Enter (ADR 0068); the details header's Edit and the context menu's Edit open the form, and the workflow summary of a named workflow has "Edit workflow…". Read-only offers none (ADR 0056).
- **`ReplaceDeclaration {at, text}`** takes an address, so the Code tab works for every kind (amends UX-43 and ADR 0069). It parses the text as one declaration of the same kind and style under the file's flags. Only typed processes and named workflows have a Code tab so far.
- **`WorkflowForm`** (`takes`, `emits`, `typed`, `description`, `docKept`): a take row is `name`, `type` (empty when legacy) and `description`; an emit row adds a read-only `value` (it is connected on the canvas); an emit the form can't model (an expression with no name) is a code row that stays and can't be removed there. `UpdateDeclaration` applies it:
  - removing or moving a take drops or moves the argument at every call site, in every file, in the same patch set (AR-23); a new take is left unfed and goes after the existing ones (ADR 0068); a piped call refuses; a removed take that the body still reads refuses ("`index` is still used in ALIGN. Disconnect its uses first.");
  - renaming a take renames its reads in the body, shadowing respected;
  - renaming an emit renames its reads at every call site: `x.e`, `W(...).e`, `W.out.e` and `W(...).out.e`; with one emit, only the legacy `.out.e` reads follow, because typed code reads a sole output without its name;
  - removing an emit refuses when a caller reads it by name, naming the file; when one is left, typed readers `x.<kept>` become `x` and a legacy `W.out.<kept>` stays, since both are valid; removing the last emit refuses when a caller uses the result, or when `take:` would have nothing after it;
  - a second emit is refused while the workflow has exactly one, and the name `log` is refused (ADR 0068);
  - `@param` and `@return` tags follow renames and removals and descriptions write tags (ADR 0072, LA-52, UX-46); nf-docs ignores takes and emits (ewels/nf-docs#17), so the docs oracle leaves them out.
- **`RemoveTake {target, name}` and `RemoveEmit {target, name}`** are thin commands that build the workflow's form minus that row and run the same code, so Delete on a take or emit pill (alone) is one undo step with the same refusals. `DeleteNodes` still refuses a pill among other nodes, with a message that says to delete it on its own. There are no `RenameTake` or `RenameEmit` commands: rename happens only in the popup, as one `UpdateDeclaration` group. Labels: "Edit workflow X", "Remove take N from WF", "Remove emit N from WF".
- **Renaming a workflow** in the popup moves `subworkflows/local/<lower name>/` by the two conditions of LA-12 (the file is that folder's `main.nf`, the workflow is alone in it, the new folder is free), as for a process (ADR 0066).
- **Call-site reads are rewritten in the caller's AST** and reprinted with the argument changes, not as separate text edits, so one item gets one edit. `processCalls` is `declarationCalls`, and covers workflows.
- **Layout:** `carryHints` marks the pill a `RemoveTake` or `RemoveEmit` removed as deleted; a renamed pill is matched by kind (ADR 0052).

## Consequences

AR-21 gains `RemoveTake` and `RemoveEmit`; UX-51 is met; UX-32 and UX-41 cover named workflows; UX-43 and ADR 0069 are amended for the address. F-306 and F-305 add their kinds to `DeclarationForm` and `FormAddress`. The reprint of a caller item formats it as `nextflow lint -format` does (ADR 0032), so an entry workflow's explicit `main:` goes when it is the only section; the oracle trees `f307-workflow-tabs`, `f307-add-take` and `f307-add-emit` no longer write it, so that the removal gives `f307-workflow-tabs` byte for byte. No new dependency, package boundary, stored or exported format. Checked by `packages/engine/test/edit/update-workflow.test.ts`, `take-emit.test.ts`, `call-sites.test.ts`, `oracle-goldens.test.ts`, `form/read-workflow.test.ts`, `form/popup-target.test.ts`, `layout/carry.test.ts`, the property harness, `apps/web/test/workflow-form.test.tsx`, `edit-workflow.test.ts`, `popup-store.test.ts` and `details-pane.test.tsx`, and `e2e/workflow-configure.spec.ts`.

## Alternatives

- `RenameTake` and `RenameEmit` commands: a second code path for what the popup's group already does.
- Rewrite call-site reads as text edits at the property ranges: byte-minimal, but they overlap the reprint of the same item when arguments change too.
- Refuse removing an emit while it has any reader, even with one emit left: simpler, but a valid rewrite exists.
- Rewrite legacy `W.out.<kept>` to `W` too: it is valid as written (checked), so there is nothing to fix.
