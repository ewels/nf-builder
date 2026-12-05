# Design pass (phase 5): visual system and component spec

The design lives on a Claude Design canvas: https://claude.ai/artifact/5MKqDu7oA1RQbQH9GRA1jJ
(foundations, component spec, 13 screens in light and dark, and a before and after board). This folder is the part the implementation needs.

| File | What |
|---|---|
| `tokens.css` | Every token as CSS custom properties, light and dark. Dark applies with `data-theme="dark"` on `<html>`, or follows the OS when no `data-theme` is set. The current `--color-*` names are kept as aliases so features can move over one stylesheet at a time. |
| `components.css` | Reference styles for every component below, written on the tokens. Class names are a suggestion; the implementation maps them onto `apps/web/src/ui/` and each feature's CSS. |
| `capture/INDEX.md` | The 70 screenshots of the app before the redesign (light, plus dark where it differs: it doesn't), what each shows and what couldn't be captured. |
| `capture/*.png` | The screenshots. |
| `artboards/` | The approved artboards themselves: each board's HTML source and a 1:1 render in light and dark (see `artboards/README.md`). The reference for how each screen looks and is laid out. |
| `capture/shots.cap.ts.txt` | The Playwright script that took them, reusing the `e2e/` helpers. Renamed so the type check skips it. |

Not decided here (implementation records each in an ADR): self-hosting Inter and JetBrains Mono as `woff2` assets (Latin subsets, size to be measured; fonts are not JavaScript, so they sit outside the QA-01 budget), the theme toggle and where its choice is stored.

## Principles

- **Quiet, dense, legible.** 13 px body, 32 px controls, 4 px grid. Colour is reserved for meaning.
- **One accent, one selection colour.** Teal (`--accent`) marks what you can act on; blue (`--focus`, `--selection`) marks focus and what is selected. They never swap.
- **Node kind is a word plus a colour**, in the node's header strip only. Bodies stay neutral so the graph reads at a glance and in greyscale.
- **No colour-only signals.** Severity has an icon and a word; channel kind has a handle shape (circle queue, diamond value) and a line style (solid, dashed).
- **Restyle, don't replace.** React Flow and Monaco keep their behaviour; CSS and Monaco `defineTheme` read the tokens.

## Constraints met

- No new runtime dependency: every control is plain React with ARIA patterns. Initial JS is unchanged (161 kB of the 450 kB budget).
- Strict CSP: fonts are self-hosted; no CDN, no inline styles beyond what React sets.
- WCAG AA: every text pair named below is at least 4.5:1 in both themes (values next to each token in `tokens.css`); control borders and the focus ring are at least 3:1.
- Full keyboard use: every component lists its keys.
- British English, sentence case, no emoji.

## Tokens, in short

| Group | Tokens |
|---|---|
| Surfaces | `--bg`, `--surface`, `--surface-2`, `--surface-sunken`, `--canvas-bg`, `--canvas-dot`, `--overlay` |
| Lines | `--border` (decorative), `--border-strong` (control edges, 3:1), `--border-hover` |
| Text | `--text`, `--text-muted`, `--text-subtle` (hints, 4.5:1 minimum), `--text-disabled`, `--text-on-accent` |
| Accent | `--accent`, `--accent-hover`, `--accent-active`, `--accent-subtle`, `--accent-subtle-hover`, `--accent-text` |
| Focus and selection | `--focus`, `--selection`, `--selection-subtle`, `--focus-ring` |
| Status | `--danger`, `--warning`, `--success`, `--info`, each with `-subtle` (background) and `-text` (text on it) |
| Node kinds | `--kind-{process,workflow,param,factory,operator,output,code}-{fg,bg,edge}` |
| Edges | `--edge`, `--edge-value`, `--edge-invalid` |
| Code (Monaco) | `--code-bg`, `--code-gutter`, `--code-line-number`, `--code-keyword`, `--code-string`, `--code-type`, `--code-comment`, `--code-number` |
| Type | `--font-ui`, `--font-mono`, `--text-{xs,sm,md,lg,xl,2xl}` with `--leading-*`, `--weight-*`, `--tracking-caps` |
| Space | `--space-0` 2 px to `--space-12` 48 px |
| Controls | `--control-sm` 24, `--control-md` 32, `--control-lg` 40, `--hit-min` (24, or 44 under `pointer: coarse`) |
| Radius | `--radius-1` 4 controls, `--radius-2` 6 nodes, cards, menus, `--radius-3` 10 dialogs, `--radius-full` |
| Elevation | `--shadow-1` nodes, `--shadow-2` canvas toolbars, `--shadow-3` menus and toasts, `--shadow-4` dialogs and the popup |
| Shell | `--header-height` 44, `--tabs-height` 34, `--status-height` 26, `--column-left` 264, `--column-right` 320 |
| Motion | `--motion-fast` 120 ms, `--motion-medium` 200 ms, `--ease-out`; both 0 under reduced motion |
| Layers | `--z-canvas-ui`, `--z-popover`, `--z-dialog`, `--z-toast` (top layer), `--z-tooltip` |

## Component spec

States use these names throughout: rest, hover, active (pressed), focus (keyboard, `:focus-visible`), selected, disabled, read-only, invalid, loading.

### Button

- Variants: primary (one per dialog or region), secondary, ghost, danger, link. Sizes: sm 24, md 32, lg 40.
- States: rest, hover, active, focus, disabled. Optional leading 16 px icon.
- Accessibility: native `<button>`. A disabled button that needs to explain why uses `aria-disabled="true"`, stays focusable and shows its reason in the tooltip (ADR 0071's context menu rule). Toggles use `aria-pressed`.

### Icon button

- 32 px square (24 in dense strips), 16 px icon, `--text-muted` at rest.
- States: rest, hover, focus, on (`aria-pressed="true"`, accent tint), disabled.
- Accessibility: always `aria-label`; the shared tooltip shows the label and shortcut. Icons are `aria-hidden`. Groups of icon buttons are a `role="toolbar"` with roving tabindex and arrow keys.

### Canvas toolbar

- Floating card (`--shadow-2`) bottom left: Zoom out, zoom level, Zoom in, separator, Fit view (F), Auto-layout (L), Port labels (toggle). Minimap bottom right.
- Replaces React Flow's controls (ADR 0071) and restyles its minimap and background with the tokens.

### Tooltip

- Dark chip on light, light chip on dark; label plus `kbd` shortcut.
- Shows after 500 ms hover, at once on focus; stays while hovered; Escape closes (WCAG 1.4.13). `role="tooltip"`, linked by `aria-describedby` only when its text differs from the accessible name.

### Text field

- 32 px, `--border-strong` edge, 10 px padding, text never wraps inside (multi-line fields are textareas).
- States: rest, hover, focus (focus-coloured border plus 1 px ring), invalid (danger border and ring, message below), read-only (dashed border, `--surface-2`), disabled.
- Placeholders name an action or say "Not set"; examples go in a hint below, tied by `aria-describedby`. Errors set `aria-invalid` and join the description.
- Mono variant for identifiers, types and expressions.

### Select (custom)

- Trigger looks like a text field with a chevron. Listbox: `--shadow-3` card, 28 px options, check mark on the chosen one, descriptions right-aligned in `--text-subtle`, disabled options greyed.
- States: closed, hover, focus, open, option active (selection tint), option selected, option disabled.
- Keys: Enter, Space or Down opens; arrows move; Home and End; type to find; Enter or Space picks; Escape closes and returns focus. `aria-haspopup="listbox"`, `aria-expanded`, `aria-activedescendant`.
- Use it where options need descriptions or groups (directives, types, Nextflow version). Plain choices of under five can stay a segmented control.

### Type-ahead (combobox)

- Search field with icon and result count, grouped listbox below (Local processes, Registry, Factories), matches bolded, "Show N more (of T)" row, and a no-match row with a link to registry.nextflow.io.
- States: empty (hint), typing, results, no results, loading (spinner in the field), error (inline message with Retry).
- ARIA 1.2 combobox: `role="combobox"`, `aria-controls`, `aria-expanded`, `aria-autocomplete="list"`, `aria-activedescendant`; focus stays in the input; the count is announced politely. Used by the palette search, the registry, Add scope and Add option, and the add popup.

### Segmented control

- Sunken track, raised selected segment. Used for value mode (String, File, Files, Expression), view mode (Graph or Form or Preview, Split, Code) and sidebar (Components, Files).
- `role="radiogroup"` with `role="radio"` and `aria-checked`; arrow keys move and select. View mode keeps G, S and C.

### Value-mode field

- Segmented control above or beside the input; Expression switches the input to mono.
- The `$` hint is a non-blocking warning note under the field, tied by `aria-describedby`.

### Checkbox and option row

- 16 px box, accent when on. Option rows put a bold label and a hint paragraph to the right; the whole row is the `<label>`.

### Form row

- Grid: 132 px label, control, trailing action (Remove icon button). Help and error sit under the control in the second column.
- Under 360 px (details pane) rows stack: label above control.
- Required fields show `*` (hidden from screen readers) and `aria-required`.

### Declaration rows (inputs, outputs, takes, emits, directives)

- Grip, name (mono), type (mono), Remove; optional description row spanning name and type.
- Outputs add the value-mode control between name and value.
- Reorder by drag or Alt+Up and Alt+Down; each row is a `role="group"` named by its name field. "Add input" is a ghost button in the accent colour at the section head.

### Chips and chip input

- Chips 22 px, pill, with an optional remove button (16 px, labelled "Remove <value>"). Chip input: chips inline, then the text field; Backspace on empty removes the last chip; Enter or comma adds.
- Used for keywords, authors, maintainers and plugin chips on the canvas.

### Badge and kbd

- Badges pair a count and a word (`2 errors`), in danger, warning, info, success or neutral tints. `kbd` for shortcuts.

### Tabs

- File tab strip: 34 px, active tab on `--surface` with a 2 px accent top line, unsaved dot (`aria-label="unsaved"`), separate close button per tab.
- Sub-tabs (Configure, Code, Docs; Problems, Suggestions): text with a 2 px accent underline.
- `role="tablist"`, `role="tab"`, `aria-selected`; arrows move, Home and End; Delete or Ctrl+W closes.

### Tree (Files)

- 26 px rows, 16 px indent per level, file and folder icons, selected row in accent tint, focus as an inset ring.
- `role="tree"`, `treeitem`, `aria-expanded`, `aria-level`; arrows navigate and expand, Enter opens, F2 renames, Delete deletes. Drop zone text when dragging files over.

### Palette

- Search (type-ahead) on top, sections with a chevron and count, items as rows with a kind glyph badge, Preview badges in warning tint. Registry section below a divider: empty-query hint and link, then results.
- Items are draggable and also added with Enter (keyboard alternative to drag).

### Canvas node

- 220 px card, `--radius-2`, `--border-strong`, `--shadow-1`. Header strip in the kind colours with the kind word (11 px caps) and the name (semibold, mono for processes). Ports in two columns: inputs left, outputs right; type in mono `--text-subtle` when port labels are on.
- Handles: 10 px circle for queue channels, diamond for value channels, border in `--edge` (or `--edge-value`).
- States: rest, hover (border `--border-hover`), selected (2 px `--selection` ring), focus (focus ring), error (danger border plus a badge in the head), not parsed (danger border, message in body), registry module (source label in the head), drop target (dashed accent outline with the tooltip "Drop to add input and connect").
- Operators are pill-shaped; params and outputs are narrow nodes with ports on one side.
- Keyboard: Tab enters the graph, arrows move between connected nodes, Enter edits, Shift+F10 or the menu key opens the context menu, Delete deletes.

### Edge

- 1.5 px `--edge`; value channels dashed `--edge-value`; selected 2.5 px `--selection`; invalid `--edge-invalid`. Hover label shows `Type · source`.

### Breadcrumb and plugin strip

- Floating cards top left of the canvas: `main.nf / entry workflow`, then "Plugins" with chips. View mode segmented control top right.

### Details pane

- 34 px header with "Details" and icon buttons (Edit, Code, More). Body: kind badge, name and subtitle; description; definition list (File, Label, Container, Tag) in mono values; Inputs and Outputs as compact cards; Script in a code block; a status note (Valid for Nextflow 26.10, or problems).
- Empty state: "Nothing selected" with one line of help.

### Popup (edit and add)

- Edit popup: 720 px dialog, header with kind badge, name and path, sub-tabs Configure, Code, Docs. Sections Inputs, Outputs, Directives with "Add ..." at each head. Footer with a hint, Cancel and Apply (Apply disabled until a change; invalid fields block it with their messages).
- Add popup: 340 px card anchored at the drop point, never covering the dragged port; type-ahead with local and registry results; Enter adds and connects as one undo step; Escape cancels and returns focus to the port.
- Both are `role="dialog"`, `aria-modal="true"`, focus trapped, Escape closes, focus returns to the node.

### Dialog

- 10 px radius, `--shadow-4`, header (20 px title, close), body, footer on `--surface-2` with a left hint and right-aligned actions, primary last. Over `--overlay`.
- Native `<dialog>` with `showModal()`, labelled by its title. Destructive confirmation asks for the project name and uses the danger button.
- Diff view (Regenerate, Update meta.yml): line numbers, `+` and `-` columns, `--success-subtle` and `--danger-subtle` rows, a `+N −M` summary.

### Context menu

- `--shadow-3` card, 28 px items with 16 px icons and shortcuts, separators, danger item last. Active item uses the selection tint for keyboard and pointer alike; disabled items are focusable and give their reason.
- `role="menu"`, `menuitem`; arrows, Home, End, Enter, Space, Escape (ADR 0071).

### Toast

- 420 px card, status dot plus text, optional action (ghost button in accent), dismiss. Bottom centre above the status bar, in the top layer.
- One polite live region; at most three; 6 s (10 s errors), paused on hover or focus; never takes focus; every action has a second route (ADR 0071).

### Banner and inline note

- Full-width tinted notes for persistent states: info (meta.yml out of step, read-only), warning (metro map out of date, storage), danger (import errors). Icon, sentence, optional action button on the right.

### Problems panel

- Docked under the canvas, resizable. Tabs Problems and Suggestions with count badges; severity filter (segmented); filter field; close.
- Rows grouped by file: severity icon and word, message (one line, full text in a tooltip), quick-fix button, `line:col`, rule code. Selected row in the selection tint.
- `role="grid"`; arrows move, Enter goes to the location, Alt+Enter runs the quick fix.

### Status bar

- 26 px, `--surface-2`. Problems count (danger text and icon with errors, ADR 0071 UX-03), suggestions link, counts, then right-aligned settings and the Nextflow version.

### Schema builder

- Toolbar: Parameters or Samplesheet rows (segmented), filter, Add group.
- Groups are cards with a grip, title, description, edit and more. Parameter rows: grip, expand chevron, name (mono, `*` when required), type badge, description, default, more. Expanded rows show a form (type, description, pattern with help, schema link with "Edit samplesheet", required and hidden flags).
- Samplesheet rows mode: a table (Column, Type, Format, Meta, Required) as a `role="grid"`.

### meta.yml form

- Update banner when the module and process differ ("Review update" opens the diff dialog). Module card: name, description, keywords, authors, maintainers (chip inputs). Tools card: one block per tool with Remove tool, fields in form rows.

### Metro map view

- Preview of the map with legend, out-of-date banner with Regenerate, canvas toolbar (zoom, download SVG). Details pane explains where the map comes from.

### Empty, loading and error states

- Empty: 40 px icon tile, heading, one line of help, one action.
- Loading: spinner plus a line for whole views; skeleton bars for panes; a floating status chip on the canvas ("Laying out nodes…"); all `role="status"`.
- Error: says what still works and offers the next step (Open in Code, Reload canvas, Retry, Change repository).

### Read-only (below 1024 px)

- Header wraps; a Read-only badge; a focusable info note under the header. Palette, popup, drag handles and editing actions are removed, not disabled. 640 to 1023 px: canvas and details side by side; below 640 px they stack. Context menu keeps Open workflow, Copy and Fit view.

### Monaco

- `defineTheme` reads `--code-*` and the surface tokens (`getComputedStyle` at mount and on theme change); JetBrains Mono 12.5/20; gutter and current line from the tokens; hover and suggest widgets styled like the menu (`--shadow-3`, `--radius-2`).

## Screens

Welcome; New project (all routes, import review); builder with node and edge selected; add and edit popup; details pane; Files view; Code, Split and Preview; schema builder (parameters and samplesheet rows); meta.yml form; metro map; problems panel; dialogs (Regenerate, Add docs publishing, Add metro map, Delete project); empty, loading and error states; read-only. Each screen has a light and dark tweak on the canvas, and the before and after board pairs 25 current screenshots with their redesigned screens.
