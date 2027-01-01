# Component reference

States, sizes, keys and ARIA for each shared component. The rules and tokens are in [DESIGN.md](../../DESIGN.md); the rendered examples are in the [style guide](style-guide.html). Where this file and the code disagree on behaviour, check the e2e tests and fix whichever is wrong.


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

- Floating card (`--shadow-2`) bottom left: Zoom out, zoom level, Zoom in, separator, Fit view (F), Auto-layout (L), Port labels (toggle). Minimap bottom right, on canvases wider than 420 px (ADR 0138).
- Replaces React Flow's controls (ADR 0071) and restyles its minimap and background with the tokens.

### Tooltip

- Dark chip on light, light chip on dark; label plus `kbd` shortcut.
- Shows after 500 ms hover, at once on keyboard focus; stays while hovered or focused by keyboard, closes when the pointer leaves; Escape closes (WCAG 1.4.13). Stays inside the window (ADR 0139). `role="tooltip"`, linked by `aria-describedby` only when its text differs from the accessible name.

### Text field

- 32 px, `--border-strong` edge, 10 px padding, text never wraps inside (multi-line fields are textareas).
- States: rest, hover, focus (focus-coloured border plus 1 px ring), invalid (danger border and ring, message below), read-only (dashed border, `--surface-2`), disabled.
- Every field has a placeholder that shows the shape of an answer (`e.g. reads`, `Description (optional)`, `no default`); a type field says `Type`. Longer help goes in a hint below, tied by `aria-describedby`. Errors set `aria-invalid` and join the description.
- Mono variant for identifiers, types and expressions.

### Select (custom)

- Trigger looks like a text field with a chevron. Listbox: `--shadow-3` card, 28 px options, check mark on the chosen one, descriptions right-aligned in `--text-subtle`, disabled options greyed.
- States: closed, hover, focus, open, option active (selection tint), option selected, option disabled.
- Keys: Enter, Space or Down opens; arrows move; Home and End; type to find; Enter or Space picks; Escape closes and returns focus. `aria-haspopup="listbox"`, `aria-expanded`, `aria-activedescendant`.
- Use it for a fixed set of choices (Nextflow version, scope). Plain choices of under five can stay a segmented control. Never a native `<select>`.

### Type-ahead (combobox)

- Search field with icon and result count, grouped listbox below (Local processes, Registry, Factories), matches bolded, "Show N more (of T)" row, and a no-match row with a link to registry.nextflow.io.
- States: empty (hint), typing, results, no results, loading (spinner in the field), error (inline message with Retry).
- ARIA 1.2 combobox: `role="combobox"`, `aria-controls`, `aria-expanded`, `aria-autocomplete="list"`, `aria-activedescendant`; focus stays in the input; the count is announced politely. Used by the directive picker and the suggest field; the palette and registry search are a filter over the list below them, not a combobox (UX-11, UX-14, UX-15).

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

### Suggest field

- A text field (mono for types and expressions) whose list of suggestions opens on focus or typing, filtered by what is typed, with a short description per suggestion. Free text is always allowed. Used for types (standard types, then the project's records), stage names, operators and factories. Replaces every former `<datalist>`.
- The list is in the top layer, anchored to the field, closes when the page scrolls and stays open while its own options scroll.

### Declaration rows (inputs, outputs, takes, emits, params, directives)

- One line: grip, name (mono), type or value (mono), Remove; a description, when there is one, sits on a quiet second line.
- Outputs add the value-mode control between name and value. No empty trailing row: Add appends a row and focuses its name.
- Reorder by drag or Alt+Up and Alt+Down; each row is a `role="group"` named by its name field. "Add input" is a ghost button in the accent colour at the section head.

### Record block

- A record input or output is a block with an accent left edge and a `record` tag: header row with the record's name (and type, for an input), then one row per field (name and type, or name and value), then Add field.
- Input fields have an Optional box (`Type?`) and a description, written to the field's `@param` tag. Renaming a field renames its uses in the script.

### Directive picker

- "Add directive" opens a compact, searchable, grouped list anchored to the button: Common first (container, label, tag, conda: the directives nf-core modules most often set in a process), then All, each with a one-line summary; directives already set are marked. Resource directives (cpus, memory, time) belong in config.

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
- Add popup (designed, not built): 340 px card anchored at the drop point, never covering the dragged port; type-ahead with local and registry results; Enter adds and connects as one undo step; Escape cancels and returns focus to the port.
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

- Full-width tinted notes for persistent states: info (meta.yml out of step, read-only), warning (a metro map that couldn't be drawn, storage), danger (import errors). Icon, sentence, optional action button on the right.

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

- nf-metro's own editor in a frame, with its tools and zoom, coloured by our tokens (ADR 0142). Beside it, a collapsible list of what differs from the workflow: each row names the process or station and has its actions on one line, with the select below. Page bar: Build from workflow, Download SVG, and Map, Split and Code.

### Empty, loading and error states

- Empty: 40 px icon tile, heading, one line of help, one action.
- Loading: spinner plus a line for whole views; skeleton bars for panes; a floating status chip on the canvas ("Laying out nodes…"); all `role="status"`.
- Error: says what still works and offers the next step (Open in Code, Reload canvas, Retry, Change repository).

### Read-only (below 1024 px)

- Header wraps; a Read-only badge; a focusable info note under the header. Palette, popup, drag handles and editing actions are removed, not disabled. 640 to 1023 px: canvas and details side by side; below 640 px they stack. Context menu keeps Open workflow, Copy and Fit view.

### Monaco

- `defineTheme` reads `--code-*` and the surface tokens (`getComputedStyle` at mount and on theme change); JetBrains Mono 12.5/20; gutter and current line from the tokens; hover and suggest widgets styled like the menu (`--shadow-3`, `--radius-2`).
