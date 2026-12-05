# Plan F-707: shared controls

Planner output, 2026-12-04, settled by the main session (section 4). Deleted on merge. Read ADR 0098, ADR 0100 and `docs/design/README.md` (Select, Type-ahead, Icon button, Segmented control, Form row, Value-mode field, Tooltip) and `docs/design/components.css`. F-706 is in (tokens in `apps/web/src/tokens.css`, token-only test `apps/web/test/design-tokens.test.ts`: no literal colours anywhere).

## 0. Inventory

Native `<select>` (14 in 12 files):

| # | File | Control | Naming | Notes |
|---|---|---|---|---|
| 1 | `shell/app-header.tsx:82` | Nextflow version | `aria-label`, inside a `<label>` | uncontrolled |
| 2 | `project/new-project-dialog.tsx:379` | Nextflow version | wrapping `<label class=dialog-field>` | in a modal |
| 3 | `files/move-dialog.tsx:67` | Move to | wrapping label; `ref` focused on open | disabled current folder; `""` = top; in a `<form>` |
| 4 | `config/prompt-dialog.tsx:57` | `field.options` (Add selector Kind) | `<label htmlFor>` | |
| 5 | `palette/include-dialog.tsx:63` | `<select size=N>` | `aria-labelledby` title | always visible; Enter or double-click adds → `Listbox` |
| 6 | `config/value-field.tsx:146` | Boolean: Not set, true, false | `<label htmlFor>` in `option-row.tsx:108` | |
| 7 | `popup/qualifier-row.tsx:55` | Legacy qualifier | `{...f.props}` (data-field, aria-label, aria-invalid, aria-describedby) | focused via `[data-field]` |
| 8 | `module-spec/param-rows.tsx:91` | Type of … | `aria-label` | placeholder and unknown-type options |
| 9 | `schema/schema-param-row.tsx:148` | Move X to group | `aria-label` | `""` = ungrouped |
| 10–12 | `schema/schema-param-editor.tsx:86, 116, 221` | Type, Default (boolean), Format | `<label htmlFor>` | disabled when `off` |
| 13 | `schema/schema-offers.tsx:26` | Group for X | `aria-label` | |
| 14 | `ui/value-mode-field.tsx:77` | Value mode (>2 modes) | `aria-label="Kind of …"` | becomes Segmented |

Type-ahead: `popup/directive-picker.tsx` is already an ARIA combobox with an always-open listbox (`aria-activedescendant`, active option has `aria-selected`, ArrowUp stops at first, e2e reads `.directive-name`). Palette search is a filter (stays). Add scope/option keep buttons. The add popup doesn't exist.

Segmented today: `views/view-mode-toggle.tsx` (radiogroup, roving, ids `view-mode-*`, `aria-keyshortcuts`); `ui/value-mode-field.tsx` (Expression `aria-pressed` toggle for 2 modes, select for more); `shell/left-column.tsx` (tablist/tab/tabpanel, ids `left-tab-*`, `left-panel-*`).

Icon-only buttons: `shell/side-column.tsx:40`, `files/files-panel.tsx:110–140` (New file, New folder, Upload), `registry/registry-section.tsx:98` (Refresh, title = source and age), `schema/schema-param-row.tsx:126–145` and `schema/schema-group-card.tsx:200–222` (↑ ↓), `ui/toast.tsx:73` (Dismiss ×), `canvas/canvas-nodes.tsx:56` (chain toggle). Canvas zoom/fit/labels/layout controls and the tab close are F-708's: leave them.

Tooltip: `ui/tooltip.tsx` (500 ms hover delay, shows on focus, Escape closes, `aria-describedby` only when text differs from the name; absolutely positioned in `span.tooltip-anchor`; sides top, right). `ui/context-menu.tsx` portals with fixed position and clamping. `ui/toast.tsx` renders inside an open `dialog[open]`.

Unit tests: vitest, `// @vitest-environment jsdom`, plain `react-dom/client` and `act`, `KeyboardEvent` dispatch; no testing-library (don't add it). Pattern: `apps/web/test/context-menu.test.tsx`.

E2e call sites to change (how they reach an option, never what they assert):

| File:line | Today | After |
|---|---|---|
| `e2e/config.ts:100` | `getByLabel("Kind").selectOption(kind)` | `chooseOption(dialog.getByLabel("Kind"), kind)` |
| `e2e/files.ts:198` | `getByLabel("Move to").selectOption(folder)` | `chooseOption(…, folder)` by `data-value` |
| `e2e/palette-items.spec.ts:66` | `getByRole("listbox").selectOption({label})` | `chooseOption(listbox, {label})` |
| `e2e/plugins.spec.ts:174–178` | `:is(input, select)` + `.selectOption("true")` | `:is(input, [role=combobox])` + `chooseOption(…, "true")` |
| `e2e/popup.spec.ts:237–239` | `[data-field="outputs.0.value.mode"]` `.selectOption("expression")` | `chooseSegment(…, "Expression")` |
| `e2e/popup-kinds.spec.ts:96`, `e2e/schema-builder.spec.ts:62` | `[data-field="params.2.value.mode"]` `.click()` | `chooseSegment(…, "Expression")` |
| `e2e/schema-builder.spec.ts:149, 216, 231` | `getByLabel("Type"/"Move suffix to group"/"Format").selectOption` | `chooseOption` |
| `e2e/samplesheet-schema.spec.ts:136` | `getByLabel("Type").selectOption("integer")` | `chooseOption` |
| `e2e/popup-legacy.spec.ts:59, 130` | `toHaveValue("tuple")` | `expectSelected(locator, "tuple")` |
| `e2e/app-shell-layout.spec.ts:152–158` | `combobox "Nextflow version"` option values | `selectOptions(control)` |
| `e2e/app-shell-layout.spec.ts:165`, `e2e/canvas.ts:46`, `e2e/layout.ts:40`, `e2e/pages-hosting.spec.ts:114`, `e2e/read-only.ts:65` | `.inputValue()` | `selectedValue(locator)` |
| `e2e/read-only.spec.ts:219` | `select[aria-label="Nextflow version"]` absent | `[role="combobox"][aria-label="Nextflow version"]` absent (must match the new element) |

The directive picker's `combobox` role use in `e2e/popup.ts:59`, `e2e/popup.spec.ts:145, 175` stays valid if role, label and `.directive-name` stay.

Unit tests reading native markup, to rewrite at equal strength (list each in the PR): `app-shell.test.tsx:45`, `new-project-dialog.test.tsx:191`, `move-dialog.test.tsx:22–26`, `include-dialog.test.tsx:29`, `value-field.test.tsx:33`, `config-editor.test.tsx:521`, `value-mode-field.test.tsx:38–85`, `configure-form.test.tsx:132–134, 340–345`, `legacy-process-form.test.tsx:219–225`, `schema-pane.test.tsx:125–155, 334–337, 407–412`. `directive-picker.test.tsx`, `view-mode-toggle.test.tsx`, `left-column.test.tsx` must pass unchanged.

## 1. Files (all in `apps/web/src/ui/`; no dependency)

`listbox-keys.ts` (pure):
```ts
export interface KeyOption { readonly label: string; readonly disabled?: boolean }
export type ListMove = "next" | "previous" | "first" | "last" | "pageDown" | "pageUp";
export function moveActive(options: readonly KeyOption[], from: number, move: ListMove, wrap?: boolean): number; // skips disabled
export function typeaheadMatch(options: readonly KeyOption[], from: number, buffer: string): number; // case-insensitive prefix after `from`; repeated letter cycles; -1 none
export function createTypeahead(timeoutMs?: number): { push(key: string, now: number): string; reset(): void }; // 500 ms
export type SelectKeyAction = { kind: "open"; active: "selected" | "first" | "last" } | { kind: "move"; move: ListMove } | { kind: "choose"; thenTab?: boolean } | { kind: "close" } | { kind: "type"; char: string } | null;
export function selectKeyAction(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean }, open: boolean, typing: boolean): SelectKeyAction; // APG 1.2 select-only
```

`popover.ts`:
```ts
export function useAnchoredPopup(anchor: RefObject<HTMLElement | null>, popup: RefObject<HTMLElement | null>, open: boolean, onDismiss: () => void, options?: { matchWidth?: boolean; offset?: number }): { readonly style: CSSProperties; readonly placement: "below" | "above" };
```
The list renders in place (a DOM descendant, never portaled, so not inert in a modal), shown with `popover="manual"` + `showPopover()` when available (top layer, not clipped), else fixed positioning. Flips above when there's less room; caps max-height; follows scroll (capture) and resize; outside pointerdown dismisses. Coordinates through React `style` (CSP allows). Feature-detect `showPopover` (jsdom lacks it).

`select.tsx`:
```ts
export interface SelectOption<V extends string = string> { readonly value: V; readonly label: string; readonly description?: string; readonly disabled?: boolean; readonly group?: string }
type SelectName = { readonly "aria-label": string; readonly "aria-labelledby"?: never } | { readonly "aria-labelledby": string; readonly "aria-label"?: never };
export type SelectProps<V extends string = string> = SelectName & {
  readonly value: V; readonly options: readonly SelectOption<V>[]; readonly onChange: (value: V) => void;
  readonly id?: string; readonly "aria-describedby"?: string; readonly "aria-invalid"?: boolean; readonly "aria-required"?: boolean;
  readonly "data-field"?: string; readonly disabled?: boolean; readonly readOnly?: boolean; readonly placeholder?: string;
  readonly mono?: boolean; readonly size?: "sm" | "md"; readonly className?: string; readonly ref?: Ref<HTMLButtonElement>;
};
export function Select<V extends string>(props: SelectProps<V>): JSX.Element;
```
Markup: trigger `<button type="button" role="combobox" aria-haspopup="listbox" aria-expanded aria-controls={listId} aria-activedescendant(open only) data-value={value}>` with label and an `aria-hidden` chevron. Listbox `<div role="listbox" id popover="manual" hidden={!open}>` always mounted; named only while open (avoids duplicate labels for `getByLabel`). Options `<div role="option" id data-value aria-selected={chosen} aria-disabled class="option is-active?">` with check and description. No `name` or hidden input. Keys: closed — Enter, Space, Down, Alt+Down open on the selected; Up, Home, End open on selected, first, last; printable opens and type-aheads. Open — Down/Up skip disabled; Home, End, PageUp, PageDown (10); printable type-ahead; Enter, or Space when not typing, chooses and closes; Alt+Up chooses and closes; Tab chooses, closes, focus moves on; Escape closes unchanged. Focus stays on the trigger; clicking an option chooses and refocuses the trigger. Escape and Enter `preventDefault` + `stopPropagation` (no dialog cancel, no form submit). File comment: never put a Select inside a `<label>`.

`listbox.tsx`: `Listbox<V>` (standalone focusable `role=listbox`, `aria-activedescendant`, arrows, Home, End, type-ahead, `onActivate` on Enter or double-click, `rows`) and `OptionRows<V>` (presentational rows shared by Select, Listbox, Combobox). Replaces the Include dialog's `<select size>`.

`combobox.tsx`:
```ts
export type ComboboxProps<V extends string = string> = SelectName & {
  readonly inputValue: string; readonly onInputChange: (text: string) => void; readonly options: readonly SelectOption<V>[];
  readonly onPick: (option: SelectOption<V>) => void; readonly listLabel: string; readonly alwaysOpen?: boolean; readonly id?: string;
  readonly placeholder?: string; readonly status?: "idle" | "loading" | "error"; readonly errorText?: string; readonly onRetry?: () => void;
  readonly emptyText?: ReactNode; readonly countText?: (n: number) => string; readonly renderOption?: (o: SelectOption<V>, query: string) => ReactNode;
  readonly className?: string; readonly disabled?: boolean;
};
export function Combobox<V extends string>(props: ComboboxProps<V>): JSX.Element;
export function highlightMatch(text: string, query: string): ReactNode;
```
Keys (APG editable combobox, list autocomplete): typing opens and resets active to first; Down/Up open or move without wrapping; Alt+Down opens; Alt+Up closes; Enter picks the active and never submits; Escape closes an open popup list, else clears a non-empty input, else propagates (popup's Escape still closes the dialog); Home/End move the caret. Active option carries `aria-selected="true"` (as the picker does). Count in a polite live region.

`segmented.tsx`:
```ts
export interface SegmentedOption<V extends string> { readonly value: V; readonly label: string; readonly shortcut?: string; readonly disabled?: boolean }
export type SegmentedProps<V extends string> = SelectName & {
  readonly options: readonly SegmentedOption<V>[]; readonly value: V; readonly onChange: (value: V) => void;
  readonly idOf?: (value: V) => string; readonly semantics?: "radio" | "tabs"; readonly panelIdOf?: (value: V) => string;
  readonly "data-field"?: string; readonly size?: "sm" | "md"; readonly className?: string;
};
```
`role="radiogroup"` of `<button role="radio" aria-checked>` with roving tabindex; arrows wrap and select, Home and End; shortcuts in `aria-keyshortcuts` and `title`. `semantics="tabs"`: tablist/tab/`aria-selected`/`aria-controls` (ADR 0100).

`icon-button.tsx`:
```ts
export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children" | "title" | "type"> {
  readonly label: string; readonly icon: ReactNode; readonly tooltip?: string; readonly shortcut?: string; readonly pressed?: boolean;
  readonly size?: "sm" | "md"; readonly variant?: "ghost" | "outline"; readonly tooltipSide?: "top" | "right" | "bottom"; readonly ref?: Ref<HTMLButtonElement>;
}
```
`<Tooltip><button className="icon-btn" aria-label={label}>icon (aria-hidden)</button></Tooltip>`. `tooltip.tsx` gains `side: "bottom"` (one CSS rule); text and behaviour unchanged.

`form-row.tsx`:
```ts
export interface FormRowControl { readonly id: string; readonly labelId: string; readonly describedBy?: string; readonly invalid?: true; readonly required?: true }
export interface FormRowProps { readonly label: ReactNode; readonly id?: string; readonly required?: boolean; readonly help?: ReactNode; readonly error?: string | null; readonly action?: ReactNode; readonly stacked?: boolean; readonly children: (control: FormRowControl) => ReactNode }
```
`<div class="form-row">` → `<label id htmlFor>`, control, action, help, error; required shows an `aria-hidden` `*`.

`controls.css`: from `docs/design/components.css` (`.select-trigger`, `.listbox`, `.option`, `.option-group`, `.check`, `.seg`, `.icon-btn`, `.icon-btn-sm`, `.icon-btn-outline`, `.form-row`, `.form-row-stack`, read-only and disabled) on tokens only; a `[popover]` reset (`margin: 0; inset: auto; padding`). Tooltip colours: `background: var(--text); color: var(--surface)`.

Changes:
- `ui/value-mode-field.tsx`: one Segmented for every mode list (2 or 4), `data-field="<field>.mode"` on the radiogroup, `aria-label="Value mode for <field label>"` (no "kind"); labels File, Files, Text, Expression unchanged.
- `views/view-mode-toggle.tsx`: Segmented with `idOf = view-mode-${m}`, `aria-label="View mode"`, shortcuts; same DOM contract.
- `shell/left-column.tsx`: Segmented `semantics="tabs"`, `left-tab-*`, `left-panel-*` (ADR 0100).
- `shell/theme-control.tsx` (from F-706): Segmented `aria-label="Theme"`; keep `e2e/theme.spec.ts` passing (it reaches the radios by role and name).
- `popup/directive-picker.tsx`: thin wrapper over Combobox `alwaysOpen`; keep label "Add a directive", `listLabel="Directives"`, `.directive-picker`, `.directive-name`, `.directive-summary`, "No directives match.".
- Selects #1–13 migrate (T7–T9). Wrapping labels (#1–#3) become `FormRow stacked` or a span with id + `aria-labelledby`. `config/option-row.tsx` gives its label an id and passes `labelId` through `FieldProps` to `value-field.tsx`.
- Icon buttons → IconButton: side-column, files-panel ×3 (Upload keeps native `disabled`, reason as tooltip), registry refresh (tooltip = current title text), schema ↑↓ ×2 (chevron icons; add `up` path to `shell/icons.tsx`), toast Dismiss (`GlyphIcon name="close"`), canvas chain toggle (keep `nodrag nopan`). Drop duplicate `title`s.
- `e2e/controls.ts`: `chooseOption(control, option: string | {value} | {label})` (combobox: click, wait for the `aria-controls` list, click `[role=option][data-value=v]` or exact name, expect collapsed; listbox: click the option), `selectedValue(control)`, `expectSelected(control, value)`, `selectOptions(control)` (mounted hidden options), `chooseSegment(group, name)`.
- `apps/web/test/ui-helpers.ts`: `openSelect`, `pickOption`, `optionValues`, `checkSegment`.

## 2. Tests (first)

Unit: `listbox-keys.test.ts` (moveActive, type-ahead with 500 ms reset, selectKeyAction map per APG); `select.test.tsx` (combobox semantics and mounted hidden listbox; Enter, Space, Alt+Down open on selected; arrows skip disabled; Home, End; typing jumps; Enter chooses once; Escape no change, focus stays; Escape and Enter not propagated to dialog or form; click option chooses and refocuses; outside pointerdown closes; disabled not focusable; readOnly focusable `aria-readonly` never opens; id, labelledby, describedby, invalid, data-field reach the trigger; listbox named only while open); `listbox.test.tsx`; `combobox.test.tsx` (aria-autocomplete list, typing opens, no wrap, Alt keys, Enter never submits, Escape order, polite count, empty/loading/error and Retry, alwaysOpen); `segmented.test.tsx` (radio and tabs semantics); `icon-button.test.tsx`; `form-row.test.tsx`; `no-native-select.test.ts` (fails on `/<select[\s>]/`, `createElement("select"`, `HTMLSelectElement` in `apps/web/src/**/*.{ts,tsx}`). Names cite F-707 and the step or QA-10/QA-11.

E2e `e2e/shared-controls.spec.ts`:
- step 1: Move to… Select via keyboard (Enter opens with selected active, ArrowDown skips the disabled current folder, Escape closes, dialog still open, focus on trigger, value unchanged; Space; Alt+ArrowDown; first-letter type-ahead; Enter chooses); popup directive Combobox (type "cpu", ArrowDown, Enter adds the directive field; Escape with text clears and the popup stays).
- step 2: on config, schema, meta.yml, popup (legacy qualifier) and New project, `page.locator("select")` count 0; `selectOptions` equal the source lists (Kind, boolean, schema TYPES and FORMATS, meta.yml SPEC_TYPES, catalogue qualifiers, installed pack versions); choosing one changes the file as before.
- step 3: icon-only buttons have a name and show a `role=tooltip` with it on focus; ArrowRight on view mode, the sidebar switch (selects Files) and a value mode in the popup.

## 3. Tasks

T1 `listbox-keys`. T2 `popover` + controls.css (Select, Listbox). T3 Select, Listbox, ui-helpers. T4 Combobox + directive picker (`--grep F-303`). T5 Segmented + view mode, sidebar, value mode, theme control; `e2e/controls.ts` `chooseSegment`; popup, popup-kinds, schema-builder e2e; F-303 step-4 exclusion (section 4.5) (`--grep "F-208|F-204|F-318|F-303|F-305|F-602|F-605|F-601|F-706"`). T6 IconButton, FormRow, tooltip bottom; migrate icon buttons (`--grep "F-201|F-204|F-210|F-319|F-503|F-504|F-602|F-603|F-312"`). T7 Selects #1–5 and e2e helpers; app-shell-layout, canvas.ts, layout.ts, pages-hosting, read-only, config.ts, files.ts, palette-items; unit tests (`--grep "F-201|F-203|F-205|F-207|F-210|F-314|F-601|F-703|F-002|@smoke"`). T8 Selects #6–8 (`--grep "F-601|F-505|F-306|F-604"`). T9 schema #9–13 (`--grep "F-602|F-603"`). T10 guard test + `e2e/shared-controls.spec.ts`; `pnpm build && pnpm check:budget && pnpm check:hosts && pnpm smoke`. T11 main session: baselines from CI, progress, PR.

## 4. Settled (main session)

1. Sidebar: Segmented `semantics="tabs"` (ADR 0100, amends ADR 0098).
2. Combobox's only consumer in F-707 is the directive picker (note on F-709).
3. Export `Listbox` for the Include dialog.
4. Combobox: typing filters (Space types); step 1's Space and type-ahead apply to Select.
5. F-303 step 4's "no kind control" checks (`e2e/popup.spec.ts:171`, `configure-form.test.tsx:134`) exclude `[data-field$=".mode"]`, as `configure-form.test.tsx:132` already does; a value-mode radiogroup is not a kind control. Find out first why `popup.spec.ts:171` passes today although a mode select exists in that popup (ask if unclear), and record it.
6. Value-mode group name "Value mode for <field>"; labels unchanged.
7. Unit tests asserting native markup are rewritten to role-level equivalents of equal strength, each listed in the PR.
8. Tooltip `background: var(--text); color: var(--surface)`.
9. Keep native `disabled` with the reason as tooltip text.
10. Canvas controls are F-708's.
