# Plan: F-713 builder shell, canvas and details pane

### 1. Files

**Engine (`packages/engine`)**
- `src/canvas/metrics.ts`
  - Card is 220 px wide, port rows are 22 px, plus new `stripHeight: 32` and `portsPadding: 6`.
  - `headerHeight` becomes 38 (strip plus top padding), so `portY` doesn't change.
  - `view.ts` `size()` adds `portsPadding` at the bottom when a card has ports.
- `src/canvas/view.ts`: export `nodeAppearance(node: GraphNode): CanvasAppearance`, built like `nodeTitle`.
- `src/details/node-view.ts` and `types.ts`:
  - `NodeView` gains `appearance: CanvasAppearance` and `origin: "local module" | null`.
  - New pure function `nodeOrigin(node, workflowPath)`: a call whose path differs from the workflow's file and isn't a registry module.
- New `src/details/status.ts`: `detailsStatus(diagnostics: readonly Diagnostic[], version: string): { valid: boolean; text: string }`. It returns "Valid for Nextflow 26.10" or "N problem(s)"; suggestions aren't counted. Export it from `index.ts`.

**Web (`apps/web/src`)**
- `glyphs.tsx`: the glyph record gains `letter`.
  - From the artboards: process and module P, agent A, workflow and include W, params p, output o, factory F, chain f.
  - The rest are an open point (see section 4).
- New `ui/action-icons.tsx`: `ActionIcon({ name }: { name: ActionIconName })`. Paths are taken from `Builder.dc.html.txt` and `Components.dc.html.txt`, for: download, undo, redo, moon, search, plus, edit, code, open, copy, layout, trash, paste, fit, connect, chain, disconnect.
- `ui/context-menu.tsx`
  - `MenuAction` gains `icon?: ActionIconName`, `group?: string` (a `role="separator"` goes where the group changes), `danger?: boolean`, and `checked?: boolean` (renders `role="menuitemradio"` with `aria-checked`).
  - `itemsOf` selects `[role^="menuitem"]`.
  - Styles in `ui.css` follow `.menuitem`, `.menu-sep`, `.is-danger` and `.kbd` from `components.css`.
- `canvas/canvas-actions.ts`
  - Every action gets an icon.
  - Groups: node menu is [edit, code, connect, open-workflow, toggle-chain] | [copy, layout-selected] | [delete, danger]; pane menu is [paste] | [layout-all, fit].
  - Keys: Edit Enter, Copy Ctrl+C or ⌘C (new `state.apple`), Paste Ctrl+V, Auto-layout L, Fit view F, Delete and Disconnect Delete.
- `canvas/canvas-nodes.tsx` and `canvas.css`
  - One strip line: glyph, `.canvas-node-kind`, `.canvas-node-title`, then at the right `.canvas-node-subtitle` (ellipsised) and `.canvas-badge` (`badge badge-neutral`).
  - Header height is `stripHeight`; `.canvas-ports` and `.canvas-steps` get 6 px top and bottom padding.
  - Port labels are 13 px (`--text-md`) in `--text-muted`.
  - Keep the class names: the e2e tests use them.
- `canvas/viewport.ts`
  - `FIT_FLOOR = 0.85`, `FIT_LEFT_PX = 24`, `OVERLAY_TOP_PX = 52` (the floating bar is now one row).
  - New pure function `flooredViewport(bounds: Rect, pane: { width: number; height: number }): Viewport | null`. It returns null when the plain fit zoom, min(1, width fit, height fit), is at least 0.85. Otherwise zoom is 0.85:
    - x: left-anchored (`FIT_LEFT_PX - bounds.x*z`) when the scaled graph is wider than the pane minus gutters, else centred;
    - y: centred in the band between `OVERLAY_TOP_PX` and `TOOLBAR_BOTTOM_PX`, or top-anchored when taller.
- `canvas/workflow-canvas.tsx`
  - `fit()` (first fit, Fit view, after auto-layout, F-701's F key) computes `flooredViewport(getNodesBounds(getNodes()), size from useStoreApi())`, then calls `setViewport(vp)`, or `fitView(FIT_OPTIONS)` when that returns null.
  - The mount prop uses `fitViewOptions={{ ...FIT_OPTIONS, minZoom: FIT_FLOOR }}`.
  - `useRefitOnResize` keeps the plain `FIT_OPTIONS`, so the refit after Split doesn't change.
  - Minimap: `<MiniMap style={{ width: 150, height: 96 }} nodeClassName={n => "kind-<design kind>" + (selected ? " is-selected" : "")} maskStrokeWidth={1.5} />`. Don't pass `nodeColor`. CSS sets `fill: var(--kind-*-bg)`, `.is-selected { fill: var(--selection) }` and the mask stroke to `--accent`.
  - Attribution: `attributionPosition="bottom-right"`, 10 px text placed under the minimap. Drop the 56 px margin.
- `shell/app-header.tsx`, laid out as in the artboard:
  - brand | divider | switcher | save status with `history` slot | spacer | New project… and Import as `btn-ghost` | `btn-primary` "Export .zip" with the download icon | divider | "Nextflow" plus a 76 px select | theme.
  - New props: `history: ReactNode`. Remove `storageWarning` and `storageNote`.
  - `saveLabel()` returns "Saved in this browser", shown with a check icon.
- `history/history-controls.tsx`: `IconButton`s named exactly "Undo" and "Redo". The step and shortcut stay in the tooltip. Keep the `history-button` class and the live region.
- `shell/theme-control.tsx`: an `IconButton` named "Theme" with `aria-haspopup="menu"`, opening a `ContextMenu` with Light, Dark and System as checked items.
- `project/project-switcher.tsx`: `btn-ghost` plus `ChevronIcon` pointing down.
- New `project/storage-banner.tsx`: `StorageBanner({ usage, persistenceRefused, framed, onBackUp, onDismiss })`.
  - Copy from the States artboard: warning tint, `.storage-note` text, "Back up all projects" (opens `export-all`).
  - Rendered in `app-shell.tsx` with `ReadOnlyNote` inside one `.app-notices` element in grid row 2.
- `palette/palette-search.tsx`: search icon, `<kbd>/</kbd>`, placeholder "Search components".
- `palette/palette-glyph.tsx` becomes `KindBadge({ letter, kind, size?: "sm" | "lg" })` (`badge k-<kind>`); `palette-item-row` uses it and shows the "Preview" badge in `badge-warning`.
- `palette/palette-store.ts`: `DEFAULT_OPEN` is processes, workflows and params-outputs.
- `shell/left-column.tsx` and `side-column.tsx`: the Components and Files switch spans the column (the collapse button's place is an open point).
- `registry/registry-section.tsx` and `age.ts`
  - Heading "Registry"; line "Type to search modules and plugins. Snapshot from 3 Dec 2026." via new `formatDay(iso)` (en-GB, UTC).
  - The refresh tooltip now carries the age ("Snapshot · updated 5 hours ago; built …").
- `shell/tab-strip.tsx`: drop the `controls` slot and `ViewModeToggle`. Add an "Open file" `IconButton` (plus icon) after the tablist, which switches to Files and focuses the tree via F-701's `useLeftView`.
- `views/tab-panel.tsx`: a `.panel-bar` holds Breadcrumb, PluginStripHost and ViewModeToggle (pushed right). It floats over the canvas in workflow Graph mode and is a 40 px solid row otherwise (CodeViews artboard).
- `canvas/breadcrumb.tsx`
  - Before the `<ol>`: `<span class="breadcrumb-file mono">{fileLabel(tab.path)}</span> /`.
  - The current entry item reads "entry workflow". Ancestor crumbs don't change.
- `details/node-details.tsx`, `port-list.tsx`, `details.css`
  - Head: lg `KindBadge`, `.details-name` (mono), `<p class="details-subtitle"><span class="details-kind">{kindLabel}</span>{origin && " · " + origin}</p>`.
  - Then the description, then `<dl class="details-dl">` with File (`dd.details-file`, keeps `:line`) and every directive in source order (dt with a capital first letter).
  - Port cards: name, type, connections right-aligned on one line, description under it.
  - At the end `.details-status` (success or danger tint) from `detailsStatus`, with the `DiagnosticList` under it only when there are problems.
- `shell/status-bar.tsx`: `typesHint: boolean` renders mono `nextflow.enable.types = true`. `app-shell` sets it from `content.projection.workflow.typed === true` on workflow tabs.

### 2. Tests (write first)

**Engine**
- `test/canvas/view.test.ts` "F-713 ADR-0103 UX-21: cards are 220 px; height = headerHeight + rows×22 + portsPadding". Also fix the two height expectations at lines 503 and 552.
- `test/details/node-view.test.ts` "F-713 UX-30: origin is local module for a call into another file, null for registry or same-file"; "appearance matches the canvas".
- New `test/details/status.test.ts` "F-713 UX-30: no errors or warnings gives Valid for Nextflow 26.10; else N problems; suggestions don't count".

**Web unit tests**
- `viewport.test.ts` "F-713 ADR-0103: flooredViewport returns null at ≥0.85; left-anchors 1328×136 in 888×700 at 0.85; centres a narrow graph; top-anchors a tall one". Rewrite the F-709 test so that the refit on resize uses `FIT_OPTIONS` without a floor.
- `context-menu.test.tsx` "F-713 UX-26 QA-12: icons, separators between groups, kbd, `is-danger` Delete; menuitemradio checked".
- `canvas-actions.test.ts` "F-713: groups, icons and keys per item".
- `canvas-nodes.test.tsx`: invert the F-708 "name not in strip" test into "F-713 ADR-0103 UX-21: kind word, name, note and badge in one strip".
- `app-header.test.tsx` "F-713 step 2 UX-01: ghost, ghost, primary Export .zip with svg; Undo and Redo icon buttons beside the save state; two dividers". Move F-209's same-slot live-region test here.
- `theme-control.test.tsx`: rewrite the F-706 tests to use the menu.
- `palette-store.test.ts` "F-713 step 3: Processes, Workflows, Params & outputs start open".
- `registry-section.test.tsx` and `registry-refresh-tooltip.test.tsx`: heading and date line; age in the tooltip.
- `tab-strip.test.tsx` and `tab-panel.test.tsx`: the toggle moves to the panel bar; "F-713 step 4 UX-20: Open file button".
- `breadcrumb.test.tsx` "F-713 step 4: file prefix and entry workflow".
- `details-pane.test.tsx` "F-713 step 5 UX-30: tile, subtitle, dl, port line, status note". Update the F-206 heading list: File and Directives become dt entries, Problems becomes the status note.
- `status-bar.test.tsx` "F-713 step 5: types hint".
- `project-ui.test.tsx`: Saved label, banner.

**New e2e file `e2e/design-builder.spec.ts`** (Chromium only, light and dark)
- "F-713 step 2 UX-01 QA-10": header order and classes, menuitemradio Dark sets `data-theme`, the banner sits outside the `banner` role.
- "F-713 step 3 UX-11 QA-12": icon, `/` kbd, placeholder, the `/` key focuses search, letters and tints, expanded categories, registry copy, switch width.
- "F-713 step 4 UX-20 UX-21 UX-22 ADR-0103": + button, breadcrumb text, plugin strip on the same row, toggle at the top right, badge in the strip, kind and name sharing a centre line, 22 px rows, 13 px labels, 220 px width, minimap 150×96 with kind fills and selection fill, attribution clear of minimap and controls.
- "F-713 step 4 ADR-0103: <template> opens and Fit views at zoom ≥ 0.85 with its leftmost node inside the pane", for each template.
- "F-713 step 4 UX-70 QA-12": context menu icons, separators, keys, danger colour.
- "F-713 step 5 UX-30": FASTQC in Samplesheet to MultiQC gives "Typed process · local module", dl with Tag and Conda, "Valid for Nextflow 26.10", the types hint.
- "F-713 QA-10 QA-12: axe clean, process selected, theme menu open", using `expectNoAxeViolations`.
- One @visual test, "F-713 step 6 @visual", using the collecting `baseline` helper (local copy):
  - `design-template-samplesheet-multiqc-{scheme}`, then `design-builder-selected-{scheme}` (FASTQC selected), then `design-template-hello-world-{scheme}`.
  - Freeze or mask the registry date.

**Existing e2e tests to change** (none weakened; each is a superseded behaviour or a locator)
- `design-fixes.spec.ts` F-710 step 4:
  - drop `before.allInside` (the floor now crops the first view, as the F-710 note says) and replace it with `before.zoom ≥ 0.85` for the template case;
  - replace `toBeCloseTo(before.zoom)` with `zoom ≥ split.zoom`;
  - keep `allInside` after Graph.
- `design-forms.spec.ts` F-709 UX-26: add an attribution-versus-minimap check. The node-versus-controls overlap may fail at the floor on tall graphs; that is an open point.
- `e2e/canvas.ts` `clickEmptyCanvas`, `mvp-shell.spec.ts:305`, `operator-chains.spec.ts:133`: the top-right corner now holds the view-mode control. Use the right edge at mid-height.
- Saved label: `layout.ts:146`, `files.spec.ts:121`, `canvas.spec.ts:532` now expect "Saved in this browser".
- `.history-button` hasText "Undo" in `registry-details.spec.ts:194,202`, `registry-update.spec.ts:67`, and `files-manage.spec.ts:30`: change to `getByRole("button", { name: "Undo", exact: true })`.
- `e2e/theme.ts` `themeRadio` becomes `chooseTheme`.
- `registry-palette.spec.ts`: region name "Registry", the date line, ages read from the tooltip. Also `app-shell-layout.spec.ts:211`.
- `e2e/details.ts` `readPorts`: new structure.
- Baselines regenerated from CI (ADR 0021): app-shell-default, canvas-node-*, canvas-rnaseq-*, connect-mismatch, design-builder-*, details-*, template-*, view-modes-*, read-only-*, problems-*, files-view-registry-error, config-*, markdown-preview, and the design-* full-page baselines.

### 3. Tasks

Each task is done when `pnpm check` passes plus the named grep.

1. Engine metrics and `nodeAppearance`, `nodeOrigin`, `detailsStatus`. Proof: `pnpm --filter @nf-builder/engine test`.
2. Node anatomy (nodes and CSS) and spec UX-21 and UX-23 text. Proof: `--grep "F-708 step 2|F-713 step 4 UX-20"`.
3. *(after #110)* Fit floor and the F-710 test edit. Proof: `--grep "F-710 step 4|F-713 step 4 ADR-0103|F-709 UX-26"`.
4. Minimap and attribution. Proof: `--grep "F-713 step 4|F-205"`.
5. `ActionIcon`, context menu and canvas actions. Proof: `--grep "F-713 step 4 UX-70|F-319|F-701"`.
6. Header, history icon buttons, theme menu, switcher, plus the locator updates. Proof: `--grep "F-713 step 2|F-706|F-209|F-708"`.
7. Storage banner. Proof: `--grep "F-202|F-703|F-713 step 2"`.
8. Palette search, letters, default-open categories, column switch. Proof: `--grep "F-713 step 3|F-204|F-301"`.
9. Registry copy and UX-14 amendment. Proof: `--grep "F-502|F-318|F-713 step 3"`.
10. Tab strip +, panel bar, breadcrumb. Proof: `--grep "F-713 step 4|F-307|F-208|F-605"`.
11. Details pane and status bar hint. Proof: `--grep "F-206|F-713 step 5|F-506"`.
12. Axe and @visual test, then the baselines from CI, side by side with the artboard PNGs. Proof: `--grep F-713`.
13. `features.json` notes, `progress.md`, PR.

### 4. Open points (settled below)

1. **Storage banner.** Headless Chromium always refuses persistence, so the banner would sit in every baseline, and the artboard shows none. Should it be dismissible, with the dismissal remembered under a new localStorage key? A new stored key needs recording.
2. **View-mode control outside Graph mode.** I propose the solid panel bar from the CodeViews artboard. That overlaps F-717's scope.
3. **Kind glyph in the strip.** The artboard drops it, but UX-21, QA-12 and the F-708 step 2 test require it. I propose keeping it; dropping it needs an ADR.
4. **Node name font.** UX-21 says monospace; the artboard uses sans. Amend UX-21 or keep monospace?
5. **Strip note.** The full registry name, ellipsised, or just the namespace ("nf-core")?
6. **Letters with no artboard source:** record, enum, function, include (types section), plugin, config, take, emit, code, unparsed.
7. **Registry copy.** Wording for a live index ("Live data from …"), moving the age into the tooltip, and amending UX-14.
8. **Breadcrumb for named workflows.** Which file goes before the crumbs, and should the entry's own label become "entry workflow"?
9. **What the tab strip + opens.** I propose the Files view.
10. **Collapse chevron.** Where it goes when the Components and Files switch spans the column (UX-02 still requires collapsing).
11. **Theme icon.** Always the moon (matches the artboard) or following the current choice?
12. **Details list contents.** File plus every directive in source order (matches UX-30), or exactly Label, Container and Tag? Keep the `:line` suffix on File?
13. **Fit floor details.** The 24 px left gutter, what happens to graphs too tall for the pane, and whether the fit after auto-layout also gets the floor (ADR 0103 says "every fit").
14. **Unchanged, not in this feature's steps:** the Edit and Code text buttons in the details header, and the UX-02 column widths (256 and 296 px against the artboard's 264 and 320 px).


## Settled open points (main session; record in ADR 0106, Accepted (agent), at the end of the feature)

1. Storage banner: shown in `.app-notices` when persistence is refused or usage is high; a dismiss button hides it for the page's life (in memory, no new stored key). E2E @visual tests dismiss it before screenshots.
2. Outside Graph mode the breadcrumb, plugin strip and view-mode control sit in the solid 40 px panel bar from the CodeViews artboard (in scope here; F-717 adds the code status line).
3. Keep the kind glyph in the node strip (UX-21, QA-12; the kind word plus glyph keep the kind readable without colour). Recorded difference from the artboard.
4. Node names in the sans face as in the artboard; amend UX-21.
5. Strip note: the registry namespace only ("nf-core"), as the artboard.
6. Letters with no artboard source: record R, enum E, function fn, include I, plugin +, config C, take t, emit e, code {}, unparsed !.
7. Registry copy: heading "Registry"; with a snapshot "Type to search modules and plugins. Snapshot from <d Mon yyyy>."; with a live index "Type to search modules and plugins. Live from registry.nextflow.io."; the age moves to the refresh tooltip. Amend UX-14.
8. Breadcrumb: the tab's file, " / ", then the crumbs; the entry workflow's crumb reads "entry workflow"; named workflows keep their name.
9. The tab strip + button opens the Files view and focuses the tree.
10. The collapse chevron stays at the right end of the switch row; the Components/Files switch takes the rest of the width.
11. Theme button: always the moon icon, as the artboard.
12. Details list: File (with :line) then every directive in source order.
13. Fit floor: 24 px left gutter; graphs taller than the band are top-anchored; the fit after auto-layout also uses the floor ("every fit" in ADR 0103) — but the refit on resize (after Split) keeps plain FIT_OPTIONS.
14. Column widths follow the artboard tokens: left 264 px, right 320 px (`--column-left`, `--column-right`); amend UX-02. The details Edit and Code text buttons stay (ADR 0102, not superseded).

Notes: F-701 (#110) is merged, so task 3 is unblocked; F-701's `e2e/a11y.ts` gives `expectNoAxeViolations` and `useLeftView`/`registerCanvasCommands` exist. F-711 is building in parallel: don't touch `shell/icons.tsx`, `popup/*`, `ui/dialog.css` or `ui/value-mode-field.tsx`. The dark Builder board is `docs/design/artboards/BuilderDark-light.png` (or `Builder-dark.png`).
