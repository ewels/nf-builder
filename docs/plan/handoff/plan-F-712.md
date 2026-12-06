# Plan: F-712 dialogs and New project (NewProject and Dialogs artboards)

This plan builds on F-710, which is merged and gives the frame in `apps/web/src/ui/dialog.css`. It also builds on F-711, which isn't merged yet: F-711 adds `.dialog-hint`, the × close in the popup head, and the `plus` glyph in `shell/icons.tsx`. Branch F-712 after F-711 merges.

**References:**
- `docs/design/artboards/NewProject.dc.html.txt`, `NewProject-{light,dark}.png`
- `docs/design/artboards/Dialogs.dc.html.txt`, `Dialogs-{light,dark}.png`
- `docs/design/components.css`: `.dialog-head`, `.dialog-foot`, `.card-pick`, `.tree-row`, `.caps`, `.seg`, `.form-row`, `.diff-add`, `.diff-del`, `.code .ln`
- `docs/design/audit.md`, sections "New project" and "Dialogs"
- ADR 0103 (dialogs get an × and an optional footer hint), ADR 0102, ADR 0105

Web paths below are under `/home/user/nf-builder/apps/web/src/`.

**Out of scope, because other features own it:**
- The edit popup head, `popup/*` and `shell/icons.tsx` (F-711).
- The header, project switcher, context menu, palette, details pane and `ui/action-icons.tsx` (F-713).
- The welcome page and its project list (F-714).
- Config forms (F-715).
- `popup/migrate-dialog.tsx` only gets the shared head and footer. Its side-by-side Monaco diff stays (F-322).

## Code findings that shape the plan

1. **The × would take the opening focus.** `showModal()` runs in `useEffect`, after React has already applied `autoFocus`. React doesn't write an `autofocus` attribute on the client, so the browser focuses the first focusable element. Once the head holds the ×, that is the ×. This breaks the New project rule that Name has focus on open (F-709 e2e) and changes the opening focus of every dialog. The frame therefore needs an explicit `focusInitial`.
2. **Two buttons would be named "Close".** `import/import-report-dialog.tsx` and `import/backup-summary.tsx` already have a footer button named "Close". An × also named "Close" makes 6 e2e locators ambiguous (`github-import.spec.ts:167`, `binary-files.spec.ts:122`, `mvp-shell.spec.ts:392`, `legacy-import.spec.ts:45`, `backup.ts:78`, `zips.ts:120`).
3. **Spec conflicts.**
   - UX-60 says the dialog "Shows projects stored in this browser" and has three routes. The feature asks for four routes and no project list.
   - FI-50 says the metro title comes from `manifest.name`, and FI-54 says the README always embeds the SVG. Both clash with step 5's Title field and its "Show it in the README" checkbox.
   - IO-04 says backups are restored through the Import zip picker.
4. **The template metadata isn't available.** "1 process · 3 files" needs counts, but `TemplateList` (in `packages/engine/src/templates.ts`) has only `id`, `name` and `description`. The real counts today are Hello world 1 process and 5 files, and Samplesheet to MultiQC 2 processes and 11 files.
5. **The Publish docs copy is stale.** It still says "Takes effect in a later version" (`project/new-project-dialog.tsx:496`), but F-606 has passed. The artboard drops the sentence, and the F-319 unit test asserts it.
6. **"Import summary" is used as a ready signal.** e2e uses the "Import summary" heading and the "Skipped files (N)" disclosure to know the review is ready: `zips.ts:107`, `github-import.ts:18`, `mvp-shell.spec.ts:371-377`, `zip-import.spec.ts:84,213`, `design-fixes.spec.ts:85`, `github-import.spec.ts:86`. `SkippedList` is also used by the backup summary.
7. **There is no line-diff helper anywhere.** Regenerate metro map and Update meta.yml both use the Monaco side-by-side `code/text-diff.tsx`. `e2e/module-spec.spec.ts:55-63` asserts on Monaco internals (`.monaco-diff-editor`, `.line-insert`).

## 1. Files

### Engine

**`packages/engine/src/templates.ts`**
- Add `export interface TemplateCard extends TemplateInfo { readonly files: number; readonly processes: number }`.
- `TemplateList.templates` becomes `readonly TemplateCard[]`.
- `files` is the template's own file count, without the docs or metro options.
- `processes` counts process definitions in the template's `.nf` files, parsed with the pack's parser (`parseFile` plus `rules.includable`). It is memoised with the template set.
- This only changes the worker protocol. Nothing persisted changes.

**New `packages/engine/src/diff/line-diff.ts`**
```ts
export interface DiffLine {
  readonly kind: "same" | "add" | "del";
  readonly text: string;
  readonly oldLine: number | null;
  readonly newLine: number | null;
}
export function lineDiff(before: string, after: string): readonly DiffLine[];
```
- Uses the Myers algorithm or an LCS on lines, with no new dependency.
- Handles CRLF and a final newline without a phantom row.
- Exported from `index.ts`. It is pure, so the main thread can import it, as it already does with `switchMode` (AR-31).

**Metro and service changes (only if open point 4 is settled as recommended)**
- `packages/lang-core/src/edit.ts`: `AddMetroMap` gains `readonly title?: string; readonly readme?: boolean`.
- `packages/engine/src/edit/commands/metro-map.ts`: `addMetroMap` skips `readmePatch` when `readme === false`. When `title` differs from `manifestName`, it also sets `manifest.name` through `setConfigOption`. It stays one command and one undo step.
- `packages/engine/src/history/labels.ts`: the label is unchanged.
- `packages/engine/src/service/types.ts`: `MetroPreview` gains `readonly title: string | null` (from `manifestName`). The service sets it, and the `addMetroMap` service call takes `{ title?, readme? }`.

### Shared UI

**New `ui/dialog-frame.tsx`**
```ts
export function DialogHead(props: {
  readonly titleId: string;
  readonly title: ReactNode;
  /** The same path as Escape (the dialog's cancel). */
  readonly onClose: () => void;
  readonly closeDisabled?: boolean;
  readonly titleRef?: Ref<HTMLHeadingElement>;
}): JSX.Element;
// renders <div className="dialog-head"><h2 id>{title}</h2>
//   <IconButton label="Close" shortcut="Escape" icon={<GlyphIcon name="close"/>} onClick={onClose} disabled={closeDisabled}/></div>

export function DialogFooter(props: {
  readonly hint?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): JSX.Element;
// renders <div className="dialog-buttons …">{hint && <span className="dialog-hint">{hint}</span>}{children}</div>

/** Focuses [data-autofocus], else the first focusable in .dialog-body, else the footer's first button; never the head's ×. */
export function focusInitial(dialog: HTMLDialogElement): void;
```
- The close button reuses F-711's markup and class. If F-711's popup head has a reusable close, extract it into `DialogHead` rather than duplicating it.

**`project/project-dialogs.tsx`**
- `showModalOnce` calls `focusInitial` after `showModal()`.
- Every dialog swaps React `autoFocus` for `data-autofocus`. That affects `new-project-dialog.tsx:375`, `files/new-path-dialog.tsx:88` and `config/add-scope-dialog.tsx:168`.
- Effects that focus something after opening keep working (Delete's Cancel, Move's select, prompt).

**`ui/dialog.css`**
- Frame metrics from `components.css`: `.dialog { padding: 0 }`; `.dialog-head` gets flex, gap 12px, padding 16px 20px and `border-bottom: 1px solid var(--border)`; `.dialog-head h2 { margin: 0; flex: 1 }`; `.dialog-body` gets padding 16px 20px; `.dialog-buttons` gets `align-items: center`, padding 12px 20px and margin 0.
- The F-710 rules stay: `flex: none`, `overflow-y: auto`, `min-height: 0`.
- Width modifiers: `.dialog-sm` 420px, `.dialog-md` 520px, `.dialog-lg` 600px, `.new-project-dialog` 760px. Each also gets `max-width: calc(100vw - 2*var(--space-6))`.
- Body parts: `.caps`; `.card-pick`, with checked styling through `:has(input:checked)` (accent border, 1px accent ring and `--accent-subtle`); `.dialog-note` with `.is-info` (`--info-subtle`/`--info-text`) and `.is-danger` (`--danger-subtle`/`--danger-text`); `.dialog-file-list`.
- `.dialog-group`, `.dialog-choice` and `.dialog-description` are removed once nothing uses them. `files/add-files-dialog.tsx` still uses `.dialog-choice`, so keep it or move that dialog onto form rows.

**New `code/unified-diff.tsx` and `code/unified-diff.css`**
```ts
UnifiedDiff({ path, before, after, label }: { path: string; before: string; after: string; label: string })
```
- `path` is shown in mono above the diff, right-aligned as in the artboard.
- Below it, `<div className="unified-diff code" role="region" aria-label={label}>` holds one row per `DiffLine`: a line-number cell, a `+`/`−` cell, then the text. Rows are `.diff-add` or `.diff-del`.
- Each changed row also carries a visually hidden "added" or "removed" word, so colour isn't the only signal (QA-10).
- It needs no lazy chunk and no Monaco.
- The `+N −M` badges stay out (ADR 0103 "Still out from ADR 0102"), though the artboard shows them.

**`styles.css`**
- Remove `.dialog-projects`.
- Move `.project-dialog` and `.new-project-dialog` sizing into `ui/dialog.css`, leaving only what other files use. This keeps the overlap with F-713's edits small.

### Every dialog (step 1)

Switch `<h2>` to `DialogHead` and the footer to `DialogFooter`, and give each dialog a width class.

**Dialogs that use `useModal`**, where the × calls `modal.ref.current?.close()`:
- `canvas/connect-dialog.tsx`, `canvas/paste-dialog.tsx`
- `config/add-scope-dialog.tsx`, `config/prompt-dialog.tsx`
- `files/add-files-dialog.tsx`, `files/move-dialog.tsx`, `files/new-path-dialog.tsx`
- `palette/include-dialog.tsx`
- `metro/add-metro-dialog.tsx`, `metro/regenerate-dialog.tsx`
- `project/add-docs-dialog.tsx`, `project/export-dialog.tsx`, `project/export-all-dialog.tsx`, `project/project-dialogs.tsx` (Rename, Delete), `project/new-project-dialog.tsx`

**Dialogs that intercept Escape**, where the × calls the same handler and is disabled while applying:
- `module-spec/update-dialog.tsx`, `popup/migrate-dialog.tsx`

**Report dialogs:**
- `import/import-report-dialog.tsx` and `import/backup-summary.tsx`: the footer button becomes "Done" (open point 6).

### New project (step 2)

**`project/new-project-dialog.tsx`**
- `NewProjectRoute = "blank" | "template" | "import" | "restore"`.
- Drop the props `projects`, `currentId` and `onOpen`, and update `project/project-controls.tsx`, which passes them.
- Layout: `<form>`, then `DialogHead "New project"`, then `<div className="new-project-panes">` (a 200px / 1fr grid with `min-height: 0`), then `DialogFooter hint="Stored in this browser only"`.
- **Left pane:** `<fieldset className="new-project-routes">` with a `.caps` legend "How to start". It holds four native radios whose inputs are visually hidden, each in a `<label className="tree-row">`. `:has(:checked)` gives `is-selected`, and `:has(:focus-visible)` gives the focus ring. Native radios keep the arrow keys and the `getByRole("radio")` helpers, and they settle F-701's deferred radio-group audit.
- **Right pane:** `.dialog-body` with the route content.
  - **From a template:** a `.caps` heading "Template", then a radiogroup with two columns of `TemplateCard`s. Each is a `<label className="card card-pick">` around a hidden radio with `aria-labelledby` set to the title and `aria-describedby` set to the description and meta. The meta line is `"{n} process(es) · {m} files"` in mono.
  - **Form rows** (`ui/form-row.tsx`):
    - Name, with `help="Used for the folder and the exported zip"` and `data-autofocus`.
    - "Nextflow version", using `Select` at 140px.
    - "Options", holding the two checkboxes with their descriptions. Publish docs drops "Takes effect in a later version" (open point 7).
  - **Start blank:** the same rows, without cards.
  - **Primary label:** "Create project" on blank and template, "Review" on Import Source, "Create" on Import Review, and "Restore N projects" on Restore.
  - The project list section is deleted.
- **New `project/template-card.tsx`:** `TemplateCard({ template, checked, name, onChoose })`. It is presentational.

### Import (step 3)

**`project/import-section.tsx`**
- `Segmented` with `aria-label="Import from"` and the options GitHub and Zip file.
- **Zip file:** a `FormRow stacked` "Zip file to import". The label stays, because `zips.ts` and `backup.ts` use it.
- **GitHub:** `FormRow stacked` Repository with placeholder "owner/name or URL", then "Branch, tag or commit" with placeholder "Default branch". The "Leave empty…" help goes, and `data-field="ref"` stays.
- Name and Nextflow version rows follow the source fields.
- **Restore backup:** the same zip input under the label "Backup file" (open point 3).

**`project/import-review.tsx`**
- A focusable `.caps` heading "Review", which takes focus when the step opens (WCAG 2.4.3).
- Below it, the summary.

**`import/import-summary.tsx`**
- **Badges row:** `badge-success` "{n} files", `badge-warning` "{n} skipped" when there are any, and the size as hint text. UX-61 needs the size.
- **New `SkippedGroups`:** groups are always open. Each has the reason label (500 weight), its help sentence as `.hint`, and the paths in mono, comma separated, with "and N more".
- The stripped-folder note, the breaches and the `.nf` warning stay.
- The ignore list stays visible as a stacked form row (UX-61 requires it).
- The h3 "Import summary" goes. `SkippedList` with its `<details>` stays for `backup-summary.tsx`.
- **Footer on Review:** hint, then Back (`btn-ghost`), Cancel, Create.

### Diffs (step 4)

- **`metro/regenerate-dialog.tsx`:** use `UnifiedDiff path="assets/metro_map.mmd"` and keep `data-testid="metro-diff"`. The body gets a short muted description as in the artboard. The width class is `.dialog-lg`.
- **`module-spec/update-dialog.tsx`:** use `UnifiedDiff path={path}`, where `path` is the meta.yml path, and keep `data-testid="spec-diff"`. The primary stays "Confirm".
- **`code/text-diff.tsx`:** stays, for Migrate only.

### Docs and metro (step 5)

**`project/add-docs-dialog.tsx`**
- A muted intro with "About nf-docs".
- A `.caps` "Files" heading over `<ul className="dialog-file-list">`. Created files get a `plus` icon in `--success` and the status "New". Kept files get `CheckIcon` in `--text-subtle` and "Kept as it is". README gets a status of its own (open point 5).
- `.dialog-note.is-info` reads "After pushing, turn on GitHub Pages with the source set to GitHub Actions."
- The primary is `Add ${n} file(s)`, where n is `creates.length`.

**`metro/add-metro-dialog.tsx`**
- A muted description: "Draws the entry workflow as a metro map with nf-metro and saves it as `assets/metro_map.mmd`."
- `FormRow` Title, prefilled from `plan.title ?? projectName`.
- `FormRow` Options with a "Show it in the README" checkbox, on by default.
- When the map exists: `.dialog-note.is-danger` reading "assets/metro_map.mmd already exists. Use Regenerate instead.", with the primary disabled and `aria-describedby` pointing at the note.
- The primary is "Add metro map".
- `onAdd(options: { title: string; readme: boolean })`, wired in `project/project-controls.tsx`.

### Delete project (step 6)

**`project/project-dialogs.tsx`, `DeleteProjectDialog`**
- Title "Delete {name}?".
- Body: "This removes the project and its files from this browser. Export it first if you want to keep a copy." There is no file count; `ProjectMeta` has none.
- `FormRow stacked` "Type the project name to confirm", with the input `data-autofocus`.
- The primary is `btn-danger` "Delete project". It is natively `disabled` until `typed.trim() === project.name`. Enter submits only when the names match.
- The width class is `.dialog-sm`.

### Docs, ADR and spec

- **New `docs/adr/0106-dialog-bodies-and-new-project.md`**, `Accepted (agent)`, listed in `docs/adr/README.md`. Check the number at write time, since parallel features may take 0106. It records:
  - Restore backup as a fourth route.
  - The project list leaving the dialog.
  - The unified HTML diff replacing Monaco for Regenerate and Update.
  - The Title and README options and what they write.
  - Type-to-confirm delete.
  - The report dialogs' "Done".
  - `focusInitial`.
  - The template counts in `TemplateList`.
- **Spec amendments:**
  - UX-60: four routes, no list, the footer hint, "Create project".
  - IO-04: the Restore backup route.
  - UX-61: the badges and grouped skips; the ignore list stays.
  - FI-50 and FI-54: the Title and README options, per open point 4.
  - UX-01: Delete asks for the name.

## 2. Tests (write first)

### Unit tests in `apps/web/test/` and `packages/engine/test/`

**New `apps/web/test/dialog-frame.test.tsx`**
- `F-712 step 1 ADR-0103 QA-10: DialogHead renders the title as the h2 and an × icon button named Close with aria-keyshortcuts Escape that calls onClose`
- `F-712 step 1 ADR-0103: DialogFooter puts the hint first, then the actions`
- `F-712 step 1 QA-10 WCAG-2.4.3: focusInitial focuses [data-autofocus], else the body's first control, else the footer's first button, never the head's ×`

**`apps/web/test/design-fixes.test.ts`** gets a new describe block:
- `F-712 step 1 ADR-0103: every <dialog> source has a DialogHead (the edit popup its own head with Close) and a footer`
- `F-712 step 1: no dialog source uses React autoFocus`

**`apps/web/test/new-project-dialog.test.tsx`**
- `F-712 step 2 UX-60: How to start is one radio group of Start blank, From a template, Import, Restore backup; the chosen route's content is in the body`
- `F-712 step 2 UX-60: template cards are radios named by the title and described by the description and "1 process · 5 files"`
- `F-712 step 2 UX-60: Name, Nextflow version and Options are form rows; Name has the hint "Used for the folder and the exported zip"`
- `F-712 step 2 UX-60 ADR-0103: the primary reads Create project, the footer hint is "Stored in this browser only", and there is no project list`
- `F-712 step 2 UX-60 IO-04: Restore backup restores a backup zip and refuses a project zip` (wording depends on open point 3)
- `F-712 step 3 UX-60 IO-10 IO-11: Import has a GitHub / Zip file segmented control and the placeholders "owner/name or URL" and "Default branch"`

**`apps/web/test/import-summary.test.tsx` and `apps/web/test/import-review.test.tsx`**
- `F-712 step 3 UX-61: badges for files and skipped, the size, skipped files grouped by reason with help and mono paths, the ignore list, Back and Create`

**New `apps/web/test/unified-diff.test.tsx`**
- `F-712 step 4 QA-10: the path above, line numbers, a + and − column, diff-add and diff-del rows with hidden "added"/"removed" words, a named region`

**`apps/web/test/regenerate-dialog.test.tsx`**
- `F-712 step 4 FI-52: a unified diff with assets/metro_map.mmd above it`

**`apps/web/test/update-dialog.test.tsx`**
- `F-712 step 4 FI-21: a unified diff with the meta.yml path above it`

**`apps/web/test/add-docs-dialog.test.tsx`**
- `F-712 step 5 FI-43: files with + New or ✓ Kept as it is, the Pages info note, the primary "Add 3 files"`

**New `apps/web/test/add-metro-dialog.test.tsx`**
- `F-712 step 5 FI-50: description, a Title prefilled from manifest.name, "Show it in the README" on, primary "Add metro map"; onAdd gets title and readme`
- `F-712 step 5 FI-50: an existing map shows an inline error and disables Add metro map`

**`apps/web/test/project-ui.test.tsx`**
- `F-712 step 6: Delete asks "Delete <name>?", the primary reads Delete project and stays disabled until the exact name is typed`

**New `packages/engine/test/diff/line-diff.test.ts`**
- `F-712 step 4 FI-21 FI-52: lineDiff gives same, add and del rows with old and new line numbers; empty, CRLF and final-newline cases`

**`packages/engine/test/templates.test.ts`** (or wherever `templateList` is tested)
- `F-712 step 2 UX-60: templateList gives each template's file and process counts (hello-world 5 files, 1 process; samplesheet-multiqc 11 files, 2 processes)`

**Engine metro command test**
- `F-712 step 5 FI-50 FI-54: addMetroMap with readme false leaves README.md; a title sets manifest.name; one undo step`

### End to end: new `e2e/dialogs-design.spec.ts` (Chromium, 1440×900)

Every test here calls `expectNoAxeViolations(page, "<dialog> (<scheme>)", { include: "dialog[open]" })` on each dialog it opens. It waits past "Loading templates…" and "Preparing the diff…".

- **`F-712 step 1 ADR-0103 QA-10 in <scheme>`.** Covers Rename, Delete, Export, Add docs, New project, Update meta.yml and Connect…. For each:
  - the head has a bottom border and an h2;
  - × is an `.icon-btn`;
  - opening doesn't focus the ×;
  - × closes the dialog as Escape does, and focus returns to the opener;
  - the body scrolls at 1024×700 with the head and footer in view (reuse `expectFramed`);
  - the actions sit at the right, with the hint at the left where there is one.
- **`F-712 step 2 UX-60 QA-10 QA-11 in <scheme>`.** Checks:
  - the left pane is 200px on `--surface-2`;
  - the selected route row and the selected card use `--accent-subtle` and `--accent`;
  - form-row labels are 132px and the version select is 140px;
  - the "Create project" primary and the footer hint, and no "Projects in this browser" region;
  - the Tab order: Name (initial focus), then the options, Cancel and Create project, wrapping to the ×, the route radios and the template radios;
  - arrow keys change the route;
  - axe passes on each route.
- **`F-712 step 3 UX-61 IO-10 IO-11`.**
  - The segmented control and the placeholders.
  - A zip with skips (built with `writeZip`) shows the badges, the reason groups and mono paths (font-family check), then Back, then Create, which creates the project.
  - A GitHub review through `github-mock.ts` shows the same.
- **`F-712 step 4 FI-21 FI-52`.**
  - For a hand-edited map, Regenerate shows `.unified-diff` with the path, line numbers, the +/− column, and rows on `--success-subtle` and `--danger-subtle`. Regenerate still works.
  - Update meta.yml shows the same. Confirm writes, and one undo restores.
- **`F-712 step 5 FI-43 FI-50`.**
  - Add docs on a zip-imported hello-world shows three "New" rows, the README row, the info note on `--info-subtle`, and the primary "Add 3 files", which adds the files.
  - Add metro map shows the description, Title, the checkbox and the "Add metro map" primary. With README off, README.md is unchanged.
- **`F-712 step 6`.** A wrong name keeps "Delete project" disabled. The exact name enables it, and the project is deleted.
- **`F-712 step 7 @visual: dialogs in light and dark`.** One test with the `baseline` collector copied from `e2e/design-forms.spec.ts:707-720`. Baselines:
  - `dialog-new-project-template-{scheme}`
  - `dialog-new-project-import-{scheme}`
  - `dialog-new-project-review-{scheme}`
  - `dialog-delete-{scheme}`, with "rnaseq-li"-style partial text typed
  - `dialog-add-docs-{scheme}`
  - `dialog-add-metro-{scheme}`
  - `dialog-regenerate-metro-{scheme}`
  - `dialog-update-meta-yml-{scheme}`
  - `dialog-rename-{scheme}`

  Baselines come only from CI. They are compared side by side with the NewProject and Dialogs PNGs before merge.

### Existing tests that change (same behaviour, new control)

**Unit tests**
- `new-project-dialog.test.tsx`:
  - The harness drops `projects`, `currentId` and `onOpen`.
  - "F-203 … lists them" becomes a check for no list plus the footer hint (open point 2).
  - "F-319 … takes effect later" (open point 7).
  - "F-406 backup" no longer asserts the project list or the "Restore backup" title, and checks the route instead.
  - "F-401 GitHub" changes "GitHub repository" to "GitHub" and drops the help text.
  - "F-403" changes "Import summary" and "Skipped files (13)" to the badges and groups.
- `import-review.test.tsx`: the three "Import summary" assertions become "Review".
- `project-ui.test.tsx`: the F-202 Delete copy.
- `add-docs-dialog.test.tsx`: "Add" becomes `/^Add \d+ files?$/`.
- `regenerate-dialog.test.tsx` and `update-dialog.test.tsx`: drop the `text-diff` mock.
- `design-forms.test.ts` "every dialog carries the shared dialog class" is unchanged.
- `backup-summary.test.tsx` is unchanged, because `SkippedList` stays.

**End-to-end tests and helpers**
- "Create" becomes "Create project" in `templates.ts:108`, `projects.ts:53` and `export.ts:79`. The Review step keeps "Create" in `github-import.ts:26`.
- The "GitHub repository" radio becomes "GitHub" in `github-import.ts:13`.
- The "Import summary" heading becomes the "Review" heading in `zips.ts:107`, `github-import.ts:18`, `mvp-shell.spec.ts:371,375`, `zip-import.spec.ts:213` and `design-fixes.spec.ts:85`.
- "Skipped files" disclosure clicks become reading the group: `mvp-shell.spec.ts:377`, `zip-import.spec.ts:84`, `github-import.spec.ts:86`.
- Report "Close" becomes "Done" in the 6 places listed under finding 2.
- Delete: add a helper `confirmDelete(dialog, name)` in `e2e/projects.ts` and use it at `projects.spec.ts:161-178`, `canvas.spec.ts:550-551` and `mvp-shell.spec.ts:331`. The dialog name becomes `/^Delete .+\?$/` there, at `design-fixes.spec.ts:101` and in `design-forms.spec.ts` (the F-709 dialogs cases and the `@visual` delete).
- `new-project.spec.ts:145` "lists stored projects and opens one" is rewritten as "F-203 F-712 step 2: the dialog has no project list; the switcher opens a stored project". This needs open point 2 settled.
- `docs-publishing.spec.ts:68`: "Add" becomes `/^Add \d+ files?$/`.
- `module-spec.spec.ts:55-63`: the Monaco locators become `diff.locator(".diff-add")` containing `name: fastq` and `name: args`.
- `e2e/a11y.ts` SCREENS: the New project dialog entry stays.

**Baselines that move (CI only):** `design-new-project-*`, `design-dialog-delete-*`, and the F-711 popup baselines if the frame padding changes.

## 3. Tasks

Each task runs `pnpm check`, then the grep shown, with `pnpm test:e2e -- --grep "<pattern>"`.

1. **Frame.** Build `ui/dialog-frame.tsx` with `focusInitial`, the `dialog.css` metrics and width classes, and switch the project, import, metro, module-spec and popup-migrate dialogs to `DialogHead` and `DialogFooter`. Report buttons become "Done", and their 6 e2e locators change. Grep `F-712 step 1|F-709|F-710|F-202|F-406|F-319`.
2. **Frame, the rest.** The canvas, config, files and palette dialogs, plus the static guard. Grep `F-712 step 1|F-310|F-302|F-601|F-210|F-307`.
3. **Engine.** `lineDiff` and the `templateList` counts. Run `pnpm --filter @nf-builder/engine test`.
4. **New project body.** The two panes, route radios, template cards, form rows, footer hint, "Create project", no list, and the Restore route, plus the e2e helper renames. Grep `F-712 step 2|F-203|F-319|F-406|F-607|F-606|F-701`.
5. **Import.** The segmented source, the placeholders and the review restyle. Grep `F-712 step 3|F-319|F-401|F-403|F-406|F-407|F-710`.
6. **Unified diff** in Regenerate and Update. Grep `F-712 step 4|F-604|F-607`.
7. **Add docs and Add metro map**, including the engine command options if settled. Run `pnpm --filter @nf-builder/engine test`, then grep `F-712 step 5|F-606|F-607`.
8. **Delete with type to confirm.** Grep `F-712 step 6|F-202|F-205|F-709|F-710`.
9. **Close-out.** The ADR, the spec amendments, the `@visual` test and axe calls, `features.json` and `progress.md`. Grep `F-712`, then the full `pnpm test:e2e -- --shard=1/4` and the other shards, or rely on CI.

## 4. Open points, each with a recommendation

These are the calls the main session decides and records ("Decide and record"). Points 1, 3, 4 and 6 to 8 change the spec, and points 2 and 4 touch existing tests.

1. **Who owns the frame metrics.** F-711 owns `.dialog-hint` and the × class. F-712 changes `.dialog` padding and the head and footer metrics, which also move F-711's popup. Recommendation: F-712 owns the frame metrics, F-711 keeps its classes, and the popup baselines are regenerated in F-712's CI.
2. **Dropping the project list from the dialog.** This contradicts UX-60 and means rewriting the F-203 e2e and unit tests. The welcome page already lists projects, F-714 adds the card, and the switcher still opens projects, so no capability is lost. Recommendation: amend UX-60 in the ADR, and rewrite the tests to assert there is no list and that the switcher opens a project. That is a scope move, not a weakening.
3. **What the Restore backup route does.** It is under-specified. Recommendation: the route shows a "Backup file" zip picker. A non-backup zip gets an inline error: "This zip isn't an nf-builder backup. Use Import for a project zip." The Import zip picker keeps recognising backups and switches to the Restore route, so IO-04 and `backup.ts` keep working. The title stays "New project". Amend IO-04 and UX-60.
4. **What the Add metro map Title and README options write.** They conflict with FI-50 (title from `manifest.name`) and FI-54 (the README always embeds the map), and they change the `AddMetroMap` command shape in lang-core. Options:
   - (a) The Title is prefilled from `manifest.name`, and a changed or missing value sets `manifest.name`. Regeneration stays consistent and FI-50 holds.
   - (b) The title goes only into the `.mmd`, and regeneration keeps the existing title. FI-50 changes.

   Recommendation: (a), plus README on by default, with off skipping the README section. Amend FI-54 to "unless turned off when adding".
5. **README row and primary count in Add docs publishing.** When the README gets a section appended, the artboard's "Kept as it is" would be wrong. Recommendation:
   - status "Section added" with a `plus` icon when `plan.readme` is true;
   - "New" when README is created;
   - "Kept as it is" otherwise.

   The primary counts created files only, so with an existing README it reads "Add 3 files". When only the README changes it reads "Add docs publishing". The disabled state when nothing is to do stays.
6. **The × and footer "Close" share a name in the report dialogs.** Recommendation: rename the footer button "Done" in Import report and Backup restored, and update the 6 locators.
7. **Stale Publish docs copy.** "Takes effect in a later version" has been untrue since F-606 passed, and the F-319 unit test asserts it. Recommendation: drop the sentence and change the assertion to `not.toContain`, with the reason in the PR. That is a correction, not a weakening.
8. **The metro description in New project.** The artboard has "Adds assets/metro_map.mmd, drawn from the entry workflow, and keeps it in step." The app's text is longer, mentions manifest.diagram and the README, and links nf-metro, which F-607's test asserts. Recommendation: use the artboard's wording and keep the "About nf-metro" link.
9. **The ignore list on Review.** The artboard omits it, but UX-61 requires it. Recommendation: keep it visible as a stacked form row under the skip groups, not collapsed, so "Add ignore patterns" can still focus it.
10. **Template metadata.** Recommendation: compute the counts in the engine (finding 4) rather than adding them to `templates.yaml`, which would change the generated `templates.json` format. The counts are the template's own files, without the options. Real counts (5 and 11) differ from the artboard's illustrative "3 files".
11. **Unified diff technology.** Recommendation: the HTML `UnifiedDiff` with the engine's `lineDiff`, instead of Monaco's inline mode. It is lighter for QA-01, matches the artboard's rows and has no Monaco dependency in these dialogs. It shows the whole file without hunks or context folding; collapsing long unchanged runs can come later if meta.yml diffs get long. The `+N −M` summary stays out per ADR 0103.
12. **Title size.** The Dialogs artboard sets an inline 17px h2, while `components.css` and the New project artboard use `--text-xl`. Recommendation: `--text-xl` everywhere (the component spec) and record it.
13. **How Delete matches the name.** Recommendation: the typed value, trimmed, must equal `project.name` exactly, including case. Use native `disabled` rather than `aria-disabled`. The body has no file count; F-714 may add it to `ProjectMeta` later.
14. **Recorded differences from the artboard.**
    - Import keeps the Name and version rows, which the artboard card doesn't show but which import needs.
    - The Review primary stays "Create".
    - Back is a ghost button in the footer.
    - Skip labels keep the current SKIP_LABELS wording ("Larger than the size limits, too big to keep"), not the artboard's text.

No new runtime dependency, no workflow edits, no package-boundary changes and no persisted-format change are needed. `TemplateList`, `MetroPreview` and `AddMetroMap` are worker protocol or in-memory command types only; history isn't persisted.


## Settled open points (main session)

All fourteen recommendations accepted: (1) F-712 owns frame metrics, F-711 keeps its classes; (2) drop the project list, amend UX-60, rewrite F-203 tests to assert no list and that the switcher opens a project; (3) Restore backup route with "Backup file" picker and the inline error; the Import zip picker still recognises backups; (4a) Title prefilled from manifest.name, a changed value sets manifest.name; README on by default, off skips it; amend FI-54; (5) README row "Section added"/"New"/"Kept as it is"; (6) report buttons become "Done"; (7) drop the stale sentence; (8) artboard metro wording, keep the About nf-metro link; (9) ignore list stays visible; (10) counts computed in the engine; (11) HTML UnifiedDiff with engine lineDiff; (12) --text-xl titles; (13) exact trimmed name, native disabled; (14) recorded differences as listed. ADR number: next free at write time (0106 is reserved for F-713).

## Notes after F-711 merged (#111)

- F-711 added `apps/web/src/ui/dialog-close.tsx` (`DialogClose`), `.dialog-head`, `.dialog-hint` and `.mono` in `ui/dialog.css`. `DialogHead` wraps `DialogClose`; don't duplicate it.
- The edit popup already opens with focus on its first `[data-field]` (not the ×). `focusInitial` should follow the same rule for the other dialogs; the popup may adopt it if trivial.
- F-713 is building in parallel in /home/user/wt-f713 (header, context menu, palette, details, `ui/action-icons.tsx`). It takes ADR 0106; F-712 takes ADR 0107.
