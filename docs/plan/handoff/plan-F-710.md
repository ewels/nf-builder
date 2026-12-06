# Plan: F-710 fix the bugs found by the design audit

Feature F-710 (added in PR #107): the eight bugs in `docs/design/audit.md` (Bugs). Spec UX-27, UX-40, UX-41, UX-60; ADRs 0102, 0103. Paths are relative to the repo root; web sources under `apps/web/src/`.

## Settled points

1. UX-41 is amended: unnamed `record(...)` and `tuple(...)` outputs are kept as written, like record and tuple inputs.
2. Only unnamed outputs whose value starts with `record(` or `tuple(` are kept; an unnamed `file('x.txt')` stays editable.
3. `.popup-kept code` gets `white-space: pre-wrap` (inputs too), so a multi-line record reads as written.
4. Step 8: the tree selects the active tab's file for every tab with a path, workflow tabs included (main.nf for the entry workflow). Select only, no folder expansion. Update the F-210 keyboard expectation in `e2e/files.spec.ts` accordingly (Tab lands on the selected row).
5. Step 2 coverage: e2e for the popup, New project, Update meta.yml and Delete project; the unit guard covers the markup of the rest.
6. Buttons: `btn btn-ghost btn-sm` for Add take, Add emit and Remove `<name>`; `btn btn-link` for Open nextflow.config.

## 1. Cause and fix per step

**Step 1, directive picker overflow.** `.popup-section` is a `<fieldset>` whose min width defaults to its content's width, so it grows to the longest `.directive-summary` (`white-space: nowrap`). In `popup/popup.css`: `.popup-section { min-width: 0; }`, `.directive-picker .option-label { flex: 1 1 auto; overflow: hidden; }`, `.directive-name { flex: none; }`, `.directive-summary { min-width: 0; }` (plus `overflow: hidden; text-overflow: ellipsis` where needed).

**Step 2, dialogs scroll as a whole.** A modal `<dialog>` is `overflow: auto`, and `.edit-popup`, `.new-project-dialog`, `.migrate-dialog`, `.metro-dialog` add `overflow-y: auto`. New frame in `ui/dialog.css`, keeping today's padding:
- `.dialog { overflow: hidden; }`; `.dialog[open] { display: flex; flex-direction: column; }` (must be `[open]`);
- `.dialog > form { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }`;
- `.dialog > h2, .dialog > form > h2, .dialog-head { flex: none; }`;
- `.dialog-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; margin: 0 calc(-1 * var(--dialog-pad)); padding: 0 var(--dialog-pad); }` (scrollbar at the edge, focus rings not clipped; use the frame's real padding token);
- `.dialog-buttons { flex: none; }`, keeping its full-bleed margins.
Remove `overflow-y: auto` (keep `max-height`) from `.edit-popup` and `.migrate-dialog` (`popup/popup.css`), `.new-project-dialog` (`styles.css`), `.metro-dialog` (`metro/metro.css`).
Markup for every dialog: `[<form>]` `<h2>` or `<div className="dialog-head">`, then `<div className="dialog-body">`, then `<div className="dialog-buttons">`. A dialog-level `role="alert"` or `role="status"` line goes between body and footer; field errors stay in the body.
- `popup/edit-popup.tsx`: `.dialog-head` holds the h2 and the tablist; body holds the registry note and both tabpanels; `.popup-message` and `.popup-discard` after the body; `MigrateDialog` stays outside the form.
- `popup/migrate-dialog.tsx`: body holds the fieldset, `.migrate-diff` and the readers note; `.popup-message` after.
- `project/new-project-dialog.tsx`: body holds name, version, route content, backup summary, projects section; status line, `.dialog-error`, `ImportErrorActions` after.
- `project/project-dialogs.tsx`: Rename and Delete get a body; the Delete error after.
- `config/add-scope-dialog.tsx`: filter input outside the body; `.config-pick-body` also gets `dialog-body`.
- The rest wrap everything between h2 and footer: `config/prompt-dialog.tsx`, `module-spec/update-dialog.tsx`, `palette/include-dialog.tsx`, `metro/regenerate-dialog.tsx`, `metro/add-metro-dialog.tsx`, `files/new-path-dialog.tsx`, `files/add-files-dialog.tsx`, `files/move-dialog.tsx`, `project/export-all-dialog.tsx`, `project/add-docs-dialog.tsx`, `project/export-dialog.tsx`, `canvas/paste-dialog.tsx`, `import/backup-summary.tsx`, `import/import-report-dialog.tsx`. Grep for `<dialog` to catch any other.

**Step 3, record output.** `read-process.ts` turns an unnamed output into an `OutputRow` with empty name and type, and `process-form.tsx` passes `code={() => null}` to the Outputs `RowList`. New `packages/engine/src/form/kept-output.ts`, exported from `packages/engine/src/index.ts`:
```ts
/** The text of an output the form keeps as written: an unnamed `record(...)` or `tuple(...)`; null for a row it edits. */
export function keptOutput(row: OutputRow): string | null
```
Non-null when `row.name === ""`, `row.mode === "expression"` and the value starts with `record(` or `tuple(` (spaces allowed before the parenthesis). `OutputRow` unchanged; `write-rows.ts` already writes an unnamed row's value unchanged. In `popup/process-form.tsx` the Outputs `RowList` takes `code={keptOutput}`, reusing the record input's display (`<code>` with "Kept as written. Edit it in the Code tab.", no Move or Remove). Amend UX-41 in `docs/spec/ux.md`.

**Step 4, Split refit.** Cause unknown; write the e2e test first. Hypotheses in order: (1) something sets `userSet.current = true` during Split (`onMoveStart` with a non-null event), so `useRefitOnResize` skips; (2) xyflow 13's `fitView` is queued until the next `setNodes` and runs on stale dimensions or never; (3) the canvas host remounts with the narrow viewport and the hook ignores the first size report. Files: `canvas/use-refit-on-resize.ts`, `canvas/workflow-canvas.tsx`, `canvas/viewport.ts`. If not found in one try, stop and report.

**Step 5, unstyled buttons.** `details/workflow-summary.tsx`: Add take and Add emit `className="btn btn-ghost btn-sm details-add-port"`; Open nextflow.config `className="btn btn-link"` (drop `config-link`, whose rule loads only with the config chunk). `schema/schema-param-editor.tsx`: `className="btn btn-ghost btn-sm schema-remove"`. `config/scope-card.tsx` keeps `config-link`.

**Step 6, ragged schema rows.** `.select-trigger` is `width: 100%` inside the wrapping `.schema-moves`. `schema/schema.css`: `.schema-moves { flex-wrap: nowrap; flex: none; }`, `.schema-group-select { width: auto; max-width: 12rem; }`; `schema-param-row.tsx` passes `className="schema-group-select"` to the `Select` (check `Select` accepts a class; add one if not).

**Step 7, meta.yml tool fields.** `.spec-tool-field` has no CSS. `module-spec/module-spec.css`: `.spec-tool-field { display: grid; grid-template-columns: 132px minmax(0, 1fr); align-items: center; column-gap: var(--space-3); }`, `.spec-tool-field input { width: 100%; min-width: 0; box-sizing: border-box; }`.

**Step 8, Files highlight.** `selected` in `files/files-store.ts` is set only by tree actions. In the existing `canvas.subscribe`, when `activeTab` changes set `selected` to the tab's path; when the file list loads and `selected` is null, use the active tab's path.

## 2. Tests (write each before its fix)

Unit:
- New `apps/web/test/design-fixes.test.ts` (static guards like `design-forms.test.ts`):
  - `F-710 step 2 QA-10 ADR-0102: every dialog has a dialog-body and a dialog-buttons footer` (per `.tsx`, counts of `dialog-body` and `dialog-buttons` at least the count of `<dialog`);
  - `F-710 step 2 ADR-0102: no dialog's own class makes the whole dialog scroll` (classes beside `dialog` in TSX; no CSS rule for them sets overflow auto or scroll);
  - `F-710 step 2 ADR-0102: dialog.css pins head and footer`;
  - `F-710 step 1 UX-41: popup sections can shrink below their content`.
- `packages/engine/test/form/read-process.test.ts`: `F-710 step 3 UX-41: an unnamed record(...) or tuple(...) output is kept as written; named outputs and file(...) outputs are not` (Samplesheet template FASTQC: text starts `record(` and has a newline).
- `apps/web/test/configure-form.test.tsx`: `F-710 step 3 UX-41: a record output renders as read-only code with no name, type or value field`.
- `apps/web/test/details-pane.test.tsx`: `F-710 step 5 QA-10: Open nextflow.config, Add take and Add emit carry the shared button classes`.
- `apps/web/test/files-store.test.ts`: `F-710 step 8: the tree selection follows the active tab`.

End to end, new `e2e/design-fixes.spec.ts` (Chromium; `--grep F-710` runs them all; no new visual baselines):
- `F-710 step 1 UX-40 UX-41: the directive picker and Directives stay inside the edit popup at <size> in <scheme>`: 1440×900 and 1024×768, light and dark; Samplesheet template, double-click `main.nf#/fastqc`, type "c" in "Add a directive"; `.edit-popup .dialog-body` has `scrollWidth <= clientWidth + 1`; every `.popup-section`, `.directive-picker` and `[role=option]` ends at or before the popup's right edge.
- `F-710 step 2 UX-40 ADR-0102: the edit popup keeps its title, tabs and footer in view while its body scrolls at <size>`: 1440×900 and 1024×700; body overflows; scroll to bottom; heading, tablist, Cancel and Apply fully in view; dialog `scrollTop` 0.
- `F-710 step 2 UX-60 ADR-0102: New project keeps its title and footer in view on the template and import routes at <size>`: template route; import source (Cancel, Review); import review with a small zip (`writeZip`, `chooseZip` from `e2e/zips.ts`).
- `F-710 step 2 ADR-0102: Update meta.yml and Delete project keep their title and footer in view at 1024×700`.
- `F-710 step 3 UX-41: FASTQC's record output shows as read-only text like its record input`; then add directive `cpus`, apply, and the `record(` block is byte-identical in the file.
- `F-710 step 4 UX-27: after Graph, Split, Graph the graph is refitted to the full pane`: Samplesheet template and the f205 fixture, also with the Files panel showing; every node inside the pane (`inside()` from `view-modes.spec.ts`), zoom close to before.
- `F-710 step 5 QA-10: Open nextflow.config, Add take, Add emit and Remove <name> use the shared button classes in <scheme>`: light and dark; fresh page for the entry summary (assert no loaded stylesheet has `.config-link`); ALIGN tab (`openAlignFixture`); `f602-start` with "greeting" expanded; `btn` class, token colours, 24 px for `btn-sm`.
- `F-710 step 6: schema parameter rows keep move arrows and group select on one line at 1440 px`: `f602-start`, wait past "Loading the form…"; each `.schema-row-head` at most 40 px tall.
- `F-710 step 7: meta.yml tool fields have their label beside the field, aligned, values not cut off`: `f604-start`.
- `F-710 step 8: the Files tree highlights the active tab's file`.

Remember: lazy forms show "Loading the form…" first; wait past it. React Flow per-side fit padding numbers are pixels; write "10%".

## 3. Tasks

Each ends with `pnpm check` plus the grep. Export `PW_CHROMIUM_EXECUTABLE` (AGENTS.md) before e2e.
1. Shared dialog frame for every dialog except the edit popup; step 2 guards; New project, meta.yml and Delete e2e. Grep `F-710 step 2`, then `F-709|F-201|F-401|F-402|F-604|F-607|F-202`.
2. Edit popup markup and step 1 CSS; step 1 and popup step 2 tests. Grep `F-710 step (1|2)` and `F-303|F-304|F-305|F-319`.
3. Record output. `pnpm --filter @nf-builder/engine test`; grep `F-710 step 3|F-303|F-305`.
4. Split refit. Grep `F-710 step 4|F-208|F-319|F-709`.
5. Button classes. Grep `F-710 step 5|F-307|F-206`.
6. Schema rows. Grep `F-710 step 6|F-602`.
7. meta.yml tool fields. Grep `F-710 step 7|F-604`.
8. Files highlight, including the F-210 keyboard expectation. Grep `F-710 step 8|F-210|F-605`.

## 4. Baselines that will move

`design-popup-*`, `design-new-project-*`, `design-schema-*`, `design-meta-yml-*` (e2e/design-forms.spec.ts), probably `files-view-registry-error`; maybe `design-dialog-delete-*`, `markdown-preview`. These come from CI only.
