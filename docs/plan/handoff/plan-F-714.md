# Plan: F-714 welcome page, project list, and the empty, loading and error states (Welcome and States artboards)

## Context

**References:**
- `docs/design/artboards/Welcome.dc.html.txt` and `Welcome-{light,dark}.png`
- `docs/design/artboards/States.dc.html.txt` and `States-{light,dark}.png`
- `docs/design/components.css`: `.card`, `.card-pick`, `.btn-link`, `.status-bar`, `.caps`
- `docs/design/README.md`: "Empty, loading and error states" and "Banner and inline note"
- `docs/design/audit.md`: the "Welcome" and "Empty, loading and error states" sections
- ADR 0103, and ADR 0102 (skeletons, Retry and Reload stay out)

Web paths below are under `/home/user/nf-builder/apps/web/src/`.

**What the artboards ask for:**
- **Welcome page:**
  - Grid `minmax(0,560px) 400px`, gap 48, centred, padding 40.
  - 44 px mark, h1-sized 28/36 600 title, a 15/22 muted lead line.
  - Three `card card-pick` tiles, each with a 20 px accent icon, a 600 title and a hint.
  - The hint line under the tiles.
- **Projects card:**
  - 400 px. The head is an h2 at 15/600 with the count as a hint.
  - Rows: name at 500, then "Opened … · N files", then a `btn-secondary btn-sm` Open. The first row has a `--surface-2` tint.
  - The footer has two `btn-link` 12 px buttons.
- **Status bar:** "Nextflow 26.10" at the left, "Storage: 2.1 MB of 10 GB used" at the right.
- **States:**
  - The tile is 40 px, radius 10, `--surface-sunken` and `--text-subtle`, with no border.
  - The title is 13 px/600 and the text is `.hint`.
  - Loading puts the spinner above a muted line, gap 10.
  - The import error is a `--danger-subtle` note with an icon, the title "Repository not found" and one line. Under it sit `btn-secondary btn-sm` "Change repository" and a ghost "Open on GitHub" with the external-link icon.
- **Out of scope:**
  - Canvas error, templates failed, metro rendering, skeletons and the storage-full banner. These belong to ADR 0102 or F-713.

### Dependencies (must branch after F-712 and F-713)
- **F-712:** `features.json` makes F-714 depend on it. F-714 also needs these from F-712:
  - the `"restore"` route, which the "Restore backup" link opens;
  - the New project dialog with no project list. Its `projects`, `currentId` and `onOpen` props are gone from `project/project-controls.tsx`, which F-714 splits;
  - its rewrite of `project/import-section.tsx`, where F-714 replaces the error block;
  - `.dialog-note.is-danger`;
  - its UX-60 and IO-04 amendments, which F-714 amends again.
- **F-713:** it rewrites the files F-714 changes most:
  - `shell/app-header.tsx`, `app-shell.tsx`, `shell/status-bar.tsx`, `registry/registry-section.tsx` (heading "Registry", "Type to search modules and plugins. Snapshot from <d Mon yyyy>.") and `project/project-switcher.tsx`;
  - `.app-notices` and `StorageNotice`, `ui/action-icons.tsx`, and `e2e/projects.ts` and the other e2e helpers;
  - its fit floor (`canvas/viewport.ts` `flooredViewport`), which the empty-workflow viewport sits beside.
- Starting F-714 in parallel with either would mean conflicts in most of its files. **Recommendation: branch `feat/F-714` from `main` after both PRs merge.**
- ADR number: 0106 is F-713's and 0107 is F-712's, so F-714 most likely takes **0108**. Check at write time.

## 1. Files

### Engine (`packages/engine`)
- New `src/canvas/empty.ts`: `export function isEmptyWorkflow(projection: Projection): boolean`.
  - True when no node has kind `call`, `chain`, `factory` or `code`. Only params, output, take and emit are left.
  - Export it from `src/index.ts`.

### Worker and storage
- `workspace/project-db.ts`: `ProjectDb.fileCounts(): Promise<ReadonlyMap<string, number>>`.
  - It reads `files` with `getAllKeys()` (`[projectId, path]`, no contents).
  - Paths under `.nf-builder/` are left out (open point 5).
- `workspace/types.ts`: `WorkspaceApi.projectFileCounts(): Promise<Readonly<Record<string, number>>>`.
- `workspace/workspace.ts`: implements it inside `serial`. `engine/engine-client.ts` forwards it.
- `project/storage-health.ts`:
  - `export function formatBytes(bytes: number): string`: decimal kB, MB and GB, one decimal below 10, else whole. 2_100_000 gives "2.1 MB"; 10e9 gives "10 GB".
  - `export function storageUsedText(u: StorageUsage): string` gives "Storage: 2.1 MB of 10 GB used".
- New `project/opened.ts`:
  - `export function formatOpened(openedAt: number, now: Date): string`. Under 7 days it is "Opened " plus `formatAge` from `registry/age.ts` ("Opened 10 minutes ago", "Opened yesterday"). Otherwise it is "Opened 2 Dec 2026" (en-GB, local zone).
  - `export function projectLine(meta: ProjectMeta, files: number | undefined, now: Date): string` adds " · 14 files" or " · 1 file", and nothing while the count is unknown.
- `project/project-store.ts`:
  - New state:
    - `storageUsage: StorageUsage | null`, set on every check. `storageWarning` stays as it is and is still set only at 80% or more.
    - `fileCounts: Readonly<Record<string, number>> | null`.
  - New actions:
    - `closeProject(): Promise<void>`: flush edits, call `workspace().close()`, then `loadFileCounts()` and `checkStorage()`. The status push makes `projectGone()` run.
    - `loadFileCounts(): Promise<void>`.
    - `checkStorage(): Promise<void>`, which exposes the existing `checkUsage`.

### Shell and welcome
- `shell/icons.tsx`:
  - `GLYPH_PATHS` gains the artboard paths `info`, `search`, `alert` (circle), `external` and `template`. `plus` and `upload` already exist.
  - `GlyphIcon` gains `size?: 16 | 20`.
- `ui/state.tsx` and `ui/state.css`:
  - The tile follows the artboard: `--surface-sunken`, `--text-subtle`, `--radius-3`, no border, a 20 px icon.
  - The title is `--text-md`/600 and the text is `.hint`.
  - `LoadingState` stacks its spinner above the text with gap 10 by default. `inline?: true` keeps the row form.
  - The props don't change apart from that.
- `shell/welcome-screen.tsx`. Keep `showWelcome` as it is. The presentational `WelcomeScreen` takes:
  ```ts
  WelcomeScreen(props: {
    projects: readonly ProjectMeta[];
    fileCounts: Readonly<Record<string, number>> | null;
    now: Date;
    onNew(route: NewProjectRoute): void;
    onOpen(id: string): void;
    onBackUpAll(): void;
    onRestore(): void;
    focusHeading?: boolean;
  })
  ```
  - Markup: `<main className="welcome" aria-labelledby="welcome-title">`. Keep the `.welcome` class, because `e2e/a11y.ts` uses it.
  - The hero holds `NextflowMark` at 44 px and the title `<h2 id="welcome-title" tabIndex={-1}>` "Welcome to nf-builder". It stays an h2 because the header has the h1 (open point 15). Under it come the lead line and three `StartCard`s:
    - `<button className="card card-pick welcome-card" aria-labelledby={title} aria-describedby={hint}>`.
    - The routes are blank, template and import, as in F-319.
    - The hints are "Start blank with an entry workflow", "Hello world, Samplesheet to MultiQC" and "From GitHub, a zip or a backup".
    - Then the line "Your projects never leave this browser unless you export them. Clearing site data deletes them."
  - The projects card is `<section className="card welcome-projects" aria-labelledby>`:
    - head h2 "Projects in this browser" plus the count;
    - a `ul` of rows, newest first, each with name, `projectLine` and Open (keep `aria-label="Open <name>"`);
    - a footer with `btn btn-link` "Back up all projects" and "Restore backup".
    - With no projects the card is left out (open point 6).
- New `shell/welcome-page.tsx`, the connected `WelcomePage()`:
  - It reads `useProjects`.
  - On mount, and when the project ids or `updatedAt` change, it calls `loadFileCounts()` and `checkStorage()`.
  - It keeps a `now` that ticks every 60 s.
  - The callbacks: `onBackUpAll` calls `showDialog({kind:"export-all"})` and `onRestore` calls `showDialog({kind:"new", route:"restore"})`.
  - It focuses the heading when the user arrived by Close project or by closing the last tab (a flag in the project store, `welcomeFocus`).
- New `shell/welcome.css`. The `.welcome*` rules move out of `styles.css`. Below 1120 px the page is one column (open point 14).
- `shell/app-header.tsx` (after F-713): new prop `slim?: boolean`.
  - When slim it renders the brand, `<span className="hint header-status">No project open</span>`, a spacer, ghost "New project…", ghost "Import", and the theme control.
  - It renders no project controls, save state, history, Export or version picker.
- `project/project-controls.tsx` is split in two:
  - `ProjectSwitcherHost()`: the switcher only. It is used in the builder header and its button ref is shared through the store or a module ref.
  - `ProjectDialogs()`: every dialog and the focus-return effect. It is mounted once by `AppShell`, outside the header, in both layouts.
- `project/project-switcher.tsx`: new prop `onClose(): void`. It adds a "Close project" item after "New project…", disabled with no project.
- `shell/status-bar.tsx`: new prop `storage: string | null`. With `diagnostics === null` the bar is `Nextflow {v}` at the left and `storage` at the right, with no problem, suggestion or node counts. With a project it is unchanged (F-713's layout).
- `app-shell.tsx`: when `welcome` is true it renders:
  ```
  <div className="app-shell is-welcome">
    AppHeader slim, .app-notices (StorageNotice), <WelcomePage/>,
    ProjectDialogs, ToastRegion,
    StatusBar diagnostics={null} storage={usage ? storageUsedText(usage) : null}
  </div>
  ```
  There are no `.app-columns`. Otherwise it renders the builder as today, with `ProjectSwitcherHost` and `ProjectDialogs`.
- `canvas/canvas-store.ts`: `closesTab(tab, workflows, openTabs: number)`. The default workflow's tab can close when `openTabs === 1`. Callers pass `tabs.length`.
- New `shell/close-tab.ts`: `export async function closeTabOrProject(id: string): Promise<"tab" | "project">`. It closes the tab, then calls `projectStore.closeProject()` when none is left and the app isn't read-only. `TabStrip`'s `onClose` uses it.
- New `shell/palette-focus.ts`: `export function focusPaletteSearch(): boolean`, moved out of `use-page-keys.ts` (`flushSync` to Components, focus and select). `use-page-keys` calls it.

### States
- New `canvas/empty-workflow.tsx`: `EmptyWorkflow({ readOnly, onSearch })`.
  - `<div className="canvas-empty">` holds an `EmptyState` with icon "plus", title "This workflow is empty", the text "Drag a process from the palette, or press / to search components and modules." and the action `btn btn-secondary btn-sm` "Search components".
  - In read-only it has no action and no drag hint (open point 8).
  - The overlay is `pointer-events: none` except on the button.
- `canvas/workflow-canvas.tsx`: renders `EmptyWorkflow` when `isEmptyWorkflow(projection)`.
  - The first fit and Fit view of an empty workflow use `emptyViewport()`: zoom 1, nodes top-left at `FIT_LEFT_PX` and `OVERLAY_TOP_PX`, so the params node stays clear of the centred state (open point 8).
  - That function is a new pure function in `canvas/viewport.ts`: `emptyViewport(bounds: Rect): Viewport`.
- `details/details-pane.tsx`: the not-ready branch becomes `<EmptyState icon="info" title="Nothing selected">Select a node or an edge to see its details. Press Tab to move through nodes.</EmptyState>`.
- `palette/palette-panel.tsx`: booting shows `<LoadingState>Loading components…</LoadingState>`. It keeps `role="status"`.
- `project/project-status.tsx` `CanvasPlaceholder`:
  - Opening shows `LoadingState` with `formatOpening` text, keeping the `<progress>`.
  - Starting shows `LoadingState` "Starting…". Its pre-start "No project open" is no longer shown, because the shell shows the welcome or a spinner (open point 11).
- `registry/registry-section.tsx` (after F-713):
  - New pure `export function registryPrompt(index: RegistryIndex): string` gives "Type to search 2,330 modules and 96 plugins. Snapshot from 3 Dec 2026." Counts use en-GB grouping and singular forms; for a live index it uses F-713's live sentence.
  - With a query and no matches the section shows `<div role="status"><EmptyState icon="search" title={`No modules or plugins match “${q}”`}>Check the spelling, or search by tool name.</EmptyState></div>` (open point 10).
- `import/messages.ts`:
  - `ImportErrorView` gains `title: string` (table in open point 12).
  - `ImportErrorAction` gains `"change-repo"`.
  - `not-found` gives `["change-repo", "open-on-github"]`. `no-such-ref` keeps `["open-on-github", "change-ref"]`.
- `import/import-error-actions.tsx` becomes `ImportErrorNote({ view, repo, onRetry?, onChangeRepo?, onChangeRef?, onAddIgnore? })`:
  - `<div className="dialog-note is-danger" role="alert">` holds the alert glyph, `<p className="dialog-note-title">{title}</p>` and the message.
  - Then a row of `btn-secondary btn-sm` buttons and the links as `a.btn.btn-ghost.btn-sm` with the `external` glyph. The link names stay "Open on GitHub" and "Report a problem".
- `project/import-section.tsx` (after F-712): uses `ImportErrorNote`. A `repoInput` ref gives "Change repository" (focus and select).

### Docs
- New ADR `docs/adr/0108-welcome-page-and-states.md`, `Accepted (agent)`, listed in `docs/adr/README.md`. It records:
  - the welcome as a page of its own;
  - Close project and closing the last tab, which supersedes ADR 0068's default-tab line;
  - reload reopening the most recent project;
  - how file counts are computed;
  - the storage line;
  - the empty-workflow definition and viewport;
  - the registry and import-error copy;
  - the recorded differences (open points 10, 12, 13).
- Spec amendments:
  - UX-01: the no-project header;
  - UX-03: the no-project status bar;
  - UX-14: counts and the no-results state;
  - UX-20: the last tab;
  - UX-60: the welcome page, project rows, Back up and Restore, how to reach it;
  - IO-03: storage used shown on the welcome;
  - IO-04: Back up all projects and Restore backup on the welcome;
  - UX-61: the import error note.

## 2. Tests (write first)

### Unit tests

**Engine, new `packages/engine/test/canvas/empty.test.ts`**
- `F-714 step 4 UX-21: isEmptyWorkflow is true for the blank template's entry workflow (params only) and false once a call, chain, factory or code node is present`

**`apps/web/test/project-db.test.ts`**
- `F-714 step 2 IO-01: fileCounts counts each project's files from the keys, leaving out .nf-builder/, and gives no entry for a project without files`

**`apps/web/test/workspace.test.ts`**
- `F-714 step 2 IO-01: projectFileCounts follows a save, a create and a delete`

**`apps/web/test/storage-health.test.ts`**
- `F-714 step 3 IO-03: formatBytes and storageUsedText read "Storage: 2.1 MB of 10 GB used"; kB, MB and GB with one decimal below 10`

**New `apps/web/test/opened.test.ts`**
- `F-714 step 2 UX-60: formatOpened reads Opened 10 minutes ago, Opened yesterday, and Opened 2 Dec 2026 after a week; projectLine adds "· 14 files", "· 1 file", or nothing while unknown`

**`apps/web/test/project-store.test.ts`**
- `F-714 step 2 UX-60: closeProject flushes edits, closes the workspace, leaves current null and reloads file counts`
- `F-714 step 3 IO-03: storageUsage is kept below the warning fraction; storageWarning only from 80%`

**`apps/web/test/welcome-screen.test.tsx`**
- Rewrite the two F-319 rendering tests to the new copy ("Welcome to nf-builder", cards for buttons). Keep their assertions: routes, newest first, Open.
- New tests:
  - `F-714 step 1 UX-60 QA-10: three cards named New project, From template and Import, each described by its line, open the dialog on blank, template and import`
  - `F-714 step 1 UX-60: the hero has the mark, the heading, the lead and "Your projects never leave this browser unless you export them. Clearing site data deletes them."`
  - `F-714 step 2 UX-60 IO-01 IO-04: the Projects in this browser card shows the count, each row's name, "Opened … · N files" and Open, newest first; Back up all projects and Restore backup call their handlers`
  - `F-714 step 2: with no projects the card is left out`

**`apps/web/test/app-shell.test.tsx`**
- `F-714 step 1 UX-01 UX-60: with no project the page is the header, the welcome and the status bar, with no Components, Canvas or Details region`
- Replace the F-205 F-201 "No project open placeholder" test and the F-201 F-206 "Nothing selected under Details" test with the welcome-layout assertion. Move "Nothing selected" into the details-pane test below. Both are superseded layouts.

**`apps/web/test/app-header.test.tsx`**
- `F-714 step 1 UX-01: the slim header has the mark, "No project open", New project…, Import and Theme, and no switcher, save state, Undo, Export or version`

**`apps/web/test/status-bar.test.tsx`**
- `F-714 step 3 UX-03 IO-03: with no project the bar reads Nextflow 26.10 at the left and the storage text at the right, with no counts; the storage text is left out when null`

**`apps/web/test/project-switcher.test.tsx`**
- `F-714 step 2 UX-01: Close project is in the panel after New project…, disabled with no project, and calls onClose`

**`apps/web/test/canvas-store.test.ts`**
- `F-714 step 2 UX-20: closesTab lets the default workflow's tab close only when it is the only tab`
- The existing F-307 and F-210 assertions keep their meaning, with the count added.

**New `apps/web/test/close-tab.test.ts`**
- `F-714 step 2 UX-20: closing the last tab closes the project; closing another tab keeps it; read-only never closes the project`

**`apps/web/test/state-views.test.tsx`**
- `F-714 step 4 QA-10: EmptyState has a tile with a 20 px icon, an h3 and a hint; LoadingState is a status with the spinner before its text, stacked unless inline`

**`apps/web/test/details-pane.test.tsx`**
- `F-714 step 4 UX-30: with no project or while one loads the body is the Nothing selected empty state with its info tile and hint`
- This replaces the exact `<p class="muted">` markup in the F-206 F-201 test.

**`apps/web/test/palette-tree.test.tsx`**
- F-204 booting: assert a `role="status"` holding a `.spinner` and "Loading components…". This replaces the adjacency regex.

**`apps/web/test/registry-section.test.tsx`**
- `F-714 step 4 UX-14: with no query the line reads "Type to search 2,330 modules and 96 plugins. Snapshot from 3 Dec 2026." (and "1 module and 1 plugin")`
- `F-714 step 4 UX-14 QA-10: with no match the section shows a status holding the search tile, No modules or plugins match “fastqx” and the hint`
- Update the F-318 no-query test, the no-match test (line 247) and the loading test (line 285).

**`apps/web/test/import-messages.test.ts`**
- `F-714 step 4 UX-61 IO-14: not-found has the title Repository not found and the actions change-repo and open-on-github; no-such-ref keeps change-ref`
- One title per kind follows open point 12.

**New `apps/web/test/import-error-note.test.tsx`**
- `F-714 step 4 UX-61 QA-10: the note is a danger alert with an icon, the title and the message; Change repository is a button that calls onChangeRepo; Open on GitHub is a link to the repository with the external icon`

**New `apps/web/test/empty-workflow.test.tsx`**
- `F-714 step 4 UX-21 UX-70: the empty workflow state has the plus tile, the title, the hint and Search components, which calls onSearch; read-only has no action`

**`apps/web/test/viewport.test.ts`**
- `F-714 step 4: emptyViewport puts the graph's top-left at the left gutter and under the overlay at zoom 1`

**`apps/web/test/use-page-keys.test.tsx`**
- The existing tests must stay green after `focusPaletteSearch` is extracted.

### End to end: new `e2e/welcome-states.spec.ts` (Chromium only, 1440×900, both schemes where stated)

Each test, with what it checks:
- **`F-714 step 1 UX-01 UX-60 QA-10 in <scheme>`** (fresh page):
  - There is no `complementary` region "Components and files" or "Details".
  - The banner has the h1 "nf-builder", "No project open", ghost New project… and Import, and Theme. It has no `.project-switcher-button`, "Export .zip" or "Nextflow version".
  - The `main` region `.welcome` has an h2 "Welcome to nf-builder" at 28 px and a 44 px mark.
  - Three cards, each with a `--border` border and a 20 px accent icon, and the line.
  - The status bar text.
- **`F-714 step 2 UX-60 IO-01 IO-04`**:
  - Create two projects. Use Close project from the switcher: the welcome lists both, newest first, with "Opened just now · N files", where N is the blank template's count.
  - Open goes back to the builder.
  - Close the only tab (× on the default tab): the welcome shows with focus on its heading.
  - Back up all projects opens "Export all projects".
  - Restore backup opens New project on the Restore backup route.
- **`F-714 step 3 UX-03 IO-03`**: with `stubStorage` (usage 2_100_000, quota 10e9; extend `stubStorage` with optional `usage` and `quota`), the status bar reads "Nextflow 26.10" and "Storage: 2.1 MB of 10 GB used".
- **`F-714 step 4 UX-21 UX-70 in <scheme>`**:
  - In a blank project "This workflow is empty" is visible and doesn't overlap the params node.
  - Search components focuses the input "Search components".
  - After adding a process from the palette the state is gone.
- **`F-714 step 4 UX-30`**: a project with only `README.md` (the F-709 `openProject` fixture) shows the Nothing selected empty state and its hint in Details.
- **`F-714 step 4 UX-14`**:
  - With the registry fixture snapshot the line shows the fixture's counts.
  - Typing "fastqx" shows the search empty state with the title and the hint.
- **`F-714 step 4 booting`**: hold `**/palette*` with `page.route` (as F-709 holds `**/templates*`). The palette shows the spinner and "Loading components…"; the spinner has no animation under reduced motion.
- **`F-714 step 4 UX-61 IO-14`** (`github-mock` not-found):
  - The note is a `role=alert` with "Repository not found".
  - Change repository focuses and selects the Repository field.
  - The Open on GitHub link points to `https://github.com/<repo>`.
  - A `no-such-ref` mock still shows "Change branch or tag", which moves focus to the ref field.
- **`F-714 QA-10 in <scheme>`**: `expectNoAxeViolations` on:
  - the empty welcome;
  - the welcome with projects;
  - the blank canvas with the empty state;
  - the registry no-results;
  - the import error.
- **`F-714 step 5 @visual: the welcome and the states in light and dark`**: ONE test with the collecting `baseline` helper copied from `e2e/design-forms.spec.ts`.
  - Before each shot: `page.clock.setFixedTime(...)` as `registry-palette.spec.ts` does, `stubStorage` with persisted true (no banner) and fixed usage, and tooltips blurred. Wait past "Loading the form…" where a form shows.
  - Baselines, each `{scheme}`:

| Baseline | What it shows |
|---|---|
| `welcome-{scheme}` | Full page, no projects |
| `welcome-projects-{scheme}` | Full page. Three projects seeded with `seedV1Database` (rnaseq-lite, hello-world, samplesheet-qc; openedAt 1 day and 4 days before the fixed time), then Close project. The project that opened at load reads "Opened just now", because the worker isn't clocked. |
| `state-empty-workflow-{scheme}` | Target: the canvas pane of a blank project |
| `state-nothing-selected-{scheme}` | Target: the Details column, README-only project |
| `state-registry-prompt-{scheme}` | Target: `.palette-registry` |
| `state-no-results-{scheme}` | Target: the palette, query "fastqx" |
| `state-booting-{scheme}` | Target: the palette, `**/palette*` held |
| `state-import-error-{scheme}` | Target: the New project dialog with the not-found note |

  - Compare each one side by side with `Welcome-*.png` and `States-*.png` before merge.

## Existing tests to change

None is weakened. Each change follows superseded layout or copy, or swaps a locator.

**Shared helpers.** This lands as its own task first, and works on both layouts.
- `e2e/projects.ts`:
  - New `appStarted(page)`: waits for `.welcome` or an enabled `.project-switcher-button`.
  - `createProjectInUi` opens the dialog from the header's "New project…", which is in both headers, instead of the switcher panel.
  - New `openBlankProject(page, name)`.
- `e2e/history.ts` `openStoredFixture`: use `appStarted`.
- Replace `await expect(switcher(page)).toBeEnabled()` before a create with `appStarted(page)`. There are 113 `switcher(page)` uses in 33 files. Only the waits change; switcher clicks after a project is open stay.

**Tests that use the shell with no project.** They now open a blank project first:
- smoke `app-shell.spec.ts` F-002: it asserts the welcome, then opens a project and asserts the three columns. It must stay under 60 s.
- `app-shell.spec.ts` F-002 UX-02 widths;
- `app-shell-layout.spec.ts`: the F-201 column, header and status tests, and line 152 "Nothing to save";
- `palette.spec.ts` `open()`, plus line 259, the Files tab "No project open". Rewrite that one to check the tab switch with a project open;
- `registry-modules.spec.ts`, `registry-palette.spec.ts`, `mvp-forms.spec.ts:114`;
- `design-shell.spec.ts` F-708 step 1;
- every other spec that touches the palette or columns before creating a project. The builder finds these by running the full Chromium suite.

**Copy:**
- "Welcome to NF Builder" becomes "Welcome to nf-builder" in `canvas.spec.ts:555` and `mvp-shell.spec.ts:333`.
- `mvp-shell.spec.ts:396` F-319 step 5: a missing repository now offers "Change repository". The new F-714 test covers "Change branch or tag" on `no-such-ref`.
- The registry text "Type to search modules and plugins" changes in `registry-modules.spec.ts:28,87,116`, `registry-palette.spec.ts:120`, `mvp-forms.spec.ts:114`, and F-713's registry unit and `design-builder.spec.ts` assertions.
- "No registry modules or plugins match." changes in `registry-modules.spec.ts:123`.

**F-709 tests:**
- `design-forms.spec.ts` F-709 step 1 welcome test: the welcome "New project" is now a card (`--border`, `--surface`), not a primary button. Assert the card look.
- `e2e/a11y.ts` MAIN_SCREENS "new-project": the card's name stays "New project", so no change.

**Baselines that move (CI only, ADR 0021):** `design-welcome-*`, `design-states-*`, and any baseline showing `.state-*` (problems empty, "No workflow open"), the palette loading state or the registry section.

## 3. Tasks

Each task ends with `pnpm check`, then the named proof.

1. **Engine `isEmptyWorkflow`.** Proof: `pnpm --filter @nf-builder/engine test`.
2. **Data and formatting:**
   - `fileCounts` and `projectFileCounts`;
   - `formatBytes`, `storageUsedText`, `formatOpened` and `projectLine`;
   - store `storageUsage`, `fileCounts`, `loadFileCounts`, `checkStorage` and `closeProject`.
   
   Proof: `pnpm --filter @nf-builder/web test -- project-db workspace storage-health opened project-store`.
3. **e2e helper migration** (`appStarted`, header-based `createProjectInUi`, `openBlankProject`), with no app change. Proof: `pnpm test:e2e -- --project=chromium` for all four shards (`--shard=i/4`), green on the unchanged app.
4. **State primitives:** `state.css`, the new glyphs, `LoadingState` layout, details "Nothing selected", palette booting and `CanvasPlaceholder` spinners. Proof: `pnpm test:e2e -- --grep "F-709|F-714 step 4|F-206|F-204"`.
5. **Welcome page:**
   - slim header, `ProjectSwitcherHost`/`ProjectDialogs` split, `WelcomeScreen` and `WelcomePage`, the status bar's storage line and the `AppShell` welcome layout;
   - the shell-dependent spec changes listed above.
   
   Proof: `pnpm test:e2e -- --grep "F-714 step (1|3)|F-319|F-002|F-201|F-203|F-406|F-709|F-701"`, then `pnpm smoke`.
6. **Close project and the last tab:** the switcher item, `closesTab` count, `closeTabOrProject` and focus on the heading. Proof: `pnpm test:e2e -- --grep "F-714 step 2|F-210|F-307|F-319|UX-20"`.
7. **Empty workflow state:** `focusPaletteSearch` extraction, `EmptyWorkflow` and `emptyViewport`. Proof: `pnpm test:e2e -- --grep "F-714 step 4|F-701|F-205|F-713 step 4|F-710 step 4"`.
8. **Registry counts and no-results state.** Proof: `pnpm test:e2e -- --grep "F-714 step 4|F-318|F-502|F-503|F-713 step 3"`.
9. **Import error note and Change repository.** Proof: `pnpm test:e2e -- --grep "F-714 step 4|F-319|F-401|F-402"`.
10. **Axe, the @visual test, ADR 0108 and the spec amendments.** Proof: `pnpm test:e2e -- --grep F-714`. Then get the baselines from the CI artifact and compare them side by side with `Welcome-*.png` and `States-*.png`.
11. **Wrap-up:** `features.json` notes and `passes`, `progress.md` (Decisions), and the PR (template, ADR 0108).

## 4. Open points (each with a recommendation; the main session decides)

1. **Branch order.** F-714 overlaps both F-712 and F-713 in most files (section above). Recommendation: start only after both merge. It needs F-712's `restore` route, `.dialog-note` and `import-section` rewrite, and F-713's header, status bar, registry copy, `StorageNotice`, switcher, `action-icons` and e2e helper edits.

2. **"Closing the last tab" contradicts UX-20 and ADR 0068.** The default workflow's tab can't close, so today the last tab can only close in a project with no workflow. Recommendation:
   - The default tab becomes closable when it is the only open tab, and closing it closes the project and shows the welcome.
   - Record this in ADR 0108 (it supersedes ADR 0068's line) and amend UX-20.
   - The alternative, leaving tabs as they are and offering only the switcher, leaves step 2's first route unreachable for normal projects.

3. **Switcher route.** Recommendation: a "Close project" item after "New project…", disabled with no project. It calls `workspace.close()`, which already exists.

4. **Reload after Close project.** `start()` reopens the most recently opened project. Recommendation: keep that, with no new stored key. A "stay on the welcome" flag would be a new persisted key, which is a decide-and-record item.

5. **File count.** `ProjectMeta` has none. Recommendation:
   - Count from the `files` store keys in the worker (`getAllKeys`), leaving out `.nf-builder/` (the layout). This is a new worker API method, with no change to the stored format and no schema bump.
   - The alternative, a `fileCount` field on `ProjectMeta`, changes the stored format.

6. **No projects.** Recommendation: leave the Projects card out when the list is empty. This keeps F-319's "deleting the last project shows no list" test, and Restore stays reachable through Import (F-712's route). The hero then centres alone.

7. **Storage line.** Recommendations:
   - Decimal units.
   - Shown only on the welcome (step 3 says "with no project").
   - Left out when `estimate()` is missing or rejected.
   - Refreshed on welcome mount, after Close project and after delete or restore.
   - The quota is whatever the browser reports, so it can be large.

8. **Empty workflow:**
   - **Definition.** Recommendation: a workflow is empty when it has no call, chain, factory or code node. A blank project keeps its params node, which the details summary and the params form need.
   - **Overlap.** A single small node is centred by the fit, under the centred state. Recommendation: `emptyViewport` puts the graph top-left at zoom 1 for the first fit and Fit view while the workflow is empty. The alternative, hiding a portless params node so the pane matches the artboard exactly, changes the canvas view and the node counts.
   - **Read-only.** Recommendation: show the title only. The palette is removed there and the hint names it.

9. **Nothing selected.** With a workflow open, UX-31's summary takes this place, so the empty state shows only while a project opens or in a project with no workflow tab. Recommendation: keep UX-31 unchanged, and use the README-only fixture for the test and the baseline.

10. **Registry copy:**
    - No query: combine the counts with F-713's sentence, "Type to search 2,330 modules and 96 plugins. Snapshot from 3 Dec 2026.". This amends F-713's UX-14 text.
    - No results: the search covers plugins too. Recommendation: "No modules or plugins match “fastqx”" with the artboard's hint, recorded as a difference from "No modules match".
    - The palette's own "No components match "zzzz"." status line stays (F-204 and F-503 tests).

11. **Booting.** Recommendations:
    - The palette shows `LoadingState` "Loading components…".
    - The centre shows `LoadingState` "Starting…" before `start` settles, and "Opening <name>…" with its progress bar while a project opens.
    - The builder shell, not the welcome, is shown before `started`, so a reload that reopens a project doesn't flash the welcome.
    - No skeletons (ADR 0102).

12. **Import error titles and copy.** Recommendation: a title per kind:

| Kind | Title |
|---|---|
| not-found | Repository not found |
| no-such-ref | Branch, tag or commit not found |
| network | Couldn't reach GitHub |
| rate-limited, refused | GitHub is limiting requests |
| empty | Empty repository |
| truncated | Repository too large |
| download, incomplete | Download failed |
| aborted | Import cancelled |
| invalid-input | Check the repository |
| default | Import failed |

    - Keep today's message bodies. They are more accurate than the artboard's "doesn't exist, or it is private", because private repositories can't be imported yet. Record that difference.
    - "Change repository" is a new action for not-found only.

13. **First row tint.** The artboard tints the first row with `--surface-2`. Recommendation: tint rows on hover and focus-within only, and record it. Tinting a fixed row would look selected.

14. **Narrow widths.** 560 + 400 + 48 + 80 is wider than 1024 px. Recommendation: one column below 1120 px, with the card under the hero. Below 1024 px the app is read-only and shows no welcome.

15. **Heading level.** The artboard's title is an h1, but the header's "nf-builder" is already the page's h1. Recommendation: keep the h2 at 28/36. F-709's test already checks level 2.

16. **Storage banner on the welcome.** Recommendation: F-713's `.app-notices` banner shows on the welcome too when relevant (IO-03). The visual test stubs persistence as granted, as F-713's tests dismiss the banner.

17. **Decide-and-record items for the main session** (AGENTS.md):
    - superseding ADR 0068's default-tab line (open point 2);
    - the worker API addition (no stored-format change; open point 5);
    - spec changes to UX-01, UX-03, UX-14, UX-20, UX-60, UX-61, IO-03 and IO-04;
    - the recorded differences (open points 10, 12, 13).
    
    All of these go in ADR 0108 (check the number) and under Decisions in `progress.md`. F-714 has no new runtime dependency, no workflow edit and no change to package boundaries.

**Under-specified in the feature:**
- what "last opened" looks like past a week;
- what counts as a file;
- what the welcome shows with zero projects;
- which loading surfaces "booting" covers;
- the import error copy for kinds other than not-found.

The recommendations above fill these. Please confirm them before the build.


## Settled open points (main session)

All seventeen recommendations accepted. F-714 branches from main after F-712 and F-713 both merge. ADR number: next free at write time (expected 0108). Decide-and-record items (point 17) go in that ADR and under Decisions in progress.md.
