# Audit of the app against the artboards

Date: 2026-12-05. App: `main` at `8c5d62c` (after F-706 to F-709). Reference: the artboards in `artboards/` (read `artboards/README.md`), the component spec in `README.md`, and ADRs 0101 and 0102 for behaviour deliberately left out.

## How this was done

The current app was captured with the pre-redesign script (`capture/shots.cap.ts.txt`), copied to a temporary spec in `e2e/` and run like `pnpm test:e2e`: a fresh production build served under `/nf-builder/` with the registry fixture snapshot, headless Chromium at 1440×900, light and dark through `colorScheme`. Extra captures were added for the states the old script lacked: the edit popup on a process with inputs, outputs and directives (the Samplesheet to MultiQC template's `FASTQC`), the popup scrolled to Directives, the directive picker open and filtered, a directive added, and dark variants of most screens. Each capture was compared with the artboard PNG and its HTML source. Pixel noise and sample data (the artboards use an `rnaseq-lite` project with TRIMGALORE and ALIGN) are ignored.

The captures referenced below are in `audit/`. The full set (115 files) was not committed; captures named without a link below are from that set.

Kinds:

- **gap**: the artboard shows it, the app lacks it, and it is cheap or medium to build;
- **feature**: new behaviour the app doesn't have yet;
- **recorded deviation**: left out on purpose by an ADR (cited); flagged where it looks wrong now;
- **bug**: something broken.

Source paths are relative to `apps/web/src/`.

## Summary

| Screen | Artboard | Gaps | Features | Bugs | Recorded | Rating |
|---|---|---|---|---|---|---|
| Welcome | `Welcome` | 5 | 1 | 0 | 0 | far |
| New project | `NewProject` | 6 | 0 | 1 | 1 | far |
| Builder: shell, canvas, details | `Builder`, `BuilderDark` | 22 | 0 | 3 | 3 | partial |
| Edit and add popup | `Popup` | 7 | 2 | 3 | 3 | far |
| Code, Split and Preview | `CodeViews` | 3 | 0 | 0 | 0 | close |
| Schema builder | `Schema` | 8 | 0 | 2 | 1 | far |
| meta.yml form | `MetaYml` | 4 | 0 | 1 | 1 | far |
| Files and metro map | `FilesMetro` | 5 | 1 | 1 | 0 | partial |
| Problems panel | `Problems` | 4 | 0 | 0 | 2 | partial |
| Dialogs | `Dialogs` | 4 | 2 | 1 | 2 | partial |
| Empty, loading and error states | `States` | 6 | 0 | 0 | 2 | partial |
| Read-only | `ReadOnly` | 3 | 0 | 0 | 0 | close |
| Component spec | `Components` | 5 | 1 | 0 | 1 | partial |

What the redesign did deliver: the tokens, fonts and both themes work everywhere (dark follows the system choice and the Light, Dark, System control), the kind colours and words in node strips, handle shapes, the canvas toolbar, toasts, tooltips, the shared button and dialog classes, and the view-mode segmented control. What it left is mostly layout: screens kept their old structure and were recoloured. One root cause stands out: `ui/form-row.tsx` (the 132 px label grid from the component spec, built in F-707) is imported by no screen, so every form still stacks a label above a full-width field inside a bordered fieldset.

Bugs, for a quick fix whatever the grouping:

1. Directive picker overflows the popup's right edge (Popup).
2. Edit popup and tall dialogs scroll as a whole, so the footer is off screen (Popup, New project, Dialogs).
3. Record outputs crammed into a single-line field with empty name and type fields above (Popup).
4. Graph not refitted after switching to Split and back (Builder).
5. Three buttons render as native browser buttons: "Open nextflow.config" in the workflow summary, "Add take" and "Add emit", and the schema "Remove <name>" (Builder, Schema).
6. Schema parameter rows wrap their move arrows and group select onto ragged extra lines (Schema).
7. meta.yml tool fields run label and input together (meta.yml).
8. The Files tree highlights a file other than the active tab (Files).

## Welcome

![Welcome, current](audit/01-welcome-light.png)

- **gap**: the welcome is drawn inside the full builder shell (palette, an empty Details column saying "Nothing selected", a tab strip saying "No files open"). Artboard `Welcome-light.png`: a page of its own between a slim header (mark, "No project open", New project…, Import, theme) and a status bar. App: capture `01-welcome`. Source: `shell/welcome-screen.tsx`, `app-shell.tsx`, `shell/app-header.tsx`.
- **gap**: the hero is a heading and three buttons. Artboard: the large mark, "Welcome to nf-builder", and three cards (icon, title, one-line description: "Start blank with an entry workflow", "Hello world, Samplesheet to MultiQC", "From GitHub, a zip or a backup"). Source: `shell/welcome-screen.tsx`.
- **gap**: copy. The app says "Welcome to NF Builder"; the artboard and header say "nf-builder". The artboard adds the line "Your projects never leave this browser unless you export them. Clearing site data deletes them." Source: `shell/welcome-screen.tsx`.
- **gap**: in the no-project header the app still shows a disabled Export, the Nextflow version select and a "No project" switcher; the artboard shows only "No project open". Source: `shell/app-header.tsx`, `project/project-switcher.tsx`.
- **gap**: the status bar shows problem and node counts with no project; the artboard shows "Nextflow 26.10" and "Storage: 2.1 MB of 10 GB used". Source: `shell/status-bar.tsx`, `project/storage-health.ts`.
- **feature**: the "Projects in this browser" card (name, last opened, file count, Open; Back up all projects and Restore backup links). The app shows the welcome only when no project exists, so it has no project list there. Source: `shell/welcome-screen.tsx`, `project/project-store.ts`, `workspace/backup.ts`.

## New project

![New project, From a template route](audit/03-new-project-template-light.png)

- **gap**: structure. Artboard `NewProject-light.png`: a two-pane dialog, a left "How to start" list (Start blank, From a template, Import, Restore backup) and the chosen route on the right. App: one column with radio fieldsets for How to start and Template, then the options, then a "Projects in this browser" list inside the dialog. Source: `project/new-project-dialog.tsx`, `ui/dialog.css`.
- **gap**: templates are radio rows; the artboard shows two cards with a title, a description and mono metadata ("1 process · 3 files"), the chosen one in the accent tint. Source: `project/new-project-dialog.tsx`, `project/templates.ts`.
- **gap**: fields are stacked full width. The artboard uses form rows (Name, Nextflow version, Options) with the hint "Used for the folder and the exported zip" under Name and a narrow version select. Source: `project/new-project-dialog.tsx`, `ui/form-row.tsx` (unused).
- **gap**: the project list in the dialog is not in the artboard (it belongs on the welcome page), and the primary reads "Create" where the artboard has "Create project". Source: `project/new-project-dialog.tsx`.
- **gap**: Import, step 1. Artboard: a GitHub / Zip file segmented control, placeholders "owner/name or URL" and "Default branch", a small Review button. App: a second radio fieldset and a hint "Leave empty for the default branch". Source: `project/import-section.tsx`.
- **gap**: Import review. Artboard: badges "42 files" and "3 skipped", skipped files grouped by reason with mono paths, Back and Create. App: two headings ("Review", "Import summary"), a disclosure, and the full ignore list in a textarea (capture `08-new-project-import-review`). Source: `project/import-review.tsx`, `import/import-summary.tsx`.
- **bug**: the dialog scrolls as a whole, so on a 900 px window the footer is cut off in the template and import routes (captures `03`, `05`: Cancel and Review are half visible at the bottom edge). See Dialogs. Source: `ui/dialog.css`.
- **recorded deviation**: no header close button and no footer hint "Stored in this browser only" (ADR 0102).

## Builder: shell, canvas, details

![Builder with FASTQC selected, current](audit/50-builder-process-selected-light.png)

![Builder, dark, current](audit/12-canvas-template-samplesheet-multiqc-dark.png)

Artboards `Builder-light.png` and `BuilderDark-dark.png`. Dark works and reads the tokens; every difference below applies to both themes.

Header:

- **gap**: New project…, Import and Export are bordered secondary buttons. Artboard: ghost buttons for New project… and Import, and a primary "Export .zip" with a download icon. Source: `shell/app-header.tsx`.
- **gap**: the theme control is a three-segment Light, Dark, System control; the artboard has one moon icon button (System would need a menu or a long-press choice). Source: `shell/theme-control.tsx`.
- **gap**: save status reads "Saved"; the artboard reads "✓ Saved in this browser" with Undo and Redo as icon buttons beside it. The app puts Undo and Redo as text buttons at the right of the tab strip. Source: `shell/app-header.tsx`, `history/history-controls.tsx`, `shell/tab-strip.tsx`.
- **gap**: the version label is "NEXTFLOW" in capitals and the project switcher a bordered button; the artboard has "Nextflow", a plain switcher with a chevron, and vertical dividers between header groups. Source: `shell/app-header.tsx`, `project/project-switcher.tsx`.
- **gap**: when the browser refuses persistent storage (always in headless Chromium) the header carries "This browser may clear these projects when it needs space." as running text, which crowds it. The artboard keeps storage messages in a banner (`States`, "Storage nearly full"). Source: `project/project-status.tsx`.

Left column:

- **gap**: the palette search has no search icon and no `/` key hint, and its placeholder "Search components and modules" is cut off at 264 px. Artboard: "Search components" with both. Source: `palette/palette-search.tsx`, `palette/palette.css`.
- **gap**: palette items use pictograms; the artboard uses letter badges (P, W, A, p, o) in the kind tints, and "Preview" in sentence case where the app says "preview". Source: `palette/palette-glyph.tsx`, `palette/palette-item-row.tsx`.
- **gap**: Operators is open by default as a two-column grid that fills the column; the artboard opens Processes, Workflows and Params & outputs and collapses the rest. Source: `palette/palette-store.ts`, `palette/palette-category-section.tsx`.
- **gap**: the registry block reads "REGISTRY.NEXTFLOW.IO" and "Snapshot · updated 13 days ago"; the artboard reads "Registry" and "Type to search modules and plugins. Snapshot from 3 Dec 2026." Source: `registry/registry-section.tsx`.
- **gap**: the Components and Files segmented control is half width next to a collapse chevron; the artboard's spans the column. Source: `shell/left-column.tsx`.

Tabs and canvas:

- **gap**: the tab strip has no "+" button. Source: `shell/tab-strip.tsx`.
- **gap**: the breadcrumb card shows only "main.nf"; the artboard shows "main.nf / entry workflow". The plugin strip stacks under the breadcrumb instead of sitting beside it (capture `44-toast-plugin-added`, not committed). Source: `canvas/breadcrumb.tsx`, `canvas/plugin-strip.tsx`, `canvas/canvas.css`.
- **gap**: the view-mode control sits in the tab strip; the artboard floats it as a card at the canvas's top right, level with the breadcrumb. Source: `views/view-mode-toggle.tsx`, `views/tab-panel.tsx`.
- **gap**: the "typed" badge straddles the node's top border as a floating pill; the artboard puts badges ("typed", "nf-core", "1 error") inside the strip on the right. Source: `canvas/canvas-nodes.tsx`, `canvas/canvas.css`.
- **gap**: the minimap is a large white panel with every node as the same grey bar; the artboard's is smaller, with kind-tinted nodes and the selection in blue. Source: `canvas/workflow-canvas.tsx` (MiniMap colours), `canvas/canvas.css`.
- **gap** (decision needed): the "React Flow" attribution shows at the bottom centre of every canvas; the artboard has none. It is kept for the licence (see the comment in `canvas/canvas.css`); either record that in an ADR or move it out of the way. Source: `canvas/workflow-canvas.tsx`.
- **gap**: context menu items have no icons, no separators, Delete is not in the danger colour, and only some items show their key (artboard `Components`, Context menu). Source: `ui/context-menu.tsx`, `canvas/canvas-actions.ts`.
- **bug**: after switching to Split and back to Graph, the graph keeps the narrow pane's viewport: nodes are cut off at the left edge (captures `25-view-split`, `23-files-tree`). The refit on resize that ADR 0102 describes doesn't run here. Source: `canvas/use-refit-on-resize.ts`, `canvas/viewport.ts`.
- **recorded deviation**: the node anatomy keeps 208 px cards, a two-line head (kind strip, then the name on its own row) and 20 px port rows (ADR 0101, Metrics); the artboard puts kind and name on one strip line with 22 px rows and 13 px labels. This looks wrong now: with the layout's single row the initial fit drops to 54 to 70% on both templates, so names and port labels render at about 7 px and can't be read (captures `12`, `13`). Either adopt the artboard anatomy or give the fit a minimum zoom.
- **recorded deviation**: no unsaved dot on tabs, no error badge on nodes, no inline port types (ADR 0101).

Details pane:

- **gap**: no kind tile or subtitle. Artboard: a "P" tile, the name, and "Typed process · local module"; the app shows the name and a badge "Typed process". Source: `details/node-details.tsx`, `details/details-header.tsx`.
- **gap**: no definition list. Artboard: File, Label, Container, Tag as a label and mono value grid. App: a "FILE" heading with `path:line`, and directives as separate cards further down. Source: `details/node-details.tsx`, `details/details.css`.
- **gap**: input and output cards put "from …" and "to …" on an indented second line; the artboard right-aligns them on the name line and puts the description under it. Source: `details/port-list.tsx`.
- **gap**: no status note. Artboard: "✓ Valid for Nextflow 26.10" in a success tint; app: "PROBLEMS / No problems found". Source: `details/node-details.tsx`, `details/diagnostic-list.tsx`.
- **bug**: "Open nextflow.config" in the workflow summary renders as a native browser button (light grey in dark mode, capture `34b-…-dark`) because its class `.config-link` lives in `config/config.css`, which only loads with the config editor chunk. Source: `details/workflow-summary.tsx`, `config/config.css`.
- **bug**: "Add take" and "Add emit" in the subworkflow summary carry `details-add-port`, which has no CSS, so they render as native buttons (capture `22b-subworkflow-tab-open`). Source: `details/workflow-summary.tsx`.
- **recorded deviation**: Edit and Code are text buttons, not icon buttons, and there is no More menu, so Copy and Delete sit in the body (ADRs 0101 and 0102).

Status bar:

- **gap**: the right side lacks the `nextflow.enable.types = true` hint the artboard shows before the version. Source: `shell/status-bar.tsx`.

## Edit and add popup

![Edit popup, FASTQC, current](audit/51-popup-fastqc-configure-light.png)

![Directive picker open, current](audit/53-popup-directive-picker-open-light.png)

Artboard `Popup-light.png` (TRIMGALORE). The maintainer's clearest case, and it is far: the popup kept its F-303 form and was recoloured.

- **gap**: layout. Every part is a bordered fieldset with a legend, and every field has a label above it ("Name" box, then "Process name", then the field). Artboard: unbordered sections with an h3 head and form rows (132 px label, control, trailing action), for Name and Description too. The app's extra sections (Stage, Topics, Script) should take the same shape. Source: `popup/process-form.tsx`, `popup/process-sections.tsx`, `popup/form-fields.tsx`, `popup/popup.css` (`.popup-section`, `.popup-field`), `ui/form-row.tsx` (unused).
- **gap**: "Add input", "Add output" and "Add directive" sit at the bottom of each section as plain text; the artboard puts a ghost accent button with a + icon at the right of the section head. Source: `popup/row-list.tsx`, `popup/process-sections.tsx`.
- **gap**: declaration rows. App: "Move input greeting up", "Move input greeting down" and "Remove input greeting" as text buttons under each row, and "Input name" and "Input type" labels repeated on every row. Artboard: one header row (Name, Type), then per row a grip, name, type, an × icon button labelled "Remove sample", and the description on its own row spanning name and type. Source: `popup/row-list.tsx`, `popup/declaration-editor.tsx`.
- **gap**: output rows. App: name and type on one line, then value, mode and description on a second. Artboard: grip, name, the value-mode control and the value on one line. Mode labels differ: the app has File, Files, Text, Expression for outputs and Text, Expression for directives; the artboard has String, File, Files, Expr and String, Expr. Source: `popup/outputs-form.tsx`, `ui/value-mode-field.tsx`.
- **gap**: directive rows. App: name, field and mode, then "Remove directive tag" as a text button at the far right, and an always-visible "Add a directive" search field plus a "Choose a directive" button. Artboard: a form row per directive with the name as a mono label, a control suited to the directive (a select for `label`, a value-mode field for `container` and `tag`), an inline error under it, and an × remove; the picker opens from "Add directive" in the section head. Source: `popup/process-sections.tsx`, `popup/directive-picker.tsx`.
- **gap**: the legacy process form (capture `18b`, not committed) has the same problems at greater length: "Component 1 qualifier", "Remove component 1 of input 1" and so on stacked down the dialog. Source: `popup/legacy-process-form.tsx`, `popup/qualifier-row.tsx`.
- **gap**: the title reads "Edit process FASTQC" in the sans face; the artboard shows the name alone in mono, with the kind tile and path beside it (see the recorded deviation below). Source: `popup/edit-popup.tsx`.
- **bug**: the directive list runs past the popup's right edge and is clipped, and so does the Directives box itself (capture `53`, light and dark). Cause: `.directive-summary` is `white-space: nowrap`, and `.popup-section` is a `<fieldset>` without `min-width: 0`, so the fieldset grows to the longest summary. Source: `popup/popup.css`, `popup/directive-picker.tsx`, `ui/combobox.tsx`.
- **bug**: the whole dialog scrolls (`.edit-popup { overflow-y: auto }`): the title and tabs scroll away, and Cancel and Apply come after Script, out of view on a 900 px window (captures `51` to `55`). The artboard pins the head, tabs and footer and scrolls the body. Source: `popup/popup.css`, `popup/edit-popup.tsx`, `ui/dialog.css`.
- **bug**: a record output (`FASTQC`'s `record(id: id, reports: files(…))`) shows empty "Output name" and "Output type" fields, then crams the multi-line expression into a single-line field where its newlines become wide gaps ("record(        id: id,"). It should be read-only text like the record input ("Kept as written"), or a multi-line field. Source: `popup/outputs-form.tsx`, `popup/form-fields.tsx`.
- **feature**: reordering rows by dragging the grip or with Alt+Up and Alt+Down (component spec, Declaration rows). Source: `popup/row-list.tsx`.
- **feature**: the add popup, a 340 px type-ahead card at the drop point when a port is dropped on empty canvas (ADR 0102 lists it as out of scope). Source: new, beside `canvas/use-drop-dwell.ts` and `ui/combobox.tsx`.
- **recorded deviation**: no kind tile, path line or close button in the head (ADR 0102, Popup and Dialogs). This looks wrong now: it is the first thing that makes the artboard read differently, it is cheap, and the path tells the user which file Apply will change.
- **recorded deviation**: no Docs tab (ADR 0102). Still reasonable while doc comments are edited in the Description field.
- **recorded deviation**: no footer hint "Changes apply as one undo step" (ADR 0102).

## Code, Split and Preview

![Split view, current](audit/25-view-split-light.png)

Artboard `CodeViews-light.png`. Close: the view-mode control, Monaco themed from the tokens, and the Markdown preview all match.

- **gap**: no status line under the editor (artboard: "Ln 9, Col 5", "Groovy (Nextflow)", "Formatted on save"). Source: `code/code-pane.tsx`, `code/code.css`.
- **gap**: the editor repeats the file name in a strip of its own above the code ("main.nf"); the artboard has none, the breadcrumb row carries it. Source: `code/code-pane.tsx`.
- **gap**: the split canvas lacks the hint "Selecting a node highlights its lines". Source: `views/tab-panel.tsx`.

The Split refit bug is listed under Builder.

## Schema builder

![Schema builder, current](audit/29b-schema-params-template-light.png)

Artboard `Schema-light.png`. Far: the builder kept its F-602 structure.

- **gap**: no header strip with the file path and a "Valid 2020-12" badge. Source: `schema/schema-pane.tsx`.
- **gap**: no Parameters / Samplesheet rows segmented control above the groups. Source: `schema/schema-editor.tsx`.
- **gap**: group cards show title and description as always-on text fields with up and down arrows and a "Remove group" button; the artboard shows them as text with a grip, a pencil button and a More button. Source: `schema/schema-group-card.tsx`.
- **gap**: parameter rows. Artboard: grip, chevron, mono name with a red `*` when required, type badge, description, default, More, in fixed columns. App: "▸ name string required", then a group select and arrows. Source: `schema/schema-param-row.tsx`, `schema/schema.css`.
- **gap**: adding. The app has a "New parameter name" field and Add parameter button in every group and a "New group title" field and Add group button below; the artboard has a "+ Add parameter" link per group and Add group in the toolbar. Source: `schema/schema-group-card.tsx`, `schema/schema-editor.tsx`.
- **gap**: the expanded row stacks eight full-width fields (capture `29c`, not committed); the artboard uses form rows: Type as a select ("string · file path"), Description, Pattern with "Checked with the JSON Schema 2020-12 rules", Schema with "Edit samplesheet", and Required and Hidden on one Flags row. Source: `schema/schema-param-editor.tsx`.
- **gap**: samplesheet rows are a list of collapsible rows with arrows (capture `30`, not committed); the artboard shows a table (Column, Type, Format, Meta, Required) with "+ Add column". Source: `schema/schema-editor.tsx`, `schema/schema-param-row.tsx`.
- **gap**: the details pane says "Nothing selected"; the artboard shows the file, "Pipeline parameter schema", and Groups, Parameters and Used by. Source: `details/file-details.tsx`.
- **bug**: each parameter row wraps its move arrows onto one line and the group select onto another, at the far right, so rows are tall and ragged (captures `29`, `29b`). Source: `schema/schema-param-row.tsx`, `schema/schema.css`.
- **bug**: the "Remove <name>" button in the expanded row has class `schema-remove`, which has no CSS, so it renders as a native button (capture `29c`). Source: `schema/schema-param-editor.tsx`.
- **recorded deviation**: no filter field, no Add group or More menus, no grid role on the samplesheet table (ADR 0102). The table layout itself is not covered by that and is listed as a gap above.

## meta.yml form

![meta.yml form, current](audit/31-module-spec-form-light.png)

Artboard `MetaYml-light.png`. Far.

- **gap**: "Update from process" is always a button at the top; the artboard shows an info banner only when inputs and outputs differ ("Inputs and outputs differ from the process. Update them from main.nf?") with "Review update". Source: `module-spec/module-spec-pane.tsx`, `module-spec/module-spec-store.ts`.
- **gap**: fields are stacked with labels above; the artboard puts them in a "Module" card as form rows, with "Not set" placeholders. Source: `module-spec/module-spec-pane.tsx`, `module-spec/module-spec.css`.
- **gap**: tools are a plain block; the artboard has a "Tools" card with "+ Add tool" in its head, the tool name, a danger "Remove tool", and form rows. Source: `module-spec/tool-rows.tsx`.
- **gap**: the details pane shows the path and a "YAML" badge; the artboard adds "Module spec (YAML)" and a problem note ("1 problem: output count has no description"). Source: `details/file-details.tsx`.
- **bug**: tool fields run label and input together ("Description[field]", "Homepage[field]") with the fields at ragged positions and cut-off values. Source: `module-spec/tool-rows.tsx`, `module-spec/module-spec.css`.
- **recorded deviation**: keywords, authors and maintainers are lists of separate text fields, each with a Remove button and an Add button, instead of chip inputs (ADR 0102 lists "chip-input keys in meta.yml"). This looks wrong now: the list of fields takes half the screen, and plain chips with an Add field would be enough without the keyboard behaviour.

## Files and metro map

Artboard `FilesMetro-light.png`. Partial.

- **gap**: the Files header shows the project name, three icon buttons and a small "Configuration" button; the artboard has a full-width "Configuration" button with a gear and two icon buttons (new file, new folder). Source: `files/files-panel.tsx`, `files/files.css`.
- **gap**: tree rows use the sans face; the artboard uses mono names, folder icons and 26 px rows. The app also lists the `.nf-builder` folder, which the artboard doesn't show. Source: `files/file-tree.tsx`, `files/files.css`.
- **gap**: the "Drop files or a .zip here" box is always visible; the component spec shows drop text only while files are dragged over. Source: `files/files-panel.tsx`, `files/drop.ts`.
- **gap**: the details pane for `metro_map.mmd` shows a "Mermaid" badge only; the artboard shows "Metro map (nf-metro)", where the map comes from, "Regenerate…" and "About nf-metro". Source: `details/file-details.tsx`.
- **gap**: the map in the entry workflow's details pane is cut off at the bottom of the pane (capture `33-metro-map-details`, not committed), and while rendering it shows the raw `.mmd` text with "Starting Python" (capture `33a`) where the artboard (`States`) shows a spinner, "Drawing the metro map…" and the 17 MB note. Source: `metro/metro-map-view.tsx`, `metro/metro.css`.
- **bug**: the tree highlight doesn't follow the active tab: with README.md active, `nextflow.config` stays highlighted (capture `27-markdown-preview`). Source: `files/file-tree.tsx`, `files/files-store.ts`.
- **feature**: a metro map view for `assets/metro_map.mmd`: Preview, Split and Code, the out-of-date banner with "Regenerate…", the legend, and a zoom and download toolbar. The app opens the file as code only (capture `33b`). Source: `metro/metro-map-view.tsx`, `views/view-mode.ts`, `views/tab-panel.tsx`.

## Problems panel

![Problems panel, current](audit/34-problems-panel-errors-light.png)

Artboard `Problems-light.png`. Partial.

- **gap**: row layout. Artboard columns: severity icon and word, the message on one line with an ellipsis and a tooltip, the quick fix as a small secondary button, `line:col`, rule. App: the message wraps, and the quick fix is accent text at the far right after the rule (capture `34b`). Source: `problems/problem-row.tsx`, `problems/problems.css`.
- **gap**: file group heads have no chevron to collapse them. Source: `problems/problems-panel.tsx`.
- **gap**: close is a text button "Close"; the artboard has an × icon button. Source: `problems/problems-panel.tsx`.
- **gap**: severity uses the ✕ and ▲ glyphs; the artboard uses a circled ! and a triangled ! icon, as the status bar does. Source: `problems/severity.ts`, `shell/icons.tsx`.
- **recorded deviation**: no severity filter, no filter field, no resizing (ADR 0101).
- **recorded deviation**: an unparsed call reads "CALL · could not be parsed" with its name in the body (ADR 0101, `call` kind word); the artboard reads "PROCESS SECOND" with a "Not parsed" badge and "Fix the syntax error in Code to edit." in the body.

## Dialogs

![Delete project, current](audit/46-dialog-delete-project-light.png)

Artboard `Dialogs-light.png`. Partial: the frame (radius, shadow, footer band, button order) matches; the bodies don't.

- **gap**: Regenerate metro map and Update meta.yml show a side-by-side Monaco diff; the artboard shows a unified diff with line numbers, a `+` and `−` column, tinted rows and the file path above it (captures `35`, `32`). Source: `metro/regenerate-dialog.tsx`, `module-spec/update-dialog.tsx`, `code/text-diff.tsx`.
- **gap**: Add docs publishing lists files as bullets with a paragraph; the artboard lists them with a + or ✓ icon and a status ("New", "Kept as it is"), an info note about turning on Pages, and a primary that says what it does ("Add 3 files"). Source: `project/add-docs-dialog.tsx`.
- **gap**: Add metro map is one long paragraph and "Add"; the artboard has a short description, the primary "Add metro map", and an inline error when the file already exists. Source: `metro/add-metro-dialog.tsx`.
- **gap**: titles name the action, not the object ("Delete project"); the artboard asks "Delete rnaseq-lite?" and the primary repeats the action ("Delete project"). Source: `project/project-dialogs.tsx`.
- **bug**: dialogs scroll as a whole, so a tall one pushes its footer out of view (New project at 900 px). The frame needs a fixed head and footer with a scrolling body. Source: `ui/dialog.css`.
- **feature**: type the project name to confirm a delete, with the danger button disabled until it matches (component spec, Dialog). Source: `project/project-dialogs.tsx`.
- **feature**: Add metro map options: a Title field and "Show it in the README". Source: `metro/add-metro-dialog.tsx`, the metro template in `packages/engine`.
- **recorded deviation**: no header close button, no footer hints (ADR 0102).
- **recorded deviation**: no `+N −M` summary on diffs (ADR 0102).

## Empty, loading and error states

Artboard `States-light.png`. Partial: `EmptyState`, `LoadingState` and `ErrorState` exist (`ui/state.tsx`) but the placeholders that matter most don't use them.

- **gap**: a blank project shows only the params node; the artboard shows "This workflow is empty" with a + tile, "Drag a process from the palette, or press / to search components and modules." and "Search components" (capture `10-canvas-blank`). Source: `canvas/workflow-canvas.tsx`, `ui/state.tsx`.
- **gap**: "Nothing selected" is plain text; the artboard adds an icon tile and "Select a node or an edge to see its details. Press Tab to move through nodes." Source: `details/details-pane.tsx`.
- **gap**: registry with no query reads "Type to search modules and plugins"; the artboard says how many ("Type to search 2,330 modules and 96 plugins."). Source: `registry/registry-section.tsx`.
- **gap**: no results is plain text ("No components match …", "No registry modules or plugins match."); the artboard uses the empty state: a search tile, "No modules match "fastqx"" and "Check the spelling, or search by tool name." Source: `palette/palette-message.tsx`, `registry/registry-section.tsx`.
- **gap**: booting shows "Loading components…" and "No project open" as text with no spinner (capture `40`). Source: `palette/palette-panel.tsx`, `project/project-status.tsx`.
- **gap**: the GitHub import error is red text with an "Open on GitHub" link touching a "Change branch or tag" button; the artboard shows a danger alert with the title "Repository not found", then "Change repository" and "Open on GitHub" with an external-link icon (capture `08d`). Source: `import/import-error-actions.tsx`, `project/import-section.tsx`.
- **recorded deviation**: skeleton bars for loading panes (ADR 0102). The "Laying out nodes…" chip couldn't be captured (layout finishes too fast) and is not checked.
- **recorded deviation**: Reload canvas and Retry actions on errors (ADR 0102).

## Read-only

Artboard `ReadOnly-light.png`. Close (captures `43-read-only-900` and `43b-read-only-600`, not committed, as they are under 1440 px by design).

- **gap**: no Export in the read-only header, where the artboard keeps "Export .zip" and the note says "You can look around, select nodes and export." Spec UX-04 removes Export below 1024 px, so this needs a spec decision first. Source: `shell/app-header.tsx`.
- **gap**: the note reads "Read-only view: editing needs a larger screen or a wider window."; the artboard reads "Editing needs a window at least 1024 px wide. You can look around, select nodes and export." Source: `read-only/read-only-note.tsx`.
- **gap**: the canvas toolbar keeps zoom out, zoom level, zoom in and port labels; the artboard keeps only Fit view. Source: `canvas/workflow-canvas.tsx`.

## Component spec

Artboard `Components-light.png` and its HTML (the PNG stops at the canvas node section).

- **gap**: the form row (`ui/form-row.tsx`) is unused, so no form has the 132 px label grid (popup, meta.yml, schema, config, New project). This is the main reason the forms look old. Source: `ui/form-row.tsx` and every form above.
- **gap**: row actions are text buttons everywhere ("Remove", "Move … up", "Remove group", "Remove topic versions") where the spec has 32 px icon buttons with the label in the tooltip. Source: `ui/icon-button.tsx`, `popup/row-list.tsx`, `config/option-row.tsx`, `schema/*`, `module-spec/*`.
- **gap**: the palette search is a plain field with the results in the tree; the spec's type-ahead has a search icon, a result count, a grouped listbox (Local processes, Registry, Factories) with bolded matches and "Show 2 more (of 6)". Source: `palette/palette-search.tsx`, `ui/combobox.tsx`.
- **gap**: the config form (no artboard of its own, capture `24-config-form`) keeps a disclosure triangle per scope, "Add scope…" and "Add option…" as bordered buttons and "Remove" text buttons; it should take the same form rows and icon buttons. Source: `config/scope-card.tsx`, `config/option-row.tsx`, `config/config.css`.
- **gap**: value-mode labels (Text, Expression) differ from the spec (String, Expression, or Expr in tight rows). Source: `ui/value-mode-field.tsx`, `popup/form-fields.tsx`.
- **feature**: chip input for keywords, authors and maintainers (Enter or comma adds, Backspace removes). Source: new in `ui/`, used by `module-spec/param-rows.tsx`.
- **recorded deviation**: unsaved dot on tabs (ADR 0101).

Toasts, tooltips, buttons, segmented controls, the select, badges and the canvas toolbar match the spec.

## Suggested features

Ordered by user impact. Each fits one plan and branch. The bug list above should land with the group that owns the file, or first as a small fix branch if a group waits.

1. **Edit popup to the artboard.** Pinned head (kind tile, mono name, path, close), tabs and footer with a scrolling body; form rows for Name and Description; section heads with ghost "Add …" buttons; declaration rows with a grip, one header row and × icon buttons; outputs on one line with String, File, Files, Expr; directive rows as form rows with a control per directive and inline errors; the directive picker opened from the head and kept inside the popup; record outputs shown read-only; the legacy form in the same pattern. Supersedes the popup line of ADR 0102. Drag and Alt+arrow reordering can follow as a separate feature, and the add popup after it.
2. **Dialog frame, dialog bodies and the New project dialog.** A fixed head (title and close) and footer with a scrolling body for every dialog (fixes the clipped footers); the two-pane New project dialog with template cards, form rows, the GitHub / Zip file switch and a compact import review; the dialog bodies from the `Dialogs` board (unified diff with path, file list with statuses, Add metro map copy, delete asks for the project name). Supersedes the close-button line of ADR 0102.
3. **Builder shell and details pane polish.** Header (ghost buttons, primary "Export .zip", save status with undo and redo icons, theme icon button, dividers, the persistence note as a banner); palette search icon and key hint, letter badges, default open sections; breadcrumb with the workflow name and the plugin strip beside it; badges inside node strips; kind-tinted minimap; context menu icons and separators; details kind tile, subtitle, definition list, right-aligned port links and status note; the Split refit bug and the three unstyled buttons. Also decide on the node anatomy and fit zoom (revisit ADR 0101) and the attribution.
4. **Welcome page and project list.** A dedicated welcome page with the hero cards, the "Projects in this browser" card (open, back up all, restore), the storage line in the status bar, and the slim no-project header; the empty canvas, nothing-selected, no-results and booting states from `States`.
5. **Schema builder to the artboard.** Header strip with the validity badge, the Parameters / Samplesheet rows switch, group cards in display mode, columned parameter rows, "+ Add parameter", the expanded row as form rows, the samplesheet table, and the schema summary in the details pane; fixes the ragged rows and the unstyled Remove button. The filter and More menus (ADR 0102) can be a follow-up.
6. **meta.yml, Files and metro map.** meta.yml as Module and Tools cards with form rows, chip inputs, and the update banner only when needed; the Files header, mono tree rows, drop text only while dragging, and the tree highlight bug; the metro map file view (Preview, Split, Code, banner, toolbar) and the details text for `.mmd` files.
7. **Problems panel and code status line.** Problem rows in fixed columns with one-line messages and quick-fix buttons, collapsible file groups, the × close and severity icons; the severity filter and filter field from ADR 0101; the editor status line and the split-canvas hint; the read-only note copy and the Export decision (spec UX-04).
