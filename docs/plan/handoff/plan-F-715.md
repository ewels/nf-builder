# Plan: F-715 schema builder (Schema artboard) and config form on form rows

**Depends on:** F-711, which is merged (#111). From it, reuse `ui/form-row.tsx`, `GripIcon` and `GlyphIcon "plus"` in `shell/icons.tsx`, the `popup-add` look, and `ui/value-mode-field.tsx`.

**References:**
- `docs/design/artboards/Schema.dc.html.txt`, `Schema-light.png`, `Schema-dark.png`
- `docs/design/components.css` (`.card`, `.grip`, `.form-row`, `.seg`, `.badge-*`, `.select-trigger`, `.input-readonly`)
- `docs/design/README.md`, sections "Schema builder" and "Form row"
- `docs/design/audit.md`: Schema builder (lines 162-177) and Component spec (config form, line 262)
- ADR 0103: More menus are in; the filter, and the samplesheet grid role (from ADR 0102), stay out
- ADR 0096: samplesheet `meta` is "kept but not modelled"
- Spec FI-01, FI-02, FI-10, FI-12, FI-13

Web paths below are under `/home/user/nf-builder/apps/web/src/`. F-715 takes **ADR 0109** (0106 is F-713's, 0107 F-712's, 0108 F-714's).

## 0. Overlap and start

**F-713** (in `/home/user/wt-f713`, about 11 commits, nearly done) overlaps in four places:
- **Header strip.** F-713 adds `views/panel-bar.tsx`. Outside Graph mode it is a solid 40 px bar, and for a schema tab it renders only the view-mode toggle. The artboard's header strip (mono path, "Valid 2020-12" badge, Form/Split/Code) is that bar with a left slot. So step 1's strip has to extend F-713's `PanelBar`, not live in `schema/`.
- **More menus.** They use `ui/context-menu.tsx` `MenuAction`. Main already has `disabled` and `removes`. The spec's "danger item last", separators and icons need F-713's `danger`, `group` and `icon`. **Yes, the More menus need F-713's MenuAction support.**
- **Pencil icon.** F-713's `ui/action-icons.tsx` already has `edit`; F-715 only adds `more` there.
- **Details pane (step 4).** It should reuse F-713's `details.css` classes (`details-dl`, `details-subtitle`, the kind tile), which F-713 rewrites.

F-713 also changes `e2e/design-forms.spec.ts` (another region) and regenerates the `config-*` baselines. Both features moving `config-form-chromium-linux.png` would be a binary conflict.

**F-712** (in `/home/user/wt-f712`) changes `config/add-scope-dialog.tsx`, `config/prompt-dialog.tsx` and `ui/dialog.css`. F-715 doesn't touch these: it only changes the buttons that open them. F-712 may also edit `e2e/design-forms.spec.ts` (the dialog tests, another region). The risk is low.

**Can F-715 start now?** Yes, branched from main:
- Tasks 1 to 6 run in parallel now. They touch only `packages/engine/src/schema/*`, `packages/lang-core/src/schema-form.ts`, `schema/*`, `config/scope-card.tsx`, `config/option-row.tsx`, `config/config-editor.tsx`, `config/config.css`, plus small additions to `ui/form-row.tsx`, `ui/button.css`, `shell/icons.tsx` and the new `ui/add-button.tsx`.
- Tasks 7 to 10 (More menu styling, header strip, details pane, axe and @visual) start after F-713 merges and F-715 is rebased on main.

If F-713 merges within the day, waiting for it before task 1 is just as good.

## Code findings that shape the plan

1. **The mode follows the file, not a toggle.** `SchemaView.mode` is fixed by the file (`schemaKindOf`): `nextflow_schema.json` is params, a linked sheet is rows. So the Parameters / Samplesheet rows control can only move between the two files (open point 1).
2. **The Meta column has no data.** `SamplesheetColumn` has no `meta`; ADR 0096 leaves it unmodelled. The writer (`engine/src/schema/write.ts`) works from a list of keys, so a read-only `meta` in the *view* is never written.
3. **Fields the artboard leaves out.** The artboard's expanded row shows Type, Description, Pattern, Schema and Flags. FI-10 also requires default, help text, enum and format. Rows mode also has Error message and File must exist (ADR 0096). Name is needed for rename (FI-11). The form keeps all of these as form rows (open point 3).
4. **Ready signals will break.** `e2e/design.ts` `openSchemaForm` waits for `schema.locator("input").first()`. With group heads as text and Add parameter as a button, a collapsed form has no input, so the helper must wait past "Loading the form…" and then for `[data-param]`. `a11y.ts` `waitForForm` waits for `input, textarea, button` and still works; also add the explicit "Loading the form…" wait there.
5. **Errors are announced as alerts.** `CommitField` errors are `role="alert"` (`schema-pane.test.tsx:227,510`). `FormRow`'s error has no role, so `FormRow` needs a small additive prop.
6. **Styles can't live in the lazy chunk.** `schema.css` loads only with the lazy editor chunk (the audit's `.config-link` bug). Details-pane styles for the schema file must go in `details/details.css`; reuse F-713's classes rather than adding new ones.
7. **Pending rows are matched under the card body.** `config/scope-card.tsx` `Rows` filters pending rows by card. The e2e `addOption` helper finds `:scope > .config-card-body > .config-add`. Moving Add option into the head moves that locator.
8. **The Pattern hint may claim too much.** The artboard says "Checked with the JSON Schema 2020-12 rules". The precompiled validator may not check that `pattern` compiles. Verify before using that copy (open point 9).
9. **`hasText` on card titles.** The `.config-card-toggle` text is matched with `^scope$` in `e2e/config.ts`, so the chevron must be an svg with no text.

## 1. Files

### Engine and lang-core

**`packages/lang-core/src/schema-form.ts`**
- `SchemaView` gains:
  - `readonly usedBy: readonly string[]`. Params mode: the entry script (`entryPath`, as `diagnose.ts:119`). Rows mode: `["nextflow_schema.json"]` when linked, else `[]`.
  - `readonly meta: Readonly<Record<string, readonly string[]>>`. Rows mode: each column's nf-schema `meta` names. `{}` in params mode.
- This is a worker-protocol type only; nothing persisted changes.

**`packages/engine/src/schema/samplesheet-document.ts`**
- `columnMeta(node): readonly string[]` reads `meta` as a string or an array of strings. Anything else gives `[]`.
- `SamplesheetDocument` gains `meta: Record<string, string[]>`.

**`packages/engine/src/schema/view.ts`**
- `schemaView` and `samplesheetView` take `usedBy` and set `usedBy` and `meta`.
- `service/service.ts` `schemaView` passes `[entryPath]`, or `[SCHEMA_PATH]` for a linked sheet.

**New `packages/engine/src/schema/summary.ts`**, exported from `index.ts`:
```ts
export interface SchemaSummary {
  readonly kind: "params" | "rows";
  readonly title: "Pipeline parameter schema" | "Samplesheet schema";
  readonly groups: number;            // params: form.groups.length; rows: 0
  readonly entries: number;           // params or columns, ungrouped included
  readonly required: number;
  readonly usedBy: readonly string[];
}
export function schemaSummary(view: SchemaView): SchemaSummary | null; // null when form and rows are both null

export interface SchemaStatus { readonly tone: "success" | "warning" | "danger"; readonly text: string }
export function schemaStatus(view: SchemaView): SchemaStatus;
// "Valid 2020-12" | "Draft-07" (warning, FI-12) | "<n> error(s)" | "Invalid JSON" | "Not an object" | "Not an array" | "No schema file"

export interface SchemaSwitch { readonly params: string | null; readonly rows: string | null }
export function schemaSwitch(view: SchemaView, path: string): SchemaSwitch;
// params mode: { params: path, rows: first samplesheets value in form order or null }
// rows mode:   { params: "nextflow_schema.json" (null if unlinked), rows: path }
```

### Shared UI (additive)

- **`ui/form-row.tsx`:** new `announce?: boolean` prop. When set, the error `div` gets `role="alert"`.
- **New `ui/add-button.tsx`:**
  ```ts
  AddButton({ label, onClick, disabled?, ref?, className? })
  // renders <button className="btn btn-ghost btn-sm btn-add"><GlyphIcon name="plus"/>{label}</button>
  ```
  `ui/button.css` gets `.btn-add { color: var(--accent) }`, with hover from the ghost button. Popup keeps `popup-add`; migrating it is out of scope.
- **`shell/icons.tsx`:** `MoreIcon()`, three dots (`M3 8h.01M8 8h.01M13 8h.01`) at stroke 2.5 like `GripIcon`. F-713 doesn't touch this file. Alternatively add `more` to `ui/action-icons.tsx` after the rebase.
- **New `ui/menu-button.tsx`** (after F-713):
  ```ts
  MenuButton({ label, icon, items: readonly MenuAction[], menuLabel, size?: "sm"|"md", fallbackFocus? })
  ```
  It is an `IconButton` with `aria-haspopup="menu"` and `aria-expanded`, opening `ContextMenu` at the button's bottom-left, the pattern of F-713's `shell/theme-control.tsx`.

### Schema (`schema/`)

**`schema-editor.tsx`**
- A toolbar row: `<Segmented aria-label="Schema" options={[Parameters, Samplesheet rows]} value={view.mode}>`.
  - Choosing the other value calls `onOpenSheet(target)` from `schemaSwitch`.
  - A null target makes the option `disabled`.
- Then a spacer, then `AddGroup` (params mode only).
- **`AddGroup`** becomes a `btn btn-secondary` "Add group" with a plus.
  - Clicking reveals an inline form (input `aria-label="New group title"`, Add, Cancel), focused.
  - Enter adds; Escape or Cancel closes and returns focus to Add group.
- Offers (`SchemaOffers`), the notice and the rows-mode link line stay, under the toolbar.
- Rows mode renders `ColumnsTable` instead of `ColumnsCard`.

**`schema-group-card.tsx`**
- `SchemaGroupCard`: `<section className="schema-group card">` with a head `.schema-group-head` (`--surface-2`, border-bottom) holding:
  - a grip (`GripIcon`, `draggable`, `data-group-handle`);
  - `<div><h3>{title}</h3><p className="hint">{description}</p></div>`;
  - `IconButton size="sm" label={"Edit group " + title}` with the pencil, `aria-expanded`;
  - `MenuButton label={"More for group " + title}`.
- The pencil toggles a `.schema-group-edit` panel under the head with `CommitField` rows Title and Description. They keep the accessible names "Group title" and "Group description" through `aria-label`, or the visible labels become "Title" and "Description" (open point 6).
- Group menu: Move up, Move down, then Remove group (`danger`, `removes`). Remove group is disabled with "Move or remove its parameters first." when the group isn't empty. Move up and Move down at the ends are disabled with "Already first" or "Already last".
- **`AddParam`** becomes `AddButton "Add parameter"` (or "Add column"), which reveals the inline name form (input `aria-label="New parameter name"` or `"New column name"`, Add, Cancel). Its validation messages stay, through `role="alert"`.
- `Rows` keeps `ul.schema-rows` as the drop target.
- `UngroupedCard` has the same card head with no grip, edit or More.

**`schema-param-row.tsx`** (params mode)
- `<li className="schema-row" data-param>` holds `.schema-row-head`, a fixed grid `20px 20px 200px 110px minmax(0,1fr) 70px 32px`:
  - grip (`span.schema-handle[data-handle]` with `GripIcon`, editable only);
  - chevron `IconButton size="sm" className="schema-row-toggle" label={"Details of " + name}` with `aria-expanded`, keeping today's select-or-toggle behaviour;
  - mono 600 name, with `<span className="req" aria-hidden>*</span><span className="visually-hidden"> (required)</span>`;
  - `badge badge-neutral` type, plus `badge` "hidden" when hidden;
  - description, muted with an ellipsis;
  - default, as a mono hint;
  - `MenuButton label={"More for " + name}`.
- Diagnostic badges sit after the name in the name cell (open point 7).
- The row has `data-selected` and gets the `--accent-subtle` background when open.
- Param menu: Move up, Move down, one "Move to <title>" per other home (including "Ungrouped parameters"), then Remove (`danger`, `removes`, `fallbackFocus` to the next row's More or the group's Add parameter). The "Move <name> to group" `Select` is deleted.
- The "Samplesheet schema: … Open" span moves into the editor's Schema row.

**New `schema-columns-table.tsx`** (rows mode):
```ts
ColumnsTable({ ctx }: { ctx: SchemaCtx }): JSX.Element
```
- A `<section className="schema-group card" data-group="columns" aria-label="Columns">` containing a `<table className="schema-columns">`. Columns: an unlabelled grip, Column, Type, Format, Meta, Required, and a "visually-hidden Actions" header.
- One `<tbody data-param={name}>` per column (several `tbody`s are valid HTML). It holds the main `<tr>`:
  - grip;
  - name cell with the chevron `schema-row-toggle` and mono name;
  - type badge;
  - Format: the format, or `enum: a, b` when there is an enum;
  - Meta: `meta.<n>` joined with ", ", mono subtle, read-only;
  - Required: "Yes" or "No";
  - `MenuButton "More for <name>"` with Move up, Move down, Remove.
- When the column is open, a second `<tr><td colSpan>` holds `SchemaParamEditor`.
- Footer: `AddParam` ("Add column").
- No `role="grid"` (ADR 0103 keeps it out).
- `ctx` gains `meta: Record<string, readonly string[]>`, set from `view.meta`.

**`schema-param-editor.tsx`**
- Every field becomes a `FormRow`, inside `<div role="group" aria-label={"Edit " + name} className="schema-editor-fields">`. The order:
  1. Name
  2. Type (`Select`)
  3. Format (`Select`, string only)
  4. Default (`Select` for boolean, else text)
  5. Description
  6. Help text (params) or Error message (rows)
  7. Allowed values (textarea, with its hint)
  8. Pattern, mono, with `help` (open point 9)
  9. Schema, params mode and only when `ctx.samplesheets[name]` is set: a read-only mono input (`.input-readonly`) plus a `btn btn-secondary btn-sm` "Edit samplesheet" that calls `ctx.onOpenSheet`
  10. Flags: one row, `<span className="label">Flags</span>` with Required and Hidden checkboxes (or Required and File must exist) side by side
- The Remove text button goes; Remove is in More.
- Field labels stay the same ("Type", "Format", "Required", "Hidden", …), so `getByLabel` locators hold.

**`commit-field.tsx`**: renders through `FormRow` (`label`, `help={hint}`, `error={message}`, `announce`), with `control.id` and `control.describedBy` on the input or textarea. The prop API is unchanged.

**`schema-ctx.ts`**: adds `meta`. The biome-ignore comments say "the More menu is the keyboard path".

**`schema.css`**:
- Cards follow `.card`: `--radius-2`, a `--surface-2` head, a `--border` edge, 6 px radius.
- The fixed row grid, `.schema-columns` table styles, `.schema-row .req { color: var(--danger) }`, the `.schema-group-edit` panel and the expanded editor box (`margin: 0 8px 8px 56px`, bordered, `--surface`).
- `.schema-pane` gets `background: var(--bg)` and padding `16px 20px`.
- Delete the `▸`/`▾` `::before` rules and `.schema-moves`.

### Header strip (after F-713): `views/panel-bar.tsx`, `views/views.css`

- For non-workflow tabs, `PanelBar` renders `<span className="panel-bar-path mono">{tab.path}</span>`, then `badge`, before the toggle.
- New prop or hook `usePanelBadge(tab): SchemaStatus | null`. For `tab.kind === "schema"` it reads `useSchema(s => s.tabs[path]?.view)` and returns `schemaStatus(view)`. It renders `<span className={"badge badge-" + tone}>{text}</span>`.
- Generic, so F-716 can add the meta.yml and metro badges.

### Details (after F-713)

- **New `details/schema-details.tsx`:**
  - `SchemaDetailsView({ path, summary }: { path: string; summary: SchemaSummary | null })`: mono name, `.details-subtitle` title, then `<dl className="details-dl">`. Params: Groups, Parameters ("5, 2 required"), Used by (mono, one per line). Rows: Columns ("4, 2 required"), Used by.
  - `SchemaDetails({ path })` reads the schema store.
- **`details/details-pane.tsx`:** `if (file?.kind === "schema") return <SchemaDetails path={file.path}/>`, before the `DetailsBody` fallthrough.

### Config (`config/`)

- **`scope-card.tsx`**
  - `Card` head becomes `<div className="config-card-head">`, holding:
    - `<h3 className="config-card-title">` with the `config-card-toggle` button (a `ChevronIcon` svg, then the title text);
    - the flag and summary;
    - at the right, the card's add buttons as `AddButton`s with class `config-add`. Labels keep their ellipsis: "Add option…", "Add parameter…", "Add selector…", "Add profile…", "Add plugin…", "Add scope…" (profile).
  - The `actions` prop moves add buttons out of `children` into the head.
  - Collapsing stays (FI-01).
  - Plugin rows become `FormRow`s with an `IconButton size="sm"` × labelled `"Remove plugin " + id`.
- **`option-row.tsx`**
  - `RowShell` becomes `<li className="config-row" data-option data-selected>` wrapping `FormRow`:
    - label `<code>{label}</code>` (mono, wraps with `overflow-wrap:anywhere`);
    - `help={note}` when non-empty;
    - `action` = × `IconButton size="sm"` labelled `"Remove " + option.join(".")`, tooltip the same.
  - `ValueField` takes `control.id`, `control.labelId` and `control.describedBy`.
  - Pending rows: × `"Discard " + option`.
  - "Edit in code" and "Set a value" become `btn btn-ghost btn-sm` and keep their names.
- **`config-editor.tsx`:** the toolbar holds `AddButton "Add scope…"` (class `config-add`) right-aligned.
- **`config.css`**:
  - `.config-card-head` is flex, `--surface-2`, with a border-bottom; delete the `▾`/`▸` rules.
  - `.config-row` drops its own grid; the form-row grid applies.
  - Delete the bordered `.config-add` and `.config-action` looks.
  - Nested selector and profile cards stay dashed.

### Spec and ADR

- **`docs/spec/files.md`:**
  - FI-10: the keyboard path is the row and group More menus (move up and down, move to group, remove); adding is "Add parameter" per group and "Add group" in the toolbar.
  - FI-13: rows mode is a table (Column, Type, Format, Meta, Required) with "Add column"; Meta is read-only.
- **New `docs/adr/0109-schema-builder-and-config-form.md`** (Accepted (agent)), listed in `docs/adr/README.md`. It records:
  - the switch semantics;
  - the read-only Meta (refining ADR 0096);
  - the More menu contents;
  - the inline add forms;
  - Type and Format kept apart;
  - the kept extras: the offers card, the link line, Name, Default, Help text, Allowed values, Format;
  - config cards kept collapsible;
  - the filter still out.

## 2. Tests (write first)

### Engine

- **New `packages/engine/test/schema/summary.test.ts`:**
  - `F-715 step 4 FI-10: schemaSummary counts groups, parameters and required ones, ungrouped included`
  - `F-715 step 4 FI-13: a samplesheet schema's summary counts columns and required ones`
  - `F-715 step 1 FI-12: schemaStatus reads Valid 2020-12 with no errors, Draft-07 as a warning, "N errors" as danger, and the status words for invalid JSON, not an object, not an array`
  - `F-715 step 1 FI-13: schemaSwitch gives the first linked samplesheet from params mode, nextflow_schema.json from a linked sheet, null otherwise`
- **`packages/engine/test/schema/samplesheet-document.test.ts`:** `F-715 step 3 FI-13 ADR-0096: meta reads a string or a list of names; anything else is empty; the writer leaves meta as written` (round trip through `write.ts` after an `UpdateSchema` on that column).
- **`packages/engine/test/service/schema-view.test.ts`:** `F-715 step 4: usedBy names the entry script for nextflow_schema.json and nextflow_schema.json for a linked samplesheet schema`.

### Web unit

**`apps/web/test/schema-pane.test.tsx`** (existing tests adapted, see section 4). New:
- `F-715 step 1 FI-10 ADR-0103: group heads show title and description as text with grip, Edit group and More; Edit opens Title and Description fields`
- `F-715 step 1 FI-10: a parameter row has grip, chevron, mono name with * and a visually hidden (required), type badge, description, default and More, in that order`
- `F-715 step 1 FI-10 UX-70 ADR-0103: the param More menu moves up, down and to each other group, and removes; ends and a non-empty group's Remove are disabled with a reason`
- `F-715 step 1 FI-10: Add parameter and Add group open an inline name field; Enter adds, Escape closes and returns focus, a taken name says why`
- `F-715 step 1 FI-13: the Parameters / Samplesheet rows control opens the other file and disables a missing target`
- `F-715 step 2 FI-10: the expanded row is form rows Name, Type, Format, Default, Description, Help text, Allowed values, Pattern with its hint, Schema with Edit samplesheet, and Flags with Required and Hidden in one row`
- `F-715 step 3 FI-13: rows mode is a table with Column, Type, Format, Meta, Required; Format shows the enum when set; Required reads Yes or No; Add column sits under it; a column's chevron opens its editor in the next row`

**`apps/web/test/form-row.test.tsx`:** `F-715: announce puts role=alert on the error`.

**`apps/web/test/config-editor.test.tsx`:**
- `F-715 step 5 FI-01 FI-02: option rows are form rows with a mono label and a × named Remove <option>; a card keeps collapsing with a chevron`
- `F-715 step 5 FI-02: Add scope…, Add option… and the other add buttons are ghost .btn-add buttons with a plus, in the toolbar and in the card head`
- `F-715 step 5: plugin rows and pending rows use × icon buttons named Remove plugin <id> and Discard <option>`

**`apps/web/test/details-pane.test.tsx`** (or a new `schema-details.test.tsx`): `F-715 step 4 FI-10: a schema tab shows the file name, Pipeline parameter schema and Groups, Parameters and Used by; a samplesheet tab shows Samplesheet schema and Columns`

**`apps/web/test/panel-bar.test.tsx`** (F-713's, or new): `F-715 step 1 FI-12: a schema tab's bar shows its path in mono and the status badge before the view-mode control`

### End to end: new `e2e/design-schema.spec.ts`

Chromium, 1440×900, each scheme with `freshPage`. Every open waits for `[data-schema-state="ready"]`, then `getByText("Loading the form…")` with count 0, then the first `[data-param]` visible.

- `F-715 step 1 FI-10 FI-12 ADR-0103 in <scheme>`:
  - The panel bar shows the mono `nextflow_schema.json` and "Valid 2020-12" with the success tint.
  - The "Schema" radiogroup has Parameters checked and Add group on the same row.
  - There is no filter field.
  - Group heads have no textbox, plus grip, Edit and More.
  - Type badges share one x across rows; every `.schema-row-head` is ≤ 40 px.
  - `*` is in `--danger`; "Add parameter" is transparent in `--accent`.
- `F-715 step 1 FI-13`: "Samplesheet rows" opens `assets/schema_input.json` in rows mode, and "Parameters" goes back.
- `F-715 step 1 FI-10 QA-11 UX-70`: by keyboard, focus "More for suffix", Enter, arrow to "Move to …", Enter. The file order changes, one Undo restores it, and Escape on an open menu returns focus to More. Group Remove is disabled with a reason while the group isn't empty. Add parameter by keyboard, Enter adds the row.
- `F-715 step 2 FI-10`: the expanded `input` of the Samplesheet to MultiQC template:
  - form-row labels are 132 px;
  - Type opens a listbox;
  - the Pattern hint is visible;
  - Schema shows `assets/schema_input.json` read-only, and "Edit samplesheet" opens that tab;
  - Required and Hidden share one row's top;
  - every FI-10 field still writes (Default, Help text, Allowed values, Format; asserted on the file text).
- `F-715 step 3 FI-13`: header texts `[Column, Type, Format, Meta, Required]`, row values, "Add column" adds a column written to the file, a column's chevron shows its editor.
- `F-715 step 4 FI-10 FI-13`: the details pane for both files.
- `F-715 step 5 FI-01 FI-02 QA-10 in <scheme>` (`openConfigTab(F601_FORMS_AFTER)`):
  - option rows are `.form-row` with a 132 px label column;
  - Add scope… and Add option… have `btn-ghost`, the accent colour and an svg, and sit in the toolbar or head band;
  - Remove is an `icon-btn` with an svg and a tooltip;
  - clicking it removes the option in one undo step;
  - `overflowingText` of the form is empty.
- `F-715 QA-10 QA-14: axe on the schema builder, an expanded row, an open More menu, samplesheet rows and the config form in <scheme>`, using `expectNoAxeViolations(page, "<screen>")`.
- `F-715 step 6 @visual: schema builder and config form in light and dark`: **one** test, with the collecting `baseline` helper copied from `e2e/design-forms.spec.ts:713-724` (push failures, then `expect(failures).toEqual([])`).
  - Before each shot: blur the active element and assert no `tooltip`.
  - Baselines, target `.tab-panel` so the header strip is in:
    - `schema-params-{scheme}`
    - `schema-expanded-{scheme}` (input open)
    - `schema-rows-{scheme}`
    - `config-design-{scheme}` (target `.tab-panel` of the config tab)
  - Baselines come from CI only (ADR 0021). Compare them side by side with `Schema-light.png` and `Schema-dark.png` before setting `passes`.

## 3. Tasks

Each task is done when `pnpm check` passes, then `pnpm test:e2e -- --grep "<pattern>"` with `PW_CHROMIUM_EXECUTABLE` exported.

1. **Engine.** `usedBy` and `meta` in the view, `summary.ts`, the service change. Proof: `pnpm --filter @nf-builder/engine test`, then `pnpm test:corpus` is unaffected (schema only; optional).
2. **Shared bits.** `FormRow announce`, `AddButton` with `.btn-add`, `MoreIcon`. Proof: `pnpm --filter @nf-builder/web test`.
3. **Schema editor fields.** `CommitField` on `FormRow` and the `SchemaParamEditor` form rows (step 2). Proof: grep `F-602|F-603|F-707|F-312|F-715 step 2`.
4. **Schema rows and groups.** Fixed-column rows, group cards in display mode with the Edit panel, inline Add parameter and Add group, the toolbar with the Parameters / Samplesheet rows switch. Until task 7, moves sit behind a plain `ContextMenu` from main with no icons, danger or group. Also update `e2e/design.ts openSchemaForm` and the e2e tests in section 4. Proof: grep `F-602|F-603|F-707|F-709|F-710|F-715 step 1`.
5. **Samplesheet table** (step 3). Proof: grep `F-603|F-715 step 3`.
6. **Config form** (step 5). Proof: grep `F-601|F-318|F-505|F-707|F-715 step 5|mvp`.
7. *(after F-713 merges, rebase)* `MenuButton` and the More menus with `danger`, `group` (moves | move to group | remove) and icons. Proof: grep `F-715 step 1|F-602|F-713 step 4 UX-70`.
8. *(after F-713)* Header strip: path and badge in `PanelBar`. Proof: grep `F-715 step 1|F-713 step 4|F-605|view-modes`.
9. *(after F-713)* Schema details (step 4). Proof: grep `F-715 step 4|F-206|F-605`.
10. **Wrap-up.**
    - Spec FI-10 and FI-13 amendments and ADR 0109.
    - Optional fixture case (open point 10, `pnpm oracle` if added).
    - The axe and @visual tests.
    - Push; take the baselines from the CI artifact; review side by side with the Schema PNGs.
    - Proof: grep `F-715`, then `F-601|F-602|F-603|F-709|F-710`.
11. **Bookkeeping.** `features.json` notes and `passes`, `progress.md`, the PR naming ADR 0109.

## 4. Existing tests to change

Each change is a superseded control or a locator; none is weakened.

**`apps/web/test/schema-pane.test.tsx`**
- `FI-10 UX-70: Move up, Move down and Move to group…` drives the More menu items; same assertions on the resulting form.
- `without edit handlers … no Move button` becomes "no More button".
- `Remove drops the row` uses the More menu's Remove.
- `groups are added, renamed, described…` uses the Edit panel and the inline Add group.
- `Add parameter puts a new row…` and `Add column…` click the Add button first.
- `FI-13: renders one Columns card…` expects the table.
- `FI-13: the Move buttons reorder the columns` uses the More menu.
- `FI-13: in params mode … shows it with Open` uses the editor's "Edit samplesheet".
- `viewOf` fixtures gain `usedBy` and `meta`.

**`apps/web/test/config-editor.test.tsx`**: the "Remove" text-button assertions become × icon buttons with the same aria-labels; the add-button placement moves to the head.

**`e2e/design.ts` `openSchemaForm`**: after "Loading the form…" has count 0, wait for `schema.locator("[data-param]").first()` instead of `input`.

**`e2e/a11y.ts` `waitForForm`**: also wait for "Loading the form…" to have count 0.

**`e2e/schema-builder.spec.ts` F-602 FI-10**:
- `getByLabel("New group title")` is preceded by a click on "Add group" and followed by Enter.
- "Move suffix to group" becomes More for suffix, then the menuitem "Move to Greeting options".
- "Remove group" becomes More for group Extra options, then the menuitem "Remove group".

**`e2e/samplesheet-schema.spec.ts`**: `column(page,"id")).toContainText("required")` and its negation become the Required cell reading "Yes" or "No". `[data-param]` text and `.schema-row-toggle` stay.

**`e2e/shared-controls.spec.ts` F-707 (line 291)**: the "Move greeting to group" `Select` no longer exists (ADR 0103 moves it into More). Assert the More menu lists "Move to Ungrouped parameters". The Type and Format `Select` checks stay.

**`e2e/design-fixes.spec.ts` F-710 step 5 (line 381)**: "Remove greeting" as a `btn-ghost btn-sm` becomes the "More for greeting" `icon-btn` and its menuitem "Remove greeting". F-710 step 6 (`.schema-row-head` ≤ 40 px) is kept as written.

**`e2e/design-forms.spec.ts` F-709 step 1 schema** (line 374): `getByRole("button", {name: /^Remove/})` becomes `/^More for /`. `expectFormLook` on `.schema-group` and `.config-card.is-card` stays (6 px radius and `--border` are kept).

**`e2e/config.ts` `addOption`**: `:scope > .config-card-body > .config-add` becomes `:scope > .config-card-head .config-add`. `configCard` and `optionField` stay.

**Baselines that move (CI only):** `design-schema-{light,dark}`, `config-form`, possibly `config-details`. Take them after F-713's own regeneration to avoid a binary conflict.

## 5. Open points (with recommendations)

1. **Parameters / Samplesheet rows semantics.** The mode is per file. Recommend: the segmented control shows the current file's mode, and choosing the other opens the target file's tab:
   - from params, the first param's linked samplesheet in form order;
   - from a sheet, `nextflow_schema.json`;
   - a missing target is a disabled option.
   Arrow keys on a radiogroup select at once, so a keypress switches tabs. Accept that, or give the control `aria-describedby` "Opens the other schema file".
2. **Meta column.** Recommend read-only display of nf-schema `meta` as `meta.<name>`, carried on `SchemaView.meta` (not on `SamplesheetColumn`, so `UpdateSchema` and the writer don't see it), editing in Code. This refines ADR 0096's "not modelled" and is recorded in ADR 0109.
3. **Type select.** The artboard's "string · file path" merges type and format. Recommend keeping separate Type and Format selects:
   - FI-10 lists format as its own field;
   - the F-707 shared-controls test checks both option lists.
   Record it as a difference from the artboard. Likewise keep Name, Default, Help text and Allowed values rows the artboard omits (FI-10, FI-11).
4. **Adding.** Recommend "Add parameter", "Add column" and "Add group" reveal an inline name field (Enter adds, Escape cancels and returns focus) rather than inserting a placeholder name. A placeholder would raise sync warnings (FI-11) and lose the existing "already in the schema" check.
5. **More menu contents and names.**
   - Param: Move up, Move down, Move to <group>…, Remove.
   - Group: Move up, Move down, Remove group (disabled with a reason when not empty).
   - Columns: Move up, Move down, Remove.
   - Buttons are named "More for <name>", "More for group <title>" and "Edit group <title>". The artboard's "Group actions" and "Edit group" aren't unique with several groups.
   - No Alt+arrow on schema rows (not in the steps).
6. **Group edit panel labels.** Visible "Title" and "Description" form rows. Recommend keeping the accessible names "Group title" and "Group description" with `aria-label`, so labels stay unique on the page.
7. **Where existing row extras go** in fixed columns:
   - diagnostic badges after the name in the name cell, with the full message as the tooltip;
   - "hidden" as a neutral badge after the type badge;
   - the samplesheet "Open" link moves to the editor's Schema row as "Edit samplesheet".
   The offers card ("Not in the schema"), the notice line and the rows-mode record link line stay above the groups, as recorded differences (FI-11, FI-13).
8. **Badge wording.** Recommend:
   - "Valid 2020-12" (success);
   - "Draft-07" (warning, FI-12);
   - "1 error" or "N errors" (danger), counting error-severity diagnostics in the file;
   - "Invalid JSON", "Not an object", "Not an array" (danger);
   - nothing when there is no file.
9. **Pattern hint copy.** "Checked with the JSON Schema 2020-12 rules" is only true if an invalid `pattern` raises a diagnostic. The builder checks this in `validate.ts` first. If it doesn't, use "A JSON Schema 2020-12 regular expression" and note it in ADR 0109. Don't add pattern validation here.
10. **Visual fixture.** The artboard shows rnaseq-lite: two groups, five params, a boolean, and a samplesheet with an enum column and `meta`.
    - Recommend a new oracle case `tools/oracle/cases/f715-schema/` modelled on it, with the typed `params` block copied from the Samplesheet to MultiQC template's pattern, not from memory, and checked with `pnpm oracle` (Java 17+).
    - Fallback: the Samplesheet to MultiQC template, whose `input` already has a pattern and a samplesheet link.
    - Either way, check the `meta` key adds no Ajv diagnostic.
11. **Config card heads.** There is no artboard. Recommend:
    - cards with a `--surface-2` head (h3 toggle with a chevron, flag and summary at the left, add buttons at the right);
    - collapsing kept (FI-01);
    - the "…" kept on dialog-opening Add buttons ("Add scope…", "Add option…"), which the step's wording matches and every e2e locator uses.
12. **Details for a samplesheet schema.** Step 4 names only the schema file. Recommend also giving `assets/schema_input.json` "Samplesheet schema", Columns ("4, 2 required") and Used by `nextflow_schema.json`, since the same component serves it.
13. **Shared `SectionHead`.** Recommend not promoting `popup/section-head.tsx` to `ui/` in this feature: config uses card heads plus `ui/add-button.tsx`. It could be unified later.

**Ask-first items (Decide and record):**
- No new runtime dependency, no change to package boundaries or dependency-cruiser rules, no workflow edits.
- No persisted or exported format changes: `meta` and `usedBy` are worker-view fields only, and `meta` is never written.
- One `Accepted (agent)` ADR (0109) refines ADR 0096 (Meta shown read-only) and records the artboard differences.
- The spec amendments to FI-10 and FI-13 change user-visible wording, so they are recorded there and in the PR.
- No `features.json` change beyond `notes` and `passes`.

**Key paths:**
- `/home/user/nf-builder/apps/web/src/schema/`
- `/home/user/nf-builder/apps/web/src/config/`
- `/home/user/nf-builder/packages/engine/src/schema/`
- `/home/user/nf-builder/packages/lang-core/src/schema-form.ts`
- `/home/user/nf-builder/e2e/design.ts`
- `/home/user/nf-builder/e2e/design-forms.spec.ts`
- `/home/user/nf-builder/e2e/schema-builder.spec.ts`
- `/home/user/nf-builder/e2e/samplesheet-schema.spec.ts`
- `/home/user/nf-builder/e2e/config.ts`
- `/home/user/nf-builder/e2e/a11y.ts`
- `/home/user/wt-f713/apps/web/src/views/panel-bar.tsx`
- `/home/user/wt-f713/apps/web/src/ui/context-menu.tsx`
- `/home/user/wt-f713/apps/web/src/shell/theme-control.tsx`


## Settled open points (main session)

All thirteen recommendations accepted. Point 1: give the Parameters / Samplesheet rows control `aria-describedby` with "Opens the other schema file". `MoreIcon` goes in `shell/icons.tsx`. Tasks 1 to 6 start now from main; tasks 7 to 9 after F-713 merges (merge main into feat/F-715 then). Baselines are taken after F-713's merge. ADR number: next free at write time (expected 0109).
