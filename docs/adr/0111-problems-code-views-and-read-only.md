# 0111. Build the problems panel, code views and read-only view to the Problems, CodeViews and ReadOnly artboards

- Status: Accepted (agent)
- Date: 2026-12-06

## Context

F-717 builds three things to the `Problems`, `CodeViews` and `ReadOnly` artboards (ADR 0103): the problems panel, the code views' status line and the read-only view. Some of the artboards promise behaviour the app doesn't have:
- the format note says "Formatted on save", but the code view applies text as written (ADR 0048);
- the Split hint says the selected node's lines are highlighted, which the app didn't do;
- the read-only header has no theme button, which ADR 0103 wants to keep reachable.

The plan is `docs/plan/handoff/plan-F-717.md`.

## Decision

1. **Problems panel header.** The header has:
   - Problems and Suggestions tabs with count badges;
   - on the Problems tab, a severity filter (All, Errors, Warnings);
   - a "Filter problems" field;
   - a × close button.

   It is a 36 px header on `--surface`, with no `--surface-2` fill, as the artboard shows. The F-708 assertion of the fill is updated (ADR 0103: the artboard wins).
2. **Filter.**
   - The filter matches the message, path and rule, ignoring case.
   - The tab badges and status bar keep their totals, while the group counts show the rows that are listed.
   - The filter and the collapsed groups last for the page session. A details link that asks to focus a problem clears the filter and expands its group.
   - Escape closes the panel from anywhere, including the filter field, and keeps the filter text. This is handled in the capture phase, because the row tooltip consumes Escape.
   - Filtering is in the engine (`filterProblemGroups`).
3. **Rows.**
   - Rows use fixed columns: a severity icon (`SeverityIcon`, also used in the status bar and the details list), the message on one line with the shared `Tooltip` holding the full text, the location, the rule, and a secondary small quick-fix button.
   - Narrow panels stack the columns through a container query.
   - Only the focused row is tinted; the artboard's selection tint on the activated row is not built.
4. **Groups.** File groups collapse. Their heads join the list's roving focus, reached with ArrowUp and ArrowDown, so the list keeps one Tab stop (QA-10). No other keys are added. ADR 0101's grid role, Alt+Enter and resizing stay out.
5. **Code status line.** The file-name strip is gone. A status line under the editor shows:
   - the cursor position;
   - the language name (`LANGUAGE_NAMES`, so "Nextflow" rather than the artboard's "Groovy (Nextflow)", because strict syntax isn't Groovy);
   - "Applied as written" when the file is editable and nothing is pending, replaced by the sync state ("Applying…", "Not applied: …") while one holds;
   - for a read-only file, the reason, with Make local copy as a link button.

   Nothing is formatted on save. The artboard's "Formatted on save" would be new behaviour that changes saved files.
6. **Split hint and highlight.** A Split canvas shows the hint at the bottom left, stacked above the toolbar. The toolbar and minimap stay in Split, which differs from the artboard.

   Selecting nodes highlights their source lines in the workflow file's editor: whole-line decorations from `nodeSourceRanges` in the engine. The editor scrolls only when the lines are off-screen, and focus stays where it is. UX-27 is amended.
7. **Read-only header.**
   - The header shows a Read-only badge with a lock icon and an Export .zip button that downloads in one click. Export is disabled with no project open, and a failure shows an error toast.
   - The theme icon button stays, so System remains reachable. This differs from the artboard.
   - The save state is visually hidden, as the artboard shows nothing to save. It stays in the DOM because tests at narrow sizes wait on it.
   - The `nf-builder` h1 stays, visually hidden.
8. **Read-only note.** It uses the artboard's text at 12 px with no info icon. It keeps `tabIndex=-1` and still takes focus when the width crosses 1024 px.
9. **Read-only canvas and layout.**
   - The canvas toolbar offers Fit view only, and zoom is by wheel or pinch.
   - Between 640 and 1023 px the details column is 280 px wide. Below 640 px the details are a 200 px row under the canvas.
   - The storage banner still shows when persistence is refused (IO-03).

UX-03, UX-04 and UX-27 are amended. There is no new dependency, no stored-format change, no workflow edit and no change to package boundaries.

## Consequences

- Three existing tests changed because the behaviour they asserted changed:
  - the problems list's arrow and Tab counts (group heads now take focus);
  - the read-only Export and save state in `app-shell.test`;
  - the read-only note's icon.
- The F-309 row click now targets the row's go button, and the F-308 read-only zoom uses the wheel. Their outcome assertions are unchanged.
- Differences from the artboards, to look for when testing:
  - the read-only status bar keeps UX-03's buttons, the types hint and the version;
  - the details column stays in Split;
  - the React Flow attribution;
  - read-only details use the F-713 pane;
  - the unparsed-call node wording (ADR 0101);
  - no selection tint on the activated problem row;
  - the theme button in the read-only header;
  - "Nextflow" as the language;
  - the toolbar and minimap in Split;
  - React Flow's 15 px toolbar inset rather than 8 px.
  - Split fits the whole graph into its narrower canvas, so a wide graph opens at a small zoom.
- The status bar and the details now use the severity icon (`SeverityIcon`), so the builder, details, files and view baselines changed in the status bar as well as the F-717 shots.
- The problems panel's height changed from `clamp(160px, 30%, 280px)` to `clamp(160px, 32%, 260px)`, which moves the canvas edge in every shot with the panel open.
- The read-only toolbar lost the port-label toggle along with the zoom buttons.
- A read-only canvas fits the whole graph on open and on Fit view, without the 0.85 zoom floor (this supersedes "every fit" in ADR 0103 and ADR 0106 point 13 for read-only; the editable canvas keeps the floor). A wide graph in a narrow window is small but whole, as in the ReadOnly artboard.

## Alternatives

- Changing or dropping the Split hint instead of building the highlight: it weakens the step, and the highlight is small.
- Format on save: changes users' files silently, which is a new behaviour for its own decision.
- Hiding the toolbar and minimap in Split to match the artboard: removes controls nobody asked to lose.
