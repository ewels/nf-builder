# Plan: F-716, the meta.yml form, Files view and metro map to the MetaYml and FilesMetro artboards

I changed nothing in the repo. I read F-716 in `docs/plan/features.json`, its sections in `docs/design/audit.md`, the MetaYml and FilesMetro PNGs and `.dc.html.txt` sources in both themes, the "Metro map rendering" card of the States artboard, `docs/design/README.md` and `components.css`, ADRs 0097, 0103, 0106 (from `/home/user/wt-f713`) and 0107, and spec FI-20, FI-21, FI-50, FI-54, FI-55, UX-16, UX-27 and QA-10. I also read the code and tests the feature touches.

**Base:** main is now at d674c18, because F-712 (#113) merged while I was planning: `ui/dialog-frame.tsx` and `code/unified-diff.tsx` are on main. F-713 (#112) is not merged. This plan assumes F-713 is merged first, because it uses F-713's `views/panel-bar.tsx`, `ui/action-icons.tsx`, the left column switch and the details header. Branch `feat/F-716` from main after F-713 merges.

**ADR:** the next free number is 0110, as you corrected.

## Today (what is missing)

**meta.yml form** (`apps/web/src/module-spec/`):
- "Update from process" is a button that is always shown.
- Fields are stacked `.spec-field` blocks. Keywords, authors and maintainers are lists of text fields, each with a Remove button.
- Tools are a bordered block with a "New tool name" field and a plain Remove.
- The engine view (`ModuleSpecView.update`) says only whether Update is *available*, not whether the YAML *differs* from the process.

**Details pane** (`details/file-details.tsx`): shows only the path and the language, for example "YAML" or "Mermaid".

**Files panel** (`files/files-panel.tsx`, `file-tree.tsx`, `files.css`):
- The header is the project name plus three icon buttons; "Configuration" is a small plain button.
- Rows use the sans face, have a chevron column, and indent `(level-1)*16+4`.
- The `.files-hint` drop box is always visible.

**Metro map:**
- `assets/metro_map.mmd` opens as a code-only file tab: `modesFor` returns `[]` and `fileEditorOf` is markdown or code only.
- `metro/metro-map-view.tsx` shows the raw `.mmd` in a `<pre>` while drawing.
- There is no out-of-date banner or badge, no zoom or download, and no metro-specific details.

**Diffs:** `UnifiedDiff` always opens at the top of the file.

## Decisions to settle before building (my recommendation for each; record them in ADR 0110)

1. **When "Update from process" shows.** Step 1 says the banner appears only when inputs and outputs differ. Today, tests F-604 FI-21 (up to date: Confirm disabled), FI-22 (registry: disabled with reason) and ADR-0059 (malformed YAML: disabled) click the always-present "Update from process" button. **Recommend:** show the banner only when `view.update.differs`, with "Review update" opening the same dialog. Keep "Update from process" as a ghost small button in the head of the Inputs card. The artboard cuts off before Inputs, so this doesn't contradict it, and FI-21 still has an entry point with its disabled reason as the tooltip. The FI-21 and FI-22 tests then stay unchanged.
2. **The "differs" signal.** **Recommend** an engine field: `ModuleSpecView.update` becomes `{ available: true; definition: string; differs: boolean }`. `differs` is `planModuleSpecUpdate(...).before !== .after`, with any `EditRefusal` caught as `false`. This changes the worker protocol only, not a stored format.
3. **Tool fields.**
   - The artboard order is Description, Homepage, Documentation, Licences, DOI, Identifier.
   - The app also edits `tool_dev_url` ("Development URL"). **Recommend** keeping it after Documentation as a recorded difference: dropping it would hide data the schema allows.
   - Licences moves to fourth place.
4. **"+ Add tool" with no name field.** **Recommend:** the button shows an inline form row at the end of the Tools card: label "Name", input `aria-label="New tool name"`, Enter adds, Escape cancels, and focus goes into the input. This keeps the old label, and nothing in the existing e2e depends on it.
5. **Chip input details** (not set by ADR 0103):
   - Enter or comma adds, trimmed.
   - A comma-separated paste adds each part.
   - Empty values and exact duplicates are ignored.
   - Backspace on an empty field removes the last chip.
   - Blur keeps the draft in the field and does not commit it (the steps name only Enter and comma).
   - Each chip has an `×` named "Remove <value>".
   - **Recommend** this set.
6. **Inputs, Outputs and Topics.** The artboard doesn't show them; FI-20 requires them. **Recommend:** wrap each in the same `.card` with a `.caps` head. Rows are unchanged, apart from the Update button in the Inputs head (point 1).
7. **Problem note in the meta.yml details pane.**
   - One diagnostic: "1 problem: <message>".
   - More than one: "N problems".
   - None: no note (the artboard shows only the problem case).
   - Warning tint, as in the artboard, from `useProblems` diagnostics whose `path` matches.
   - **Recommend** this set.
8. **Files header.**
   - UX-16 requires an upload action, and the artboard shows only New file and New folder. **Recommend** keeping "Upload files" as a third outline icon button, as a recorded difference (the spec wins).
   - Remove the project-name heading; the header switcher carries the name.
   - When there is no root `nextflow.config`, Configuration is hidden (UX-16) and the icon buttons sit at the right.
9. **Tree chevrons.**
   - The artboard has no chevrons: indent 8 px plus 16 px per level, a folder or file icon, sans folder names, mono file names, 12.5 px.
   - **Recommend** matching it: drop the chevron column and keep `aria-expanded` and the click toggle.
   - Alternative: keep the chevrons as a recorded difference.
   - Either way, `.nf-builder/` stays listed, as UX-16, ADR 0055 and `e2e/files.spec.ts` require (a recorded difference from the artboard).
10. **Where the drop text shows.** **Recommend:** the `.files-hint` box (dashed accent, existing copy) renders only while `dropFolder !== null`. The host `[data-file-drop]` fills the column height so the space below the tree still accepts drops. Tests that drop on `.files-hint` drop on `[data-file-drop]` instead.
11. **The metro map view.**
    - `fileEditorOf("assets/metro_map.mmd")` returns a new `"metro"`.
    - Modes are Preview, Split and Code; the tab opens in Preview, and read-only shows Preview only.
    - This amends FI-55 ("The `.mmd` opens in Monaco like any other file") and UX-27. The amendment needs ADR 0110 and spec edits.
12. **What Preview shows.**
    - The stored `docs/images/metro_map.svg` through the existing blob-URL path.
    - The legend is nf-metro's own, inside the SVG. Drawing an HTML legend would duplicate it.
    - The SVG uses nf-metro's light background in both app themes (one stored file, no second render).
    - With no SVG: an empty state saying why. Either "Add a process to the entry workflow to draw the metro map.", or for an unmarked map "This map wasn't made by nf-builder, so it isn't drawn here.", with the `.mmd` still open in Code.
    - **Recommend** this set, with the nf-metro drawing and the light SVG in dark recorded as differences from the artboard mock.
13. **Banner and badge rule.** **Recommend:** show both only while a diagnostic with `action.kind === "regenerateMetroMap"` exists. That is `metro-out-of-date`, which already means "hand-edited and the entry workflow changed since", so the artboard copy "The entry workflow changed since this map was drawn." is accurate. "Regenerate…" calls `projectStore.showDialog({ kind: "regenerate-metro" })`; it is hidden in read-only.
14. **Details copy for `metro_map.mmd`** (the artboard's "Lines follow the publish targets" is not what ADR 0097 builds). **Recommend**, by state:
    - marked and current: "Drawn from the entry workflow by nf-metro. Each line runs to a final step."
    - hand-edited: "Edited by hand, so it no longer follows the canvas."
    - no marker: "Not made by nf-builder, so it isn't redrawn."
    - Then "Regenerate…" (secondary, full width, hidden in read-only) and "About nf-metro" (`https://github.com/seqeralabs/nf-metro`, new tab).
15. **Loading copy.**
    - The States artboard shows a spinner, "Drawing the metro map…" and "First run loads nf-metro (about 17 MB), then it is cached."
    - ADR 0097 and `metro/runtime.ts` `LOADING_TEXT` say "about 10 MB", and ADR 0097's Consequences say the site grows by 17.2 MB.
    - **Recommend:** spinner plus "Drawing the metro map…" in every busy state. Add the size hint only while `status === "loading"` (cold boot). Use the measured transfer size from F-607's e2e (it logs bytes over 10 MB) once the main session or the researcher confirms it.
    - This supersedes ADR 0097's boot-text line, so record it in ADR 0110.
16. **Scroll to the first change (the F-712 review follow-up).**
    - `UnifiedDiff` scrolls its own region, never the page or dialog, so the first add or delete row sits three rows below the top, or at the top if it is earlier.
    - This applies to Update meta.yml and Regenerate metro map, and keeps the whole-file diff of ADR 0107.
    - The two F-712 dialog baselines (`dialog-update-meta-yml-*` and `dialog-regenerate-metro-*`) change. They are replaced from CI artifacts, not weakened.
17. **The cut-off map in the workflow details pane.** The cause is not confirmed from code, because capture 33 is not conclusive.
    - **Recommend:** task 9 first reproduces it with the samplesheet-multiqc SVG at 1440×900 on the F-713 layout. If the cause isn't obvious, ask `researcher`.
    - Acceptance: the image keeps its aspect and fits the column width; the details column scrolls; after `scrollIntoViewIfNeeded` the image's box is fully inside the column's visible box.
18. **Download name.** `metro_map.svg`, the stored text including the nf-builder marker comment. **Recommend** this; the marker is harmless.
19. **Other recorded differences in ADR 0110:**
    - sample data in the screenshots;
    - the Development URL field;
    - the Upload button;
    - `.nf-builder/` in the tree;
    - the nf-metro drawing;
    - the light SVG in dark;
    - the Inputs, Outputs and Topics cards below Tools.

Maintainer items under AGENTS.md "Decide and record":
- **No new runtime dependency.**
- **No change to package boundaries.**
- **No change to stored or exported formats.**
- **No workflow edits.**
- **Spec:** FI-55 and UX-27 change (and FI-20's wording if point 1 is adopted). This needs ADR 0110, `Accepted (agent)`, listed in `docs/adr/README.md`. Per CLAUDE.md the main session writes the ADR, spec and `progress.md`.

## Files

**Engine**
- `packages/engine/src/module-spec/types.ts`:
  ```ts
  readonly update:
    | { readonly available: true; readonly definition: string; readonly differs: boolean }
    | { readonly available: false; readonly reason: string };
  ```
- `packages/engine/src/module-spec/view.ts`: compute `differs` (point 2).

**Web, new files**
- `apps/web/src/ui/chip-input.tsx`:
  ```ts
  export interface ChipInputProps {
    readonly id?: string; readonly describedBy?: string;
    readonly label: string;            // field name, e.g. "Keywords" (group name)
    readonly placeholder: string;      // "Add keyword"
    readonly values: readonly string[];
    readonly disabled?: boolean;
    readonly onChange: (values: readonly string[]) => void;
  }
  export function ChipInput(props: ChipInputProps): JSX.Element;
  /** Pure: what a key does to the draft and the chips; null when the key is not handled. */
  export function chipKey(key: string, draft: string, values: readonly string[]):
    { readonly values: readonly string[]; readonly draft: string } | null;
  export function addChips(text: string, values: readonly string[]): readonly string[];
  ```
  - Markup: a `role="group"` named by `label` containing `ul` of `.chip` and an `<input>`.
  - CSS for `.chip` (22 px pill, from components.css) and `.chip-input` (input-looking box, min-height 32, wrap, padding 4 6, gap 4).
  - The CSS goes in `ui/controls.css`.
- `apps/web/src/ui/notice.tsx`, a full-width tinted note (design README "Full-width tinted notes"):
  ```ts
  export function Notice(props: { tone: "info" | "warning" | "danger"; icon?: boolean; children: ReactNode; action?: ReactNode }): JSX.Element;
  ```
  - The meta.yml banner and the metro banner use it.
  - It is not a live region (persistent state).
- `apps/web/src/metro/metro-pane.tsx`:
  ```ts
  export interface MetroPaneViewProps {
    readonly svgUrl: string | null; readonly status: MetroStatus; readonly message: string | null;
    readonly stations: number; readonly marked: boolean; readonly foreign: boolean;
    readonly outOfDate: boolean; readonly readOnly: boolean;
    readonly onRegenerate: () => void; readonly onDownload: () => void;
  }
  export function MetroPaneView(p: MetroPaneViewProps): JSX.Element;   // presentational
  export function MetroPane({ path }: { path: string }): JSX.Element;  // reads metro + problems stores
  ```
  - Layout: banner at top (left 24, right 24, top 16); the image centred and fitted (`object-fit: contain`, max 100% of the pane) and scaled by zoom inside a scrolling stage; a `.metro-toolbar` at bottom left 12/12 with IconButtons "Zoom out", "Zoom in" and "Download SVG".
  - While busy: `MetroDrawing` (below).
- `apps/web/src/metro/zoom.ts`:
  ```ts
  export const METRO_ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3] as const;
  export function zoomStep(z: number, dir: 1 | -1): number;  // clamps; buttons disable at the ends
  ```
- `apps/web/src/metro/use-svg-url.ts`: `export function useSvgUrl(svg: string | null): string | null;`. This is the blob-URL logic moved out of `MetroMapView`, revoked on change and unmount.
- `apps/web/src/metro/metro-drawing.tsx`: `export function MetroDrawing({ firstRun }: { firstRun: boolean }): JSX.Element;`. It is `LoadingState` with "Drawing the metro map…" and, when `firstRun`, the size hint.
- `apps/web/src/metro/metro-details.tsx`: `export function MetroFileDetails(): JSX.Element;` (copy per point 14).
- `e2e/design-files-metro.spec.ts` (new) and helpers added to `e2e/metro.ts`:
  ```ts
  export function markedSvg(svg: string, mmdText: string): string; // inserts the ADR 0097 marker after the XML declaration (mirror engine metro/svg.ts withSourceMarker)
  export function staleMarkedMmd(body: string): string;            // marker hash of other text: hand-edited AND out of date
  export async function openMetroFixture(page: Page, opts?: { outOfDate?: boolean; svg?: boolean }): Promise<void>;
  ```
  `openMetroFixture` opens the samplesheet-multiqc template files plus `assets/metro_map.mmd` (from `packages/engine/test/metro/templates/samplesheet-multiqc.mmd`, optionally with a stale marker) plus `docs/images/metro_map.svg` (the golden SVG, `markedSvg` against the exact `.mmd` text, so it is current and nothing renders).

**Web, changed files**
- `module-spec/module-spec-pane.tsx`:
  - Remove `ListEditor`.
  - `ModuleSpecForm` order: the read-only `.spec-banner` (unchanged); the update `Notice` (info, "Inputs and outputs differ from the process. Update them from main.nf?", action `btn-secondary btn-sm` "Review update") when `update.available && update.differs && !readOnly`; then the cards.
  - Module card: `section.card aria-label="Module"` with `.caps` "Module", then `FormRow`s for Name (`input-mono`), Description (textarea, about 52 px), and Keywords, Authors and Maintainers as `ChipInput` with "Add keyword", "Add author" and "Add maintainer".
  - Then `ToolRows`, then three cards for Inputs (head carries "Update from process"), Outputs and Topics.
  - The layout box is max-width 760, centred, background `--bg`, padding 16 20, gap 14.
  - Keep the "Loading the form…" fallback and `data-spec-state`.
- `module-spec/param-rows.tsx`:
  - `CommitInput` gains `id?: string` and `placeholder?: string`.
  - Empty optional fields in the Module and Tools cards get the placeholder "Not set".
- `module-spec/tool-rows.tsx`:
  - `section.card aria-label="Tools"`; head row (bordered bottom, padding 10 16): `.caps` "Tools" plus a ghost small accent "Add tool" with the `plus` ActionIcon (point 4).
  - Per tool (padding 8 16): mono 600 name, then a ghost small danger-text "Remove tool" with the `trash` icon, `aria-label="Remove tool <name>"`.
  - Then `FormRow`s in the order of point 3. Keep the `aria-label`s "<Label> of <tool>".
- `module-spec/module-spec.css`: card, head and tool styles. Tool rows use `grid-template-columns: 132px minmax(0,1fr)`, as the artboard does. Remove the `.spec-field`, `.spec-section ul`, `.spec-tool-field` and `.spec-add` rules that are no longer used.
- `ui/dialog.css` → `ui/base.css`: move `.card`, `.caps` and `.mono` to the shared sheet, since they are now used outside dialogs. Check F-713's copy of `dialog.css` when merging.
- `details/file-details.tsx`:
  - `FileDetailsView` gains `kindLabel?: string` and `extra?: ReactNode`.
  - The head becomes a mono 600 path (break-all) and a `.hint` kind line.
  - `FileDetails` sets the kind to "Module spec (YAML)" when `isModuleSpecPath(path)`, with the problem note (point 7), and to "Metro map (nf-metro)" with `<MetroFileDetails/>` when `path === METRO_MMD_PATH`.
- `details/details.css`: the note style (warning tint, 8 10 padding, radius 6, 12 px) and the fix for the cut-off map (point 17).
- `files/files-panel.tsx`:
  - The `files-header` row: Configuration (`btn btn-secondary btn-sm`, flex 1, gear glyph) when `onOpenConfig`, then New file, New folder and Upload files as `IconButton size="sm" variant="outline"`.
  - Drop `projectName` and the `<h3>`.
  - `.files-hint` renders only when `dropTarget !== null`.
  - The host fills the column.
- `files/file-tree.tsx`: no chevron (point 9); `paddingInlineStart: 8 + (level-1)*16`; names in `.mono` for files and sans for folders, 12.5 px; icon 16 px, `--text-subtle`, accent when selected.
- `files/files.css`: `.file-row` height 26 and `.tree-row` colours; `.files-header` (column, padding 10 10 8, gap 8); tree padding 6, row gap 1.
- `shell/icons.tsx`: add the `settings` (gear) glyph, using the path from the artboard: `M8 5.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4`. Add `info` (`M8 2a6 6 0 110 12A6 6 0 018 2zM8 7.5v3.5M8 5v.5`).
- `ui/action-icons.tsx` (F-713): add `minus: <path d="M3 8h10" />`.
- `files/file-kinds.ts`: `type FileEditor = "markdown" | "metro" | "code"`; `fileEditorOf` returns `"metro"` for exactly `METRO_MMD_PATH`.
- `views/view-mode.ts`: `export const METRO_MODES = MARKDOWN_MODES` (Preview, Split, Code); `modesFor` returns it for metro.
- `canvas/canvas-store.ts` `fileTabFor`: default mode `"preview"` for markdown or metro.
- `views/tab-panel.tsx` (F-713 version): `shownFileMode` treats metro like Markdown; the visual pane for a metro file tab is `<MetroPane key={`metro:${session}:${tab.path}`} path=…/>`.
- `views/panel-bar.tsx` (F-713): after the breadcrumb, `<span className="badge badge-warning">Out of date</span>` (margin-left 8) when the tab is the metro file and the out-of-date diagnostic exists.
- `metro/metro-map-view.tsx`: use `useSvgUrl`; while `loading` or `rendering`, show `<MetroDrawing firstRun={status === "loading"}/>` instead of the `<pre>`. Keep the `<pre>` only when idle with no SVG (FI-55); keep the `img.metro-map-image` class and alt text.
- `metro/runtime.ts`: `LOADING_TEXT` per point 15, or drop it if `MetroDrawing` owns the copy.
- `metro/metro.css`: pane, stage, toolbar and banner position.
- `code/unified-diff.tsx`: a `useLayoutEffect` on `rows` sets `section.scrollTop` to put the first `.diff-add` or `.diff-del` 3 rows (60 px) below the top. Use `row.offsetTop` relative to the section; no `scrollIntoView`.
- Tests whose locators follow the new layout. These are not weakened: each keeps its assertion.
  - `e2e/module-spec.spec.ts`: the "Keywords 1" and "Authors 1" values become chips "count" and "@nf-builder" with "Remove count"; the Keywords, Authors and Maintainers regions become groups.
  - `e2e/design-fixes.spec.ts` F-710 step 7: `.spec-tool-field` becomes the tool's `.form-row`; the geometry checks stay.
  - `e2e/files.spec.ts`: drops go to `[data-file-drop]`; the F-210 tab-order test adds "Configuration" first if its fixture has a root `nextflow.config`.
  - `apps/web/test/files-panel.test.tsx` (the hint at rest, line 58).
  - `apps/web/test/metro/metro-map-view.test.tsx`: the "shows the .mmd text… progress" case becomes "idle shows .mmd; busy shows the spinner".

## Tests (write them first; each fails without its change)

Unit tests (vitest, `apps/web/test/` and `packages/engine/test/`):
- `packages/engine/test/service/module-spec.test.ts`: "F-716 step 1 FI-21: moduleSpecView says the meta.yml differs from the process (f604-inputs) and not when up to date (f604-start)". Asserts `update.differs` true for inputs, false for start, and that the field is absent when unavailable.
- `apps/web/test/chip-input.test.tsx`:
  - "F-716 step 1 ADR-0103 FI-20: Enter and comma add a trimmed chip, a pasted 'a, b' adds two, empty and duplicate values are ignored, Backspace on an empty field removes the last chip and Backspace in text does not". Tests `chipKey` and `addChips`.
  - "F-716 step 1 QA-10: chips render in a group named by the field, each with a Remove <value> button, and the field has the placeholder".
- `apps/web/test/module-spec-form.test.tsx` (new, renders `ModuleSpecForm` with a fake view):
  - "F-716 step 1 FI-20 FI-21: the update banner shows only when update.differs, Review update calls onUpdate; Module and Tools are cards with form rows; empty tool fields show 'Not set'; Tools head has Add tool; each tool has Remove tool".
  - "F-716 step 1 FI-21: Update from process stays in the Inputs head, disabled with the reason when unavailable".
- `apps/web/test/file-details.test.tsx`:
  - "F-716 step 2 FI-20: a meta.yml shows 'Module spec (YAML)' and '1 problem: <message>'; with none, no note".
  - "F-716 step 4 FI-55: assets/metro_map.mmd shows 'Metro map (nf-metro)', where it comes from, Regenerate… and About nf-metro; read-only has no Regenerate…".
- `apps/web/test/files-panel.test.tsx`:
  - "F-716 step 3 UX-16: Configuration is a full-width button with the gear before New file, New folder and Upload files; no project-name heading".
  - "F-716 step 3 UX-16: the drop text renders only while a drag is over the panel".
  - "F-716 step 3 UX-16 QA-10: tree rows have no chevron, mono file names, folder and file icons, indent 8 + 16 per level, aria-expanded kept".
- `apps/web/test/view-mode.test.ts`: "F-716 step 4 UX-27 FI-55: assets/metro_map.mmd offers Preview, Split and Code; another .mmd offers none".
- `apps/web/test/file-kinds.test.ts`: "F-716 step 4: fileEditorOf is 'metro' only for assets/metro_map.mmd".
- `apps/web/test/tab-panel.test.tsx`: "F-716 step 4 UX-27 UX-04: a metro tab shows the metro pane in Preview, pane then code in Split, code in Code; read-only shows the pane only".
- `apps/web/test/metro/metro-pane.test.tsx`:
  - "F-716 step 4 FI-52 FI-55: the banner with Regenerate… shows only when out of date and not read-only; the toolbar has Zoom out, Zoom in and Download SVG; zoom disables at the ends; busy shows the spinner and 'Drawing the metro map…', never the .mmd text".
  - Plus `zoomStep` cases.
- `apps/web/test/metro/metro-map-view.test.tsx`: "F-716 step 4 FI-55: while loading or rendering the details map shows the spinner and 'Drawing the metro map…' and no <pre>; idle with no SVG shows the .mmd".
- `apps/web/test/unified-diff.test.tsx`: "F-716 ADR-0107 FI-21: the region scrolls to the first changed row". Stub `offsetTop` and `scrollTop` on the elements, then assert `scrollTop` is the first change's offset minus 60, and 0 when it is near the top.

End-to-end tests (Chromium). Every e2e test waits for `[data-spec-state="ready"]` (past "Loading the form…") and for the metro pane's `data-metro-status="idle"` before measuring.
- `e2e/module-spec.spec.ts`:
  - "F-716 step 1 FI-20 ADR-0103: in f604-inputs the meta.yml form shows the update banner with Review update, which opens the Update dialog; in f604-start there is no banner".
  - "F-716 step 1 FI-20: typing 'qc,' and 'reads' Enter adds two keywords and Backspace removes the last, each one undo step, and the YAML keywords list matches". Checks `projectFile` and `historyStatus`.
  - "F-716 step 1 FI-20: + Add tool then a name and Enter adds a tool; Remove tool removes it".
- `e2e/design-files-metro.spec.ts`:
  - For both schemes, "F-716 step 1 QA-10 in <scheme>: the meta.yml layout". Concrete items to measure:
    - the banner is above the Module card, with info tint (`tokenColour --info-subtle`) and the button at its right edge;
    - the Module and Tools cards each have a `.caps` head;
    - in every form row the label's x is the same and the control starts 144 px (132 + 12) after the row's left edge;
    - the Name input font is the mono family;
    - each chip is 22 px tall with a "Remove <value>" button inside the field box;
    - "Add tool" sits at the right end of the Tools head, in the accent colour;
    - "Remove tool" is on the tool name's line, in `--danger-text`;
    - at least one empty field has the placeholder "Not set";
    - the content column is at most 760 px wide and centred in the pane;
    - axe passes on the pane.
  - "F-716 step 2 FI-20: the meta.yml details show the mono path, 'Module spec (YAML)' and the warning-tinted problem note".
  - For both schemes, "F-716 step 3 UX-16 QA-10 in <scheme>: Files layout":
    - the Configuration button spans the row minus the icon buttons, contains the gear svg and has its left edge at the column padding (10 px);
    - New file, New folder and Upload files are 24 px outline icon buttons on the same row;
    - every treeitem is 26 px tall;
    - file names use the mono family and folders the sans family;
    - each level indents 16 px more than its parent (icon x);
    - the selected row uses `--accent-subtle`;
    - there is no `.files-hint` at rest; after dispatching `dragenter` with Files on `[data-file-drop]` it is visible, and it is gone after `dragleave`;
    - axe passes on the Files panel.
  - For both schemes, "F-716 step 4 FI-52 FI-55 UX-27 in <scheme>: metro map view" (uses `openMetroFixture({ outOfDate: true })`):
    - opening `assets/metro_map.mmd` from the tree shows `radio` Preview checked, then Split and Code;
    - the panel bar has the "Out of date" badge in warning tint;
    - the banner text is the artboard copy, and "Regenerate…" opens the "Regenerate metro map" dialog;
    - the image is visible with a blob: src and nonzero `naturalWidth`;
    - Zoom in grows the image width by the step ratio; Zoom out restores it;
    - "Download SVG" triggers a `download` named `metro_map.svg` whose content equals the stored SVG;
    - Split shows the pane and Monaco; Code shows Monaco only;
    - the details pane shows "Metro map (nf-metro)", the source sentence, the Regenerate… button and the About nf-metro link (`href` as recorded);
    - axe passes.
  - "F-716 step 4 FI-54: while the metro map is drawn the view and the details show the spinner and 'Drawing the metro map…', not the .mmd text":
    - Seed a marked `.mmd` with no SVG and hold requests under `/metro/` with `page.route` (never fulfilled).
    - Assert `role=status` contains the copy; `pre.metro-map-source` has count 0 in both places; the size hint is shown.
  - "F-716 step 4 FI-55: the map in the entry workflow's details pane is not cut off":
    - samplesheet-multiqc with the current SVG at 1440×900 and nothing selected;
    - `img.metro-map-image` keeps its natural aspect (within 1%), its width ≤ the column's content width, its height ≤ the column's `clientHeight`;
    - after `scrollIntoViewIfNeeded` its box is inside the column's visible box.
- `e2e/dialogs-design.spec.ts`: "F-716 ADR-0107 FI-21 FI-52: Update meta.yml and Regenerate metro map open their unified diff scrolled to the first changed row, whole file kept". Uses the existing `openUpdateMeta` and `openRegenerate`:
  - the first `.diff-add, .diff-del` box lies inside the `.unified-diff` region's box;
  - the first `.ln` row is line 1 (the whole file, found by `evaluate` on the DOM, not by visibility);
  - for Update, `scrollTop > 0`.

**@visual** (`e2e/design-files-metro.spec.ts`, `test.describe` tagged `VISUAL_TAG`):
- One test, "F-716 step 5 @visual: meta.yml form, Files view and metro map in light and dark".
- It loops over `SCHEMES` with `freshPage(browser, testInfo, scheme, WIDE)` and collects every mismatch into `failures` with the local `baseline` helper (blur the active element, expect no tooltip, `expectBaseline` in `try`/`catch`, push the error). It ends with `expect(failures, failures.join("\n")).toEqual([])`.

| Baseline | Shot | Compare with |
|---|---|---|
| `design-meta-yml-page-{light,dark}.png` | Full window 1440×900. f604-inputs, Files view open, meta.yml selected and its tab in Form, banner shown, details with "Module spec (YAML)" and the problem note. Wait for `[data-spec-state="ready"]` and the problems count to settle. | `MetaYml-light.png` and `MetaYml-dark.png` |
| `design-files-metro-page-{light,dark}.png` | Full window. `openMetroFixture({ outOfDate: true })`, Files view, `assets/metro_map.mmd` selected and its tab in Preview: Out of date badge, banner, map, toolbar at bottom left, details "Metro map (nf-metro)". Wait for `img.naturalWidth > 0` and `data-metro-status="idle"`. | `FilesMetro-light.png` and `FilesMetro-dark.png` |
| `design-metro-drawing-{light,dark}.png` | Target the metro pane while drawing (requests held; animations are disabled, so the spinner is still). | States artboard, "Metro map rendering" card |
| `design-files-drop-{light,dark}.png` | Target the Files panel during a file drag over the top (hint visible). | `docs/design/README.md` "Tree (Files)" (no PNG; a regression check) |

Existing baselines that change on purpose and get new CI artifacts:
- `design-forms.spec.ts` `design-meta-yml-*` (F-709);
- `dialogs-design.spec.ts` `dialog-update-meta-yml-*` and `dialog-regenerate-metro-*` (point 16);
- `files.spec.ts` `files-view-registry-error`.

Baselines come only from CI (ADR 0021). Before merge, the main session compares each new PNG side by side with the artboard PNG named in the table, and records the remaining differences in ADR 0110.

## Tasks (in order; each ends with `pnpm check` green plus its command)

1. **Engine `differs`.** `types.ts`, `view.ts` and the engine unit test.
   - Done when: `pnpm --filter @nf-builder/engine test -- module-spec`
2. **Shared parts.** `ui/chip-input.tsx` with `chipKey` and `addChips`; `.chip` and `.chip-input` CSS; `ui/notice.tsx`; the `settings` and `info` glyphs; the `minus` ActionIcon; move `.card`, `.caps` and `.mono` to `ui/base.css`; `chip-input.test.tsx`.
   - Done when: `pnpm vitest run apps/web/test/chip-input.test.tsx`
3. **meta.yml Module card, chips and banner.** `module-spec-pane.tsx`, `param-rows.tsx` (`id` and `placeholder`), CSS. Write `module-spec-form.test.tsx` and update the locators in `e2e/module-spec.spec.ts`.
   - Done when: `pnpm vitest run apps/web/test/module-spec-form.test.tsx && pnpm test:e2e -- --grep "F-604|F-716 step 1"`
4. **Tools card and the Inputs, Outputs and Topics cards** (Add tool inline row, Remove tool, field order, Update from process in the Inputs head). Update the locator in `e2e/design-fixes.spec.ts` F-710 step 7.
   - Done when: `pnpm test:e2e -- --grep "F-604|F-710 step 7|F-716 step 1"`
5. **meta.yml details.** `file-details.tsx` head, kind label, problem note; `details.css`; unit and e2e tests for step 2.
   - Done when: `pnpm vitest run apps/web/test/file-details.test.tsx && pnpm test:e2e -- --grep "F-716 step 2"`
6. **Files panel.** Header row, tree rows, drop hint only while dragging, CSS. Update `files-panel.test.tsx` and the drop targets and tab order in `e2e/files.spec.ts`; add the F-716 step 3 tests.
   - Done when: `pnpm vitest run apps/web/test/files-panel.test.tsx && pnpm test:e2e -- --grep "F-210|F-318|F-716 step 3"`
7. **Metro tab routing.** `file-kinds.ts`, `view-mode.ts`, `fileTabFor`, `tab-panel.tsx`, the `MetroPane` shell (image plus states), `useSvgUrl`, `MetroDrawing`; unit tests for view-mode, file-kinds, tab-panel and metro-pane (routing and states).
   - Done when: `pnpm vitest run apps/web/test/view-mode.test.ts apps/web/test/file-kinds.test.ts apps/web/test/tab-panel.test.tsx apps/web/test/metro`
8. **Metro view chrome.** Out-of-date `Notice` plus Regenerate…, the `PanelBar` badge, the zoom and download toolbar, `zoom.ts`; the e2e helpers in `e2e/metro.ts` and the "F-716 step 4 … metro map view" test.
   - Done when: `pnpm test:e2e -- --grep "F-716 step 4|F-607"`
9. **Metro details and loading.** `MetroFileDetails`, the spinner in `MetroMapView`, the cut-off fix (reproduce first, point 17), the updated `metro-map-view.test.tsx`, and the drawing and not-cut-off e2e tests.
   - Done when: `pnpm vitest run apps/web/test/metro && pnpm test:e2e -- --grep "F-716 step 4|F-607"`
10. **Unified diff scroll.** `unified-diff.tsx` plus its unit test and the `dialogs-design.spec.ts` test.
    - Done when: `pnpm vitest run apps/web/test/unified-diff.test.tsx && pnpm test:e2e -- --grep "F-712 step 4|F-716 ADR-0107"`
11. **@visual.** The F-716 step 5 test in `e2e/design-files-metro.spec.ts` (four shots × two schemes, collecting failures).
    - Done when: `pnpm test:e2e -- --grep "F-716"`. The new baselines fail locally by design until the CI artifact is committed. Never run `--update-snapshots`.
12. **Docs (main session).** ADR 0110 `Accepted (agent)` covering points 1 to 19, listed in `docs/adr/README.md`. Amend FI-55 and UX-27 (and FI-20 per point 1) in `docs/spec/`. Add notes to F-716 in `features.json`, add a `progress.md` entry, and fill the PR template.
    - Done when: `pnpm check`

Finish with `pnpm check`, `pnpm test:corpus` (not needed: no parser, model or printer change) and `pnpm test:e2e -- --grep F-716`. Then CI baselines and the side-by-side comparison, then `passes: true`.

## Open points and gaps in the feature text

- Points 1 to 19 above need the main session's call before task 3. The ones that change spec or ADR text are 1, 11, 12, 15 and 16.
- **The feature doesn't say:**
  - how Add tool collects a name (point 4);
  - what Preview shows without a drawable SVG (point 12);
  - which details copy fits ADR 0097's lines (point 14);
  - the cause of the cut-off map (point 17);
  - whether the Inputs, Outputs and Topics sections change at all (point 6).
- **The size in the loading hint** (10 MB or 17 MB) needs a measurement before the copy is final.
- **Order:** F-716's Files and details changes touch `files/*`, `details/file-details.tsx` and `details.css`. F-713 also edits `details.css`, and F-717 may touch `views/` and the status bar. Coordinate if F-717 runs in parallel; the files don't overlap otherwise.
- **The artboard's `rnaseq-lite` sample data** is ignored in the comparison.
- **Lessons applied:** every multi-shot @visual test collects failures; every e2e test waits past "Loading the form…" and for the metro idle status; each artboard gets concrete layout measurements, not just token checks. The React Flow "10%" fit padding lesson doesn't apply: the metro preview is an `<img>` fitted with CSS, not React Flow.

## Settled by the main session (2026-12-06)

All 19 recommendations accepted as written. Point 9: drop the chevrons (match the artboard). Point 15: measure the cold-boot transfer in task 9 (F-607 e2e logs bytes) and use the measured figure, rounded to whole MB. Maintainer direction: artboard parity only; no keyboard extras beyond what the plan already lists for existing behaviour.
