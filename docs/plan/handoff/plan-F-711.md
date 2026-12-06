# Plan: F-711 edit popup to the Popup artboard

Builds on F-710 (merged; shared dialog frame `.dialog-head`/`.dialog-body`/`.dialog-buttons` in `edit-popup.tsx`, `keptOutput` for record outputs, directive picker overflow fix). Reference: `docs/design/artboards/Popup.dc.html.txt`, `Popup-light.png`, `Popup-dark.png`; `docs/design/components.css`; ADR 0103. Web paths under `apps/web/src/`.

## 1. Files

Engine:
- `packages/engine/src/form/form-command.ts`: `export function formHeading(at: FormAddress, kind: DeclarationForm["kind"]): { name: string; path: string; kindWord: string; letter: string; tone: "process"|"workflow"|"param"|"factory"|"operator"|"output"|"code" }`. kindWord: "typed process", "legacy process", "workflow", "params block", "output block", "channel factory", "operator chain", "record", "function", "include". Export from `index.ts`; `formTitle` stays.

UI:
- `shell/icons.tsx`: `plus` glyph (`M8 3v10M3 8h10`) and `GripIcon()` (artboard path, stroke 2.5).
- `ui/value-mode-field.tsx`: labels `{string:"String", file:"File", files:"Files", expression:"Expr"}`; segmented control before the input, input `flex:1`; optional `control?: FormRowControl` (input takes `control.id`, `control.describedBy` joined with the hint, `control.invalid`; field does not render its own problem when set).

Popup:
- New `popup/section-head.tsx`: `SectionHead({ id, title, addLabel?, onAdd?, addRef? })` → `<div className="popup-section-head"><h3 id>…</h3><button className="btn btn-ghost btn-sm popup-add">{plus}{addLabel}</button></div>`; sections become `<section className="popup-section" aria-labelledby={id}>`.
- `popup/form-fields.tsx`: `text()` gets `extra.inline?: true` (keeps `aria-label` and `data-field`, drops the visible label span); new `movedTo<T>(rows, from, to): T[]`.
- `popup/row-list.tsx`: new props `section: string` (data-field prefix), `head?: ReactNode` (column header row), `description?: (row, i) => ReactNode`. Row: `<li className="popup-row decl-row" role="group" aria-labelledby={name field id}>`, grip (only with `onMove`), cells, then `IconButton label={"Remove " + name} tooltip={"Remove " + noun + " " + name}` with the close icon. Unnamed rows: name falls back to `${noun} ${i+1}`. Keep the `li` and `popup-row` class (`e2e/popup.ts` uses `ancestor::li`, `workflow-form.test.tsx:75` uses `.popup-row`). Add moves to the head; text Move buttons removed. Reordering: native HTML5 drag on the grip (as `schema/schema-param-row.tsx`, no dependency); Alt+ArrowUp/Down on the `li` (ignored when the target is a textarea or `[role=combobox]`); `onMove(from, to)` (signature changes from `(i, by)`), called once per move; focus returns to the same `data-field` part at the new index; announce "Moved input sample to position 2 of 3" in `<div className="visually-hidden" aria-live="polite">` (not `role=status`: `popup.spec.ts` uses `dialog.getByRole("status")` strictly).
- `popup/process-form.tsx`: Name and Description as `FormRow`s in an untitled section. Inputs: header row "Name, Type"; per row grip, name and type (mono, inline), ×; description row spanning name and type, with Nullable on it. Outputs: grip, name (140 px), `ValueModeField` (String, File, Files, Expr), ×; second row with output type and description. Kept record output as F-710 left it. Stage and Topics: one `.form-row` grid per row (key field mono in the 132 px column, control, ×). Wrap the form in one unbordered `<fieldset className="popup-form" disabled={disabled}>` (border 0, padding 0, min-width 0).
- `popup/process-sections.tsx`: `DirectivesSection` one `FormRow` per directive with `label={<code>{name}</code>}` (mono, 500); control: for `label` an editable `Combobox` (see decisions), otherwise `ValueModeField control={c}` with String and Expr; error through `FormRow error`; action × "Remove <name>". "Add directive" in the head toggles an inline `DirectivePicker` under the head; picking adds, closes the picker and focuses the new value; Escape on non-empty clears it (as today), on empty closes the picker (`stopPropagation`) and focuses "Add directive". `ScriptSections`: Script as a `FormRow` "Script" with the textarea; Stub its own section with "Add stub" in the head and × "Remove stub".
- `popup/directive-picker.tsx`: no visible label (combobox keeps `aria-label="Add a directive"`); new prop `onClose()`; autofocus on mount.
- `popup/legacy-process-form.tsx`, `popup/qualifier-row.tsx`: same `RowList` and `SectionHead`; header row "Qualifier, Value, Options"; inline fields; component Remove as `IconButton` keeping the name "Remove component 1 of input 1"; "Add component to …" a ghost + button; output emit, optional and topic on a second row with small mono inline labels `emit:`, `topic:`.
- New `popup/docs-form.tsx`: `DocsForm({ draft, fields, onChange, disabled })` for typed and legacy processes: Description `FormRow` with a textarea, then Inputs and Outputs sections with one `FormRow` per row (label: the name in mono; control `text(section, i, "description", …, {inline:true})`). Edits the same draft fields as Configure; doc comments already written by F-311 `form/doc.ts` (`@param`, `@return`, LA-50 to LA-52). Legacy: inputs with non-empty `legacyInputName`, and outputs.
- `popup/popup-store.ts`: `Section = "configure" | "code" | "docs"`; "docs" takes the non-code branch of `showSection`.
- `popup/edit-popup.tsx`: head holds the kind tile `<span className={"popup-kind kind-"+tone} aria-hidden>{letter}</span>`; `<h2 className="mono"><span className="visually-hidden">Edit process </span>{name}</h2>` (prefix from `formTitle`, so the accessible name and `/^Edit process /` locators stay); `<div className="hint">{path} · {kindWord}</div>`; close `IconButton label="Close" shortcut="Escape"` on the `onCancel` path. Tabs styled `.subtab`: Configure, Code, Docs (processes only); arrow keys cycle; Docs `aria-disabled` while code is blocked. Configure unmounts while Docs shows (avoid duplicate data-fields). Footer: `<span className="dialog-hint">Changes apply as one undo step</span>`, then Migrate?, Cancel, Apply.
- `popup/popup.css`, `ui/dialog.css` (`.dialog-hint{margin-right:auto}`, the × close in the head — F-711 owns these, F-712 reuses): `.decl-row`, `.grip`, `.popup-section-head` (h3 15 px/600), `.popup-kind` (32 px tile, `--kind-bg`/`--kind-fg`), `.subtab` from `docs/design/components.css`. Remove fieldset borders and legend styles.
- `docs/spec/ux.md`: amend UX-40 (three tabs) and UX-41 (mode names String, File, Files, Expr; row layout).

## 2. Tests (write first)

Unit:
- `apps/web/test/value-mode-field.test.tsx`: F-318 cases to "String" and "Expr" (same assertions); new `F-711 step 4 UX-41: modes read String, File, Files, Expr for outputs and String, Expr for directives; the segmented control precedes the input`.
- `apps/web/test/configure-form.test.tsx`: F-303 legends test → h3 heads `[Inputs, Stage, Outputs, Topics, Directives, Script, Stub]`, Name and Description as `.form-row` labels; disabled → `fieldset.popup-form[disabled]`; "Remove input name" → "Remove name"; "Move input name down" → Alt+ArrowDown. New: `F-711 step 2 UX-41: Add buttons sit in section heads`; `F-711 step 3 UX-41: one Name/Type header, no visible per-row labels, × named Remove <name>`; `F-711 step 5: directive rows are form rows with a mono label, an inline error and ×`; `F-711 step 6 QA-11: Alt+Up/Down move a row once, keep focus and announce it`; `F-711 step 6: a drop moves a row with one onChange`.
- `apps/web/test/legacy-process-form.test.tsx`: legends → h3; new `F-711 step 7 UX-41: the legacy form uses the same rows, icon buttons and section heads`.
- `apps/web/test/workflow-form.test.tsx`, `block-forms.test.tsx`: Remove <name> and Alt+ArrowDown.
- New `apps/web/test/docs-form.test.tsx`: `F-711 step 7 UX-46 LA-50: the Docs tab edits the process, input and output descriptions in the draft`.
- `apps/web/test/directive-picker.test.tsx`: `F-711 step 5: Escape on empty closes the picker`.
- `apps/web/test/popup-store.test.ts`: `F-711 step 7 UX-44: showSection("docs") parses edited code like Configure`.
- `packages/engine/test/form/form-command.test.ts`: `F-711 step 1: formHeading gives name, path and "typed process"`.

End to end, new `e2e/popup-design.spec.ts` (Chromium, 1440×900):
- `F-711 step 1 UX-40 ADR-0103 in <scheme>`: kind tile, mono name, path "· typed process", × closes and focus returns, three tabs, the hint, head/tabs/footer in view after scrolling the body.
- `F-711 step 2`: sections unbordered with h3; Add buttons transparent in the accent colour; form-row labels 132 px.
- `F-711 step 3`, `step 4`, `step 5`: as above, plus no text "Move" button in the dialog.
- `F-711 step 5 UX-41`: Add directive opens the picker inside the popup at 1440 and 1024; Escape twice leaves the popup open.
- `F-711 step 6 UX-44 QA-11`: drag the grip (`dragTo`), Alt+ArrowUp, Apply; file order changes; one Undo restores; live region text checked.
- `F-711 step 7 UX-46 LA-50`: Docs edits written as `@param`/`@return`; the legacy popup has the same rows.
- `F-711 step 8 @visual: the edit popup in light and dark`: ONE test with a `baseline` collector copied from `e2e/design-forms.spec.ts` (collects every mismatch in one run). Baselines `popup-typed-{scheme}`, `popup-directives-{scheme}` (`.dialog-body` scrolled so Directives is at top), `popup-picker-{scheme}`, `popup-legacy-{scheme}`. Wait for the popup and first field visible.

Existing e2e that change (same behaviour, new control): `e2e/popup.ts` `addDirective` clicks "Add directive" first (also `popup.spec.ts`, `popup-legacy.spec.ts`, `shared-controls.spec.ts` Escape test, F-710 step 1 test); `chooseSegment(…, "Expression")` → `"Expr"` (`popup.spec.ts`, `popup-kinds.spec.ts`, `schema-builder.spec.ts`); "Remove take index" → "Remove index" (`workflow-configure.spec.ts`), "Remove param greeting" → "Remove greeting" (`popup-kinds.spec.ts`), "Remove entry Kind"/"Remove entry Sample" → "Remove Kind"/"Remove Sample" (`declaration-forms.spec.ts`); `design-forms.spec.ts` `.popup-section` 6 px radius assertion → "no border, h3 head" (ADR 0103). Baselines that move (CI only): `design-popup-*`, F-710 popup ones.

## 3. Tasks (each: `pnpm check`, then the grep)

1. `formHeading` and icons. `pnpm --filter @nf-builder/engine test`.
2. Value-mode labels and layout, renamed tests. Grep `F-318|F-711 step 4|F-707|F-602`.
3. `SectionHead`, `RowList` rewrite (grip, ×, header and description rows, inline labels) and all row forms' renames. Grep `F-711 step (2|3)|F-303|F-305|F-316|F-323`.
4. Reordering. Grep `F-711 step 6|F-303|F-316`.
5. Directive rows, picker toggle, `label` combobox. Grep `F-711 step 5|F-303|F-707|F-710`.
6. Head, tabs, footer hint, close and the Docs tab. Grep `F-711 step (1|7)|F-304|F-311|F-312`.
7. Legacy form. Grep `F-711 step 7|F-306|F-322`.
8. Spec amendments, optional TRIMGALORE-like oracle fixture, the @visual test. Grep `F-711`, then `F-303|F-306|F-707|F-709|F-710`.
## Settled open points (main session)

1. `label` control: an editable `Combobox` (looks like the artboard's select) suggesting labels used by the project's processes, `withLabel:` selectors (`engine/src/config/selectors.ts`) and the current value; free text allowed.
2. Outputs: a second row with type and description. Inputs: Nullable sits on the description row.
3. Legacy rows: small mono inline labels `emit:` and `topic:` (and `optional`).
4. `RowList` changes apply to every form that uses it (workflow, params, record, function, include, chain, factory, output block), with their Remove names.
5. "One undo step each": one draft change per move; Apply makes one history step.
6. Docs tab: typed and legacy processes only (the step names processes).
7. F-711 owns `.dialog-hint` and the × close in `ui/dialog.css`; F-712 reuses them.
8. Visual fixture: add an oracle case modelled on the artboard's TRIMGALORE (label, container, tag) for the @visual popup baselines, if `pnpm oracle` can run (Java 17+); otherwise use the Samplesheet template's FASTQC.
