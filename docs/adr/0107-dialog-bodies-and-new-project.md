# 0107. Build the dialog bodies and New project to the artboards, with Restore backup as a fourth route

- Status: Accepted (agent)
- Date: 2026-12-06

## Context

F-712 builds every dialog and the New project dialog to the `NewProject` and `Dialogs` artboards (ADR 0103). That meets spec text that says otherwise: UX-60 has three routes and a project list, FI-50 takes the metro title from `manifest.name`, FI-54 always embeds the SVG, IO-04 restores backups through the Import zip picker. The head's × would also take the opening focus, two buttons would both be named "Close" in the report dialogs, and the cards need template counts the engine doesn't send.

## Decision

1. **Frame.** `ui/dialog-frame.tsx` holds `DialogHead` (title, and the × from `DialogClose`, which does what Escape does), `DialogFooter` (an optional hint at the left, the actions at the right) and `focusInitial`. The frame metrics are F-712's (`.dialog` padding 0, head and footer 16 and 12 px by 20 px, a border under the head), and the width classes `.dialog-sm`, `.dialog-md`, `.dialog-lg` and `.new-project-dialog` replace `.project-dialog`. Titles use `--text-xl`; the popup keeps its smaller mono title.
2. **Initial focus.** `showModalOnce` calls `focusInitial` after `showModal()`: `[data-autofocus]`, else the first control in `.dialog-body`, else the footer's first button, never the ×. React's `autoFocus` is gone from dialogs (a static test checks), because the browser would otherwise focus the ×.
3. **Report dialogs.** The footer button of Import report and Backup restored reads "Done", so the × is the only "Close".
4. **New project routes.** Four: Start blank, From a template, Import, Restore backup. UX-60 is amended: no project list in the dialog (the welcome page and the switcher list projects), the footer hint "Stored in this browser only", the primary "Create project" (Review on Import's source step, Create on its review, Restore N projects on Restore). The routes are native radios in one group, visually hidden under a tree row, so the arrow keys work.
5. **Restore backup.** The route shows a "Backup file" zip picker. A zip that isn't a backup gets "This zip isn't an nf-builder backup. Use Import for a project zip." The Import zip picker still recognises a backup and moves the dialog to Restore backup, so IO-04 is amended.
6. **Template cards.** `TemplateList.templates` are `TemplateCard`s: the template's own file count (without the docs or metro options) and the processes its `.nf` files define, parsed with the pack's parser and counted once per pack. Computed in the engine, so `templates.json` doesn't change. Only the worker protocol changes.
7. **Import.** A GitHub / Zip file segmented control with the placeholders "owner/name or URL" and "Default branch". The review shows badges for files and skipped, the size as text, and skipped files grouped by reason (the current labels), each group open with its help sentence and mono, comma-separated paths. The ignore list stays visible as a form row (UX-61).
8. **Unified diff.** Regenerate metro map and Update meta.yml show an HTML unified diff of the whole file (`lineDiff` in the engine, `UnifiedDiff` in the web app): a summary row with `+N` and `−M` badges at the left and the mono path at the right, line numbers, a +/− column, tinted rows with a hidden "added" or "removed". No Monaco chunk. Migrate to typed keeps its side-by-side Monaco diff. This brings back the `+N −M` summary that ADR 0103 left out ("Still out"): the Dialogs artboard shows it, and the whole-file diff needs a count to say how much changed. ADR 0103 is superseded on that line only.
9. **Add metro map.** A Title (from `manifest.name`, else the project's name) and "Show it in the README" (on). `AddMetroMap` gains `title` and `readme`: a title that differs from `manifest.name` is written there in the same command (and used for the map), so a regenerated map keeps it; `readme: false` skips the README section. FI-50 holds (the title still comes from `manifest.name`); FI-54 becomes "the README embeds the SVG, unless turned off when adding". `MetroPreview` gains `title`. One command, one undo step.
10. **Add docs publishing.** Files with a + (New, or Section added for the README) or ✓ (Kept as it is) and a status, an info note about turning on Pages, and the primary "Add N files" (N is the files created), or "Add docs publishing" when only the README changes.
11. **Delete project.** "Delete <name>?", a natively disabled "Delete project" until the typed name, trimmed, equals the project's name exactly, case included. UX-01 is amended.
12. **Stale copy.** "Takes effect in a later version" is dropped from Publish docs (F-606 passed), and the metro option uses the artboard's wording with the About nf-metro link.

## Consequences

- Every dialog has the same head, footer, focus rule and widths; a static test fails a dialog without them.
- The New project dialog no longer lists projects, and its tests assert that, and that the switcher opens a stored project.
- The unified diff shows the whole file with no folding; long meta.yml diffs scroll inside the region.
- Hidden radios are `opacity: 0` inputs that fill their label, not `visually-hidden` ones, so Playwright and touch hit them.
- The Review step has no "Import summary" heading; its heading is "Review".
- Recorded differences from the NewProject artboard: Import opens on Zip file, not GitHub (the header Import button, backup restore and existing tests open the zip picker first); the Import route keeps Name and Nextflow version below the source; Generate metro map starts on (F-607); the Regenerate diff shows the whole file; on the Review step Back sits at the right beside Cancel, so all the step's actions are together; Delete says "its files" with no count, since the dialog does not load the project to count them; the Regenerate and Add docs descriptions keep the app's wording, which names what changes and that nothing changes until confirmed.

## Alternatives

- Monaco's inline diff mode for Regenerate and Update: heavier for QA-01 and no match for the artboard's rows.
- Title written only into the `.mmd` (FI-50 changed): a regenerated map would lose it.
- Counts in `templates.yaml`: would change the generated `templates.json` format.
- A confirm checkbox for Delete: weaker than typing the name.
