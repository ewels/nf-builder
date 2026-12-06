# Plan: F-717 problems panel, code status line and read-only view

I changed no files. I planned against `feat/F-713` (`/home/user/wt-f713`, head 5a386bc), since F-717 depends on it. F-712 is already on `main` (d674c18), and nothing F-717 touches differs there. The ADR is **0111**, as you corrected.

**Points to settle before building.** Section 4 lists them all. These six change what gets built:
- **Split hint (4.2):** the hint "Selecting a node highlights its lines" is false today. Selecting a node does nothing in the code. I recommend building the highlight (task 7). The alternative is to drop the hint, which weakens the step and needs a scope change.
- **Format note (4.4):** "Formatted on save" is false too, because Code view text is applied as written (ADR 0048). I recommend the note reads "Applied as written".
- **Severity filter (4.6):** shown on the Problems tab only.
- **Group heads (4.7):** keyboard access to the collapse chevrons through the list's existing arrow keys, so the list keeps one Tab stop.
- **Theme button in read-only (4.11):** I recommend keeping it, as a recorded difference from the artboard.
- **Status-bar conflict with F-714 (4.18):** both features edit `shell/status-bar.tsx`, so build after F-714 merges or plan for a conflict.

### 0. What each artboard requires (concrete layout items)

**Problems (`Problems-{light,dark}.png`, `Problems.dc.html.txt`)**
1. The panel is docked at the bottom of the centre column only, about 260 px high, on `--surface` with a top border.
2. The header row is 36 px, padding 0 8 0 12, gap 12, with a bottom border and **no `--surface-2` fill**. It holds, in order:
   - the sub-tabs "Problems" with a `badge-danger` count and "Suggestions" with a `badge-info` count (2 px accent underline; the selected tab is medium weight);
   - a spacer;
   - a segmented control `aria-label="Severity"` with All, Errors and Warnings;
   - a 200×28 filter field with a search icon and the placeholder "Filter";
   - an `icon-btn` × close.
3. Each file group head: a 12 px chevron (rotated when open), the mono path in semibold, the count in subtle text, `--surface-2` fill, 12 px text, padding 6 12.
4. Each row is a 32 px grid with columns `100px minmax(0,1fr) auto 90px 120px`, gap 12, padding 0 12:
   - severity: a 14 px icon plus the word, in danger or warning text, weight 500;
   - the message on one line with an ellipsis;
   - the quick fix as `btn btn-secondary btn-sm`;
   - `line:col` and the rule, both mono 11 px subtle.
5. Error icon is a circled ! (`M8 2a6 6 0 110 12A6 6 0 018 2zM8 5v3.5M8 11v.5`). Warning icon is a triangled ! (`M8 2l6.5 11.5h-13zM8 6.5v3M8 11.5v.5`).
6. The status bar shows the same circled ! before "2 problems" in danger text, then "4 suggestions" as a link.

**CodeViews (`CodeViews-{light,dark}.png`, top 900 px)**
1. No file-name strip above the editor. The 40 px panel bar carries "main.nf / entry workflow" and the view-mode control; F-713 already built that bar.
2. A status line under the editor: 26 px, a top border, 11 px subtle text. "Ln 9, Col 5" and the language sit at the left, gap 12; the note sits at the right.
3. The split canvas shows the hint text "Selecting a node highlights its lines" at the bottom left (12 px from the left, 10 px from the bottom).
4. The selected node's lines are marked in `--selection-subtle`.
5. The Markdown card below 900 px is already covered by F-605 and F-713 and is not in this step.

**ReadOnly (`ReadOnly-{light,dark}.png`, two frames, 800×800 and 390×800)**
1. The header wraps, padding 6 10, gap 6, in this order:
   - the 20 px mark only, with no "nf-builder" text;
   - the project switcher as a ghost small button with a chevron;
   - a `badge-neutral` "Read-only" with a 12 px lock icon;
   - a spacer;
   - **"Export .zip" as `btn btn-secondary btn-sm`**.

   The artboard has no save state, no theme button and no version.
2. The note: `role=note`, 12 px text, padding 8 12, `--info-subtle` fill, `--info-text` colour, a bottom border. The text is "Editing needs a window at least 1024 px wide. You can look around, select nodes and export." There is no focus ring at rest.
3. The canvas toolbar is a `.toolbar` at bottom-left (8 px inset) holding **only** the Fit view icon button. There is no minimap, no zoom level and no Port labels button.
4. Details: about 280 px wide beside the canvas in the 640 to 1023 frame, and about 200 px high under the canvas at 390. It shows the "Details" caps heading, the mono name, the subtitle and the description.
5. The status bar wraps.

### 1. Files

**Engine (`packages/engine`)**
- New `src/problems/filter.ts`, exported from `src/problems/index.ts` and `src/index.ts`:
  ```ts
  export type SeverityFilter = "all" | "error" | "warning";
  export interface ProblemFilter { readonly severity: SeverityFilter; readonly text: string }
  export const NO_FILTER: ProblemFilter;
  /** Keeps a group's order and drops groups left empty. Text matches message, path and code, case-insensitive, trimmed. */
  export function filterProblemGroups(groups: readonly ProblemGroup[], filter: ProblemFilter): ProblemGroup[];
  ```
- New `src/canvas/node-ranges.ts`, exported from the index:
  ```ts
  /** Source ranges of the selected nodes in `path`, for the Split view's line highlight (UX-27). Skips nodes spanning the workflow. */
  export function nodeSourceRanges(projection: Projection, path: string, ids: readonly string[]): readonly { start: number; end: number }[];
  ```
  It reuses `spansWorkflow` and the `projection.workflow.path` check from `problems/target.ts`.

**Web (`apps/web/src`)**
- New `problems/severity-icon.tsx`:
  - `export function SeverityIcon({ severity }: { severity: Diagnostic["severity"] }): JSX.Element` draws a 14 px decorative SVG with `data-severity-icon={severity}`.
  - The error and warning paths come from the artboard. Suggestion uses a circled i (`M8 2a6 6 0 110 12A6 6 0 018 2zM8 7.5V11M8 5v.5`).
  - `SEVERITY_GLYPHS` is removed from `problems/severity.ts`; `SEVERITY_WORDS` stays.
  - Used by `problems/problem-row.tsx`, `shell/status-bar.tsx` (`ProblemsGlyph`) and `details/diagnostic-list.tsx`.
- `problems/problem-row.tsx`:
  - The `li.problem-row` is a 5-column grid. The go button spans every column with `grid-template-columns: subgrid` and fills columns 1, 2, 4 and 5. The fix button sits in column 3 on row 1, so the DOM order (go, fix) and the roving tab order stay unchanged.
  - The go button is wrapped in `<Tooltip text={d.message}>`.
  - The fix button gets `className="btn btn-secondary btn-sm problem-fix"`.
  - The `.problem-go`, `.problem-fix`, `.problem-code` and `.problem-location` classes and the `data-problem-index` and `data-part` attributes stay.
- `problems/problems-panel.tsx`:
  - The header gets `.subtabs`/`.subtab` styling with the badges, then `<Segmented aria-label="Severity">` (Problems tab only), then `<input type="search" aria-label="Filter problems" placeholder="Filter">` with the search `ActionIcon`, then `<IconButton label="Close problems panel" icon={<GlyphIcon name="close"/>}>`.
  - Each group head `h3` contains `<button class="problems-group-toggle" aria-expanded aria-controls>` with the chevron, the path and the count.
  - Rows are filtered with `filterProblemGroups`, and collapsed groups' rows are not rendered.
  - When the filter hides everything, an `EmptyState` reads `No problems match "<text>"` (or `No errors` / `No warnings` when only the severity filter is set).
  - `PanelProps` gains `filter: ProblemFilter`, `onFilter(f: ProblemFilter)`, `collapsed: ReadonlySet<string>` and `onToggleGroup(path: string)`.
- `problems/problem-keys.ts`:
  - `FocusRow` gains `readonly head?: boolean`, and `RowFocus["part"]` becomes `"go" | "fix" | "head"`.
  - ArrowUp and ArrowDown walk heads and rows in display order.
  - Home and End go to the first and last **row** (a head only when every group is collapsed).
  - ArrowLeft and ArrowRight do nothing on a head.
  - The default stop is the first row.
- `problems/problems-store.ts`:
  - State gains `filter: ProblemFilter` and `collapsed: ReadonlySet<string>` (keys `${view}\0${path}`), session only, with no stored format.
  - Actions `setFilter(f)` and `toggleGroup(view, path)`.
  - `show(view, focus)` with a non-null `focus` resets the filter to `NO_FILTER` and expands that problem's group.
- `problems/problems.css`:
  - The header becomes 36 px on `--surface`.
  - Rows get the grid and subgrid, 32 px height, `nowrap` and ellipsis on the message, and mono 11 px for location and rule.
  - Group head styles.
  - `container-type: inline-size` on the panel. Below about 560 px the location and rule drop to a second line, so a 320 px window does not scroll sideways (an existing F-703 test checks this).
- `code/code-pane.tsx`:
  - The `code-pane-header` strip is removed.
  - A new `<footer className="code-status">` at the bottom holds:
    - `<span className="code-status-position">Ln {line}, Col {column}</span>`;
    - `<span className="code-status-language">{LANGUAGE_NAMES[editorLanguageOf(path)]}</span>`;
    - for a read-only file, the existing `ReadOnlyCodeNote` (keeps `.code-pane-readonly` and `data-action="make-local-copy"`; the button becomes `btn btn-link btn-sm`);
    - at the right, the existing `.code-pane-status` (`role=status`, `data-sync`), showing `syncText(state)` or, when idle, the format note (point 4.4).
  - The line is 26 px minimum height and may wrap for a long refusal.
- `code/code-editor.tsx`:
  - New prop `onCursor?: (at: { line: number; column: number }) => void`, fired from `onDidChangeCursorPosition`.
  - New line highlight: subscribe to `canvasStore` `selection` and `content`, then `editor.createDecorationsCollection` with `isWholeLine: true, className: "code-node-lines", linesDecorationsClassName: "code-node-gutter"` from `nodeSourceRanges`. Reveal the range in the centre only if it is outside the viewport, and never move focus.
- `code/code.css`: remove the header rules; add `.code-status` (26 px, top border, `--text-xs`, subtle, gap 12) and the `.code-node-lines` and `.code-node-gutter` rules (`--selection-subtle`).
- `canvas/workflow-canvas.tsx`:
  - In read-only, `Controls` renders only the Fit view button (no zoom out, zoom level, zoom in, separator or Port labels).
  - When `mode === "split"`, render `<Panel position="bottom-left" className="canvas-split-hint">Selecting a node highlights its lines</Panel>`, placed just above the toolbar (the toolbar already sits at bottom-left; see point 4.2).
- `canvas/canvas.css`: `.canvas-split-hint` uses `--text-sm`, `--text-subtle` and `pointer-events: none`, with a bottom margin that clears the toolbar.
- `shell/app-header.tsx`: in read-only,
  - the mark stays and `h1.app-name` gets `visually-hidden` (the heading stays for tests and screen readers);
  - then `projectControls`;
  - then `<span className="badge badge-neutral read-only-badge"><ActionIcon name="lock"/>Read-only</span>`;
  - then a spacer;
  - then `<button className="btn btn-secondary btn-sm header-export" onClick={onExportNow} disabled={!canExport}><ActionIcon name="download"/>Export .zip</button>`;
  - then `ThemeControl` (point 4.11);
  - the `.save-state` is not rendered (point 4.12).
  - New prop `onExportNow: () => void`.
- `app-shell.tsx`: `onExportNow={() => void useProjects.getState().exportProject(true).catch(e => toast({ text: \`Couldn't export the project: ${message}\`, tone: "error", key: "export" }))}`. `exportProject` reads only; a missing sidecar is skipped by `workspace.exportProject`.
- `ui/action-icons.tsx`: add `lock` (`M4 7.5h8v6H4zM5.5 7.5V5a2.5 2.5 0 015 0v2.5`).
- `read-only/read-only-store.ts`: `READ_ONLY_TEXT = "Editing needs a window at least 1024 px wide. You can look around, select nodes and export."` `READ_ONLY_REFUSAL` is unchanged, because commands still use it.
- `read-only/read-only-note.tsx`: unchanged in behaviour (the `<p tabIndex={-1}>` still takes focus on a crossing). The icon follows point 4.13.
- `styles.css` (read-only block):
  - `.read-only-note`: `--text-sm`, padding 8 12;
  - `.app-columns.is-read-only`: `minmax(0,1fr) 280px`;
  - below 640 px: `grid-template-rows: minmax(0,1fr) 200px` (point 4.14);
  - header padding 6 10, gap 6;
  - `.header-export { margin-left: auto }`.

**e2e helpers**
- `e2e/design.ts`: add the shared collect-all helper.
  ```ts
  export function baselineCollector(): { baseline: (...a: Parameters<typeof expectBaseline>) => Promise<void>; assertNone(): void }
  ```
  Use it where F-717 touches a visual test. If F-714 or F-716 lands one first, reuse theirs.
- `e2e/read-only.ts`:
  - `NOTE_TEXT` gets the new text;
  - `READ_ONLY_ALLOWED`: `/^button: (Zoom in|Zoom out|Fit view|Port labels)$/` narrows to `/^button: Fit view$/`; add `/^button: Export \.zip$/`, `/^radio: (All|Errors|Warnings)$/`, `/^input: Filter problems$/` and `/^problem-group$/`;
  - `visibleControls` maps `.problems-group-toggle` to `problem-group`.
- `e2e/problems.ts`: add `problemGroupToggle(page, path)`, `severityFilter(page)` and `problemsFilter(page)`.
- `e2e/code-view.ts`: add `codeStatus(page)` (the `.code-status` locator); `syncStatus` is unchanged.

**Docs (main session)**
- ADR `docs/adr/0111-problems-code-status-read-only.md`, `Accepted (agent)`, listed in `docs/adr/README.md`.
- Spec `docs/spec/ux.md`:
  - UX-03: severity filter, filter field, collapsible groups, focus request clears them;
  - UX-04: the note's wording; the header holds the switcher, the badge, Export and the theme button; the canvas toolbar holds only Fit view; zoom by wheel and pinch still works;
  - UX-27: the status line, the Split hint and the selection line highlight.
- `features.json` notes, `progress.md`.

### 2. Tests (write first)

**Engine unit tests**
- New `packages/engine/test/problems/filter.test.ts`
  - "F-717 UX-03 ADR-0103: filterProblemGroups keeps only errors or only warnings, matches the text in message, path and rule case-insensitively, drops empty groups and keeps order"
  - "F-717 UX-03: NO_FILTER returns the groups unchanged"
- New `packages/engine/test/canvas/node-ranges.test.ts`
  - "F-717 UX-27: nodeSourceRanges gives the selected nodes' ranges in the workflow's file, nothing for another path or a node spanning the workflow"

**Web unit tests**
- `apps/web/test/problem-keys.test.ts`
  - "F-717 UX-03 QA-11: ArrowUp from a group's first row reaches its head and ArrowDown from a head reaches its first row; Home and End go to rows; a collapsed group's rows are skipped; with no focus a movement starts at the first row"
- `apps/web/test/problems-panel.test.tsx`
  - Update "F-309 UX-03 QA-12 … glyph": `✕` becomes `data-severity-icon="error"`. The F-081, F-312 and F-703 regexes `class="problem-fix"` become `class="[^"]*\bproblem-fix\b[^"]*"`. These are locator changes.
  - New "F-717 step 1 UX-03: the header holds Problems and Suggestions tabs with danger and info badges, a Severity radio group with All, Errors and Warnings on the Problems tab only, a Filter problems search field and an × icon button named Close problems panel"
  - New "F-717 step 1 UX-03: a group head is a button with aria-expanded and aria-controls; a collapsed group renders no rows; heads have tabindex -1"
  - New "F-717 step 1 UX-03 ADR-0103: a filter that matches nothing shows the empty state with the text; tab counts stay the totals"
  - New "F-717 step 1: a fixable row's fix button is a small secondary button"
  - Keep "F-309 QA-11: the list has exactly one tab stop" (it must still pass with heads).
- `apps/web/test/problems-store.test.ts`
  - "F-717 UX-03: setFilter and toggleGroup are session state; show(view, focus) resets the filter and expands the focused problem's group"
- `apps/web/test/status-bar.test.tsx`
  - Update the two `✕` regexes to the icon: "F-309 … title" and "F-319 UX-03 QA-12 … keeps its glyph", which becomes "icon and words".
- New `apps/web/test/code-pane.test.tsx`
  - "F-717 step 2 UX-27: no code-pane-header; a status line with Ln 1, Col 1, the language name and the format note; the sync status keeps role=status and data-sync"
  - "F-717 step 2 F-210 F-506: a read-only file shows its reason (and Make local copy for a registry file) in the status line"
- `apps/web/test/tab-strip-files.test.tsx`: the F-210 test stays as is (the reason text is still rendered).
- `apps/web/test/app-header.test.tsx`
  - New "F-717 step 3 UX-04 ADR-0103: read-only shows the mark, a visually hidden nf-builder heading, the switcher slot, a Read-only badge with a lock icon, a small secondary Export .zip and the theme button, and no save state, New project…, Import or version"
  - Existing F-708 "badge is text, not a control" kept.
- `apps/web/test/read-only-note.test.tsx`: update the regex to the new text, with tabindex -1 kept.
- `apps/web/test/severity-icon.test.tsx` (new): "F-717 step 1 QA-12: each severity draws its own decorative icon (circled !, triangled !, circled i)"

**New `e2e/design-views.spec.ts`** (Chromium only, light and dark where it says so)
- "F-717 step 1 UX-03 QA-12: problem rows sit in fixed columns with a one-line message, a tooltip, a secondary quick fix, line:col and rule". Uses the F309 fixture plus `broken.nf` written through `nfBuilderEngine.writeFiles`, so there is an error group and a warning group. Asserts:
  - the left edges of severity, location and rule are equal across rows;
  - x order is severity < message < fix < location < rule;
  - rows are 32 px;
  - the message has `white-space: nowrap` and `text-overflow: ellipsis`;
  - focusing the go button shows a tooltip with the full message;
  - the fix button is 24 px with `btn-secondary`;
  - error and warning icons are present and the words read Error and Warning;
  - the header is 36 px with background `--surface`.
- "F-717 step 1 UX-03 QA-11: file groups collapse and expand by click and by keyboard". Asserts:
  - a click on the toggle sets `aria-expanded=false` and hides the group's rows; the count stays;
  - ArrowUp from the first row focuses the head and Enter toggles it;
  - the list still has one Tab stop.
- "F-717 step 1 UX-03 ADR-0103: the severity filter and the filter field narrow the rows; counts stay; the details link clears them". Asserts:
  - Errors leaves only error rows and Warnings only warnings;
  - "deprecated" leaves the `deprecated-channel` row;
  - nonsense text shows the empty state;
  - the status bar and tab counts are unchanged;
  - the details pane's "Show in problems panel" resets the filter and focuses the row;
  - the Suggestions tab has no Severity group.
- "F-717 step 1 UX-03: the × closes the panel and returns focus to the opener". IconButton named "Close problems panel", with a tooltip.
- "F-717 step 2 UX-27: the code view has a status line and no file-name strip". Asserts:
  - `.code-pane-header` has count 0 and `.code-status` is 26 px at the pane bottom;
  - after the cursor is put at line 9, column 5 it reads "Ln 9, Col 5";
  - the language reads "Nextflow";
  - the note text is shown;
  - a refused edit shows `data-sync=refused` text in the status line;
  - in a Markdown tab's Split view the language reads "Markdown".
- "F-717 step 2 UX-27: the Split canvas shows the hint, and selecting a node highlights its lines". Asserts:
  - the hint is visible in Split and absent in Graph and Code;
  - it does not overlap `.react-flow__controls`, `.react-flow__minimap` or the attribution;
  - selecting a node gives `.code-node-lines` whose first line equals the node range's start line (the engine's `nodeSourceRanges`, through the hook);
  - selecting another node moves it, and clearing the selection removes it;
  - focus stays on the canvas.
- "F-717 step 3 UX-04 ADR-0103: the read-only header holds the mark, switcher, Read-only lock badge and Export .zip, and one click downloads the zip with the layout". At 800×800 and 390×800, asserts:
  - left-to-right order mark, switcher, badge, Export;
  - the badge is `badge-neutral` with an svg;
  - Export is `btn-secondary btn-sm`;
  - there is no `.save-state`;
  - clicking Export gives a `download` event named after the project, with no dialog;
  - the zip (read with the `sources` unzip used by the F-404 tests) contains `.nf-builder/layout.json` when stored;
  - the project revision is unchanged.
- "F-717 step 3 UX-04: the note reads the new text and the canvas toolbar keeps only Fit view". Asserts:
  - the note's text;
  - `.react-flow__controls button` names are exactly `["Fit view"]` and there is no `.canvas-zoom-level`;
  - Fit view keeps the zoom ≥ 0.85 (ADR 0106);
  - no horizontal overflow at 320, 390 and 800.
- "F-717 step 3 UX-04: canvas and details are side by side with 280 px details at 800 px, and stacked with 200 px details at 390 px" (point 4.14).
- "F-717 QA-10: axe finds no violations on the problems panel, the Split view and read-only at 800 and 390, light and dark". Uses `expectNoAxeViolations`.
- "F-717 step 4 @visual: problems panel, code and split views and read-only, light and dark". Uses `baselineCollector()` and grants persistence (no storage banner). For each scheme in a `freshPage`:

| Shot | Viewport | State | Compare with |
|---|---|---|---|
| `design-problems-{scheme}.png` | 1440×900 | F309 fixture plus `broken.nf`, Files view on the left, panel open on Problems with both groups, pointer at (0,0), focus blurred | `Problems-{scheme}.png` |
| `design-code-split-{scheme}.png` | 1440×900 | Samplesheet to MultiQC template, Split, a process selected (lines highlighted), cursor set then editor blurred, `visualReady` waits (Monaco tokens, fonts, scrollbar fade) | `CodeViews-{scheme}.png` top 900 px |
| `design-code-code-{scheme}.png` | 1440×900 | same project, Code mode | `CodeViews-{scheme}.png` (status line, no strip) |
| `design-read-only-narrow-{scheme}.png` | 800×800 | template made at 1440, then resize **and reload** (no crossing, so no focus ring on the note), `canvasReady`, process selected, `detailsReady`, `layoutSettled` | `ReadOnly-{scheme}.png` left frame |
| `design-read-only-phone-{scheme}.png` | 390×800 | same | `ReadOnly-{scheme}.png` right frame |

  Every shot waits past Suspense fallbacks ("Loading editor…" gone, `canvasReady`, `detailsReady`), masks `.registry-source` where the palette shows, and waits for `Saved in this browser` before the first fit, as F-713 found.

**Existing e2e to change** (no test is weakened; each change is a superseded layout or a locator)
- `e2e/problems.spec.ts`:
  - The F-309 UX-70 keyboard test needs more Tab presses before the list, with comments: Suggestions tab is filter, close, list (3); Problems tab is severity, filter, close, list (4).
  - Its @visual test becomes collect-all.
- `e2e/read-only.spec.ts`: the @visual test becomes collect-all and grants persistence. It reloads at each size instead of resizing, so there is no focus ring; the F-703 crossing-focus test keeps the crossing. Waits for `detailsReady`.
- `e2e/design-shell.spec.ts`:
  - F-708 step 2: `toContainText("✕")` becomes `.locator('[data-severity-icon="error"]')` visible.
  - The header background check `--surface-2` becomes `--surface` (the artboard has no fill; record in ADR 0111).
  - The F-708 step 3 badge test keeps its text check.
  - Its @visual test becomes collect-all (its builder shots change through the status-bar icon).
- `e2e/mvp-shell.spec.ts:238`: `✕` becomes the error icon.
- `e2e/design-forms.spec.ts:462` (F-709): `.code-pane-header` 34 px becomes `.code-status` 26 px.
- `e2e/view-modes.spec.ts`: no locator change (`.code-pane-status` kept); the baselines change.
- Baselines expected to change, regenerated from CI (ADR 0021): `problems-panel`, `problems-status-bar`, `read-only-phone`, `read-only-narrow`, `view-modes-split`, `-code` and `-split-refused`, `design-builder-{light,dark}` (design-shell), possibly `details-*`, `design-builder-selected-*`, `design-template-*` and `app-shell-default` where a problem icon shows.

### 3. Tasks (one builder run each; "proof" is `pnpm check` plus the command)

1. **Engine**: `filterProblemGroups`, `NO_FILTER`, `nodeSourceRanges` and their tests. Proof: `pnpm --filter @nf-builder/engine test`.
2. **Severity icons**: `SeverityIcon`; replace the glyphs in the problem row, the status bar and the details diagnostic list; update the unit tests and the two e2e `✕` checks. Proof: `pnpm test:e2e -- --grep "F-319|F-708 step 2|F-309"`.
3. **Problem rows**: subgrid columns, one-line message, Tooltip, `btn-secondary btn-sm` fix, narrow container layout; unit regex updates; the first e2e step 1 test. Proof: `--grep "F-309|F-607|F-703 UX-04 F-309|F-717 step 1 UX-03 QA-12"`.
4. **Panel header and filters**: subtabs with badges, Severity `Segmented`, filter field, × `IconButton`, store `filter` and `setFilter`, focus request resets the filter, filtered empty state; the `READ_ONLY_ALLOWED` and `visibleControls` additions; the problems.spec Tab counts. Proof: `--grep "F-309|F-703|F-717 step 1"`.
5. **Collapsible groups**: store `collapsed` and `toggleGroup`, toggle buttons, `problem-keys` heads, focus request expands. Proof: `pnpm --filter web test -- problem-keys problems` and `--grep "F-309|F-717 step 1"`.
6. **Code status line**: remove the strip, `.code-status`, `onCursor`, language name, format note, read-only reason and Make local copy in the line; the F-709 assertion update; `code-pane.test.tsx`. Proof: `--grep "F-208|F-210|F-506|F-605|F-709|F-717 step 2 UX-27: the code view"`.
7. **Split hint and line highlight**: the `Panel` in `WorkflowCanvas`, the decorations in `code-editor.tsx` from `nodeSourceRanges`. Proof: `--grep "F-208|F-710 step 4|F-717 step 2"`.
8. **Read-only header and note**: the `AppHeader` read-only branch, `lock` icon, `onExportNow` with an error toast, `READ_ONLY_TEXT`, note styles, `NOTE_TEXT`, Export in `READ_ONLY_ALLOWED`; the app-header and read-only-note unit tests; the Export download e2e. Proof: `--grep "F-703|F-708 step 3|F-404|F-717 step 3 UX-04 ADR-0103"`.
9. **Read-only canvas and layout**: Fit-only toolbar, `READ_ONLY_ALLOWED` narrowed, 280 px and 200 px details. Proof: `--grep "F-703|F-717 step 3"`.
10. **Axe and @visual**: `baselineCollector` in `e2e/design.ts`, `design-views.spec.ts` axe and visual tests, the problems, read-only and design-shell visual tests made collect-all. Proof: `pnpm test:e2e -- --grep F-717` (non-visual green; visual tests write `-actual.png`).
11. **Main session**: ADR 0111, the spec UX-03, UX-04 and UX-27 text, `docs/adr/README.md`; PR; CI baselines downloaded, committed, compared side by side with the Problems, CodeViews and ReadOnly PNGs in light and dark; differences fixed or recorded in ADR 0111; `features.json` `passes` and notes; `progress.md`. Proof: CI green, then `pnpm test:e2e -- --grep F-717`.

Tasks 2 to 5 are sequential (same files). Tasks 6 and 7 are sequential. Tasks 8 and 9 are sequential. The three chains are otherwise independent, but run one builder at a time on this feature.

### 4. Open points (each with a recommendation; record in ADR 0111)

1. **"Formatted on save" is not true.** Code view text is applied as written (ADR 0048), and only the popup has Format. Recommend the format note reads "Applied as written", replaced by the sync state ("Applying…", "Not applied: …") while one holds. Formatting on save would be new behaviour that changes saved files; that is out of this round.
2. **The Split hint promises a highlight the app doesn't have.** Selecting a node does nothing in the code today. Recommend building it: whole-line decorations for the selected nodes' ranges in the workflow file's editor, revealed only when off-screen, focus untouched (task 7; UX-27 amended). The alternative, changing or dropping the hint, weakens the step and needs `scope-change` plus an ADR.
3. **Where the hint sits.** The artboard puts it at the bottom left of a Split canvas that has no toolbar or minimap. The app keeps both, and a Split pane is about 430 px wide. Recommend the bottom left, stacked just above the toolbar, keeping toolbar and minimap in Split (recorded difference). The alternative is hiding the toolbar and minimap in Split, which is behaviour and was not asked for.
4. **Language label.** The artboard says "Groovy (Nextflow)". Recommend the existing `LANGUAGE_NAMES` ("Nextflow", "Markdown", "YAML" …), because strict-syntax Nextflow isn't Groovy (recorded difference).
5. **Read-only file reason and Make local copy** had their home in the removed strip. Recommend they go in the status line: the reason text plus Make local copy as `btn-link` (keeps `.code-pane-readonly` and `data-action`). The alternative is a slim info note above the editor only for read-only files.
6. **Severity filter on the Suggestions tab.** Recommend showing it on Problems only, because suggestions have a single severity.
7. **Keyboard access to group heads.** The collapse chevrons must be operable by keyboard (QA-10), and an existing test requires exactly one Tab stop in the list. Recommend heads join the list's roving focus: ArrowUp and ArrowDown reach them, Home and End go to rows. No new shortcuts; ADR 0101's grid role, Alt+Enter and resizing stay out.
8. **Filter semantics.** Recommend:
   - case-insensitive substring over message, path and rule;
   - tab badges and the status bar keep the totals, and group counts show the rows listed;
   - filter and collapse state live for the page session;
   - a focus request (details link) clears the filter and expands the group;
   - Escape still closes the panel from anywhere, filter included, and the text is kept.
9. **Message tooltip.** Recommend the shared `Tooltip` on the go button with the full message (shown on hover and focus). Native `title` is mouse-only.
10. **Problems header fill.** The artboard has no `--surface-2` header, but an F-708 e2e test asserts it. Recommend following the artboard and updating that assertion (ADR 0103: artboard wins).
11. **Theme button in read-only.** The artboard has none; ADR 0103 wants System reachable. Recommend keeping the icon button (recorded difference) and keeping `theme` in `READ_ONLY_ALLOWED`.
12. **Save state in read-only.** Recommend not rendering it, as the artboard shows, since read-only writes nothing. The `nf-builder` h1 stays but visually hidden, which keeps the heading for the existing tests and screen readers.
13. **Info icon on the read-only note.** The ReadOnly artboard has none; the design README's banner pattern has one. Recommend dropping it to match the artboard (12 px text, padding 8 12). Keep `tabIndex=-1` and focus-on-crossing; the artboard's `tabindex=0` is an extra the maintainer ruled out.
14. **Read-only column sizes.** Recommend the artboard's: details 280 px (from 296) at 640 to 1023 px, and a 200 px details row below 640 px (from 3fr/2fr). Existing F-703 checks (canvas ≥ 300 px, stacking) still hold at 390×844.
15. **Read-only Export without a project.** Recommend showing it disabled, as the wide header does. On failure, show an error toast; no dialog (ADR 0103).
16. **Storage banner in read-only.** Recommend keeping it when persistence is refused (IO-03) and granting persistence in the visual tests. The artboard doesn't show it, and stacking is the expected state.
17. **Recorded differences to list in ADR 0111:**
    - read-only status bar keeps UX-03's buttons, the types hint and the version ("1 error · 7 nodes" in the artboard);
    - the details column stays in Split (the CodeViews artboard drops it; UX-02);
    - the React Flow attribution (ADR 0103);
    - read-only details use the F-713 pane;
    - the unparsed-call node wording (ADR 0101);
    - the Problems artboard's selection tint on the activated row (the app tints the focused row only).
18. **Coordination with F-714**, which also edits `shell/status-bar.tsx` for the no-project storage line. Only `ProblemsGlyph` changes here. Recommend building task 2 after F-714 merges, or rebasing on it.
19. **Spec amendments** (user-visible): UX-03, UX-04 and UX-27 as in section 1's Docs. The main session writes them with ADR 0111. Nothing here touches a stored or exported format, dependencies, package boundaries or workflows.

Paths read: `/home/user/nf-builder/docs/plan/features.json`, `/home/user/nf-builder/docs/design/audit.md`, `/home/user/nf-builder/docs/design/artboards/{Problems,CodeViews,ReadOnly}.dc.html.txt` and their PNGs, `/home/user/nf-builder/docs/design/README.md`, `/home/user/nf-builder/docs/adr/0103-redesign-follow-up.md`, `/home/user/wt-f713/docs/adr/0106-builder-shell-decisions.md`, ADR 0107 (now on `main` as `/home/user/nf-builder/docs/adr/0107-dialog-bodies-and-new-project.md`), and the sources under `/home/user/wt-f713/apps/web/src/{problems,code,read-only,shell,views,canvas}`, `/home/user/wt-f713/packages/engine/src/problems/`, and `/home/user/wt-f713/e2e/{problems,read-only,view-modes,design-shell,design-builder,design-forms}.spec.ts`.

## Settled by the main session (2026-12-06)

All recommendations in section 4 accepted as written, including building the Split line highlight (point 2) and "Applied as written" (point 1). Order: build after F-714 merges (status-bar conflict, point 18), or rebase task 2 onto it. Maintainer direction: artboard parity only; the group-head roving focus (point 7) is kept only because QA-10 and the existing one-tab-stop test need it; no other keyboard additions.
