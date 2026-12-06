# 0110. Build the meta.yml form, Files view and metro map to the MetaYml and FilesMetro artboards

- Status: Accepted (agent)
- Date: 2026-12-06

## Context

F-716 builds three surfaces to the `MetaYml` and `FilesMetro` artboards (ADR 0103): the meta.yml form, the Files view and the metro map. The States artboard adds the map's drawing state.

The artboards meet the spec, and ADR 0097, where they say otherwise:
- FI-21 needs "Update from process" to stay reachable;
- UX-16 needs an upload action and `.nf-builder/` in the tree;
- FI-55 opens the `.mmd` in Monaco like any other file;
- ADR 0097 says the runtime is "about 10 MB".

The plan is `docs/plan/handoff/plan-F-716.md`.

## Decision

1. **Update banner.** The meta.yml form shows a "Review update" notice only when the process's inputs or outputs differ from the file. This is the engine's `ModuleSpecView.update.differs`, a worker-protocol field and not a stored format. "Update from process" stays as a small ghost button in the Inputs card's head, so FI-21 and FI-22 keep their entry point and disabled reasons.
2. **Module and Tools cards.**
   - Fields are form rows; keywords, authors and maintainers are chip inputs.
   - A chip is added with Enter or a comma, and a comma-separated paste adds each part. Values are trimmed, and empty values and duplicates are ignored. Backspace on an empty field removes the last chip, and blur keeps the draft. Each chip has a "Remove <value>" ×.
   - Tool fields follow the artboard's order. "Development URL" (`tool_dev_url`) stays after Documentation, because the schema allows it.
   - "Add tool" opens an inline Name row: Enter adds, Escape cancels.
   - Inputs, Outputs and Topics are cards with the same head.
3. **meta.yml details.** These show the file's kind, then a warning note: "1 problem: <message>", or "N problems". There is no note when there are no problems.
4. **Files view.**
   - Configuration is a full-width button with the gear, and New file, New folder and Upload files are outline icon buttons beside it. Upload is kept because UX-16 requires it.
   - The project-name heading is gone; the header switcher carries the name.
   - There are no chevrons: rows are 26 px, indented 8 px plus 16 px per level, with folder names in sans and file names in mono. `aria-expanded` and the click toggle stay.
   - `.nf-builder/` stays listed (UX-16, ADR 0055).
   - The drop hint shows only while dragging, and the drop target fills the column.
5. **Metro tab.** `assets/metro_map.mmd` opens in its own tab with Preview, Split and Code, and opens in Preview; read-only shows Preview only.
   - Preview shows the stored `docs/images/metro_map.svg`, with nf-metro's own legend, colours and background, the same in both app themes, and zoom and download (`metro_map.svg`, the stored text) controls.
   - Without an SVG, an empty state says why.
   - A map that nf-builder didn't make gets a warning notice and isn't drawn, with the same sentence as the details pane.
   - A marked map with stations but no SVG yet shows "No map drawn yet" while the draw is pending.
   - FI-55 and UX-27 are amended.
6. **Out of date.** While the `metro-out-of-date` diagnostic exists, the map shows a banner and the panel bar an "Out of date" badge. The banner reads "The entry workflow changed since this map was drawn." and has a "Regenerate…" button, hidden in read-only.
7. **Metro details.** The text depends on the map's state:
   - drawn and current: "Drawn from the entry workflow by nf-metro. Each line runs to a final step.";
   - hand-edited: "Edited by hand, so it no longer follows the canvas.";
   - unmarked: "Not made by nf-builder, so it isn't redrawn.".
   Then come "Regenerate…" and an "About nf-metro" link. The artboard's "Lines follow the publish targets" is not what ADR 0097 builds.
8. **Drawing state.** While drawing, the map shows a spinner and "Drawing the metro map…". On the first run only it adds "First run loads nf-metro (about 17 MB), then it is cached.". 17 MB is the measured cold-boot transfer (17,235,620 bytes). This supersedes ADR 0097's "about 10 MB" line. The spinner replaces the renderer's step-by-step progress text, which is no longer shown or stored.
9. **Diffs open at the first change.** Update meta.yml and Regenerate metro map open their unified diff scrolled to the first added or removed row, with some context above it. Only the diff region scrolls, never the dialog. ADR 0107's whole-file diff is kept.
10. **Cut-off map.** The map cut off in the workflow details pane didn't reproduce at 1440×900 on the current layout. An end-to-end test now checks that the image keeps its aspect, fits the column and sits inside the column's visible box.

FI-20, FI-55 and UX-27 are amended. There is no new dependency, no stored-format change, no workflow edit and no change to package boundaries.

## Consequences

- The metro map is a first-class tab, so the `.mmd` is no longer only a Monaco file. Code mode still edits it.
- `downloadBytes` takes an optional MIME type, for the SVG download.
- Differences from the artboards, to look for when testing:
  - Upload files in the Files header;
  - Development URL among the tool fields;
  - `.nf-builder/` in the tree;
  - the real nf-metro drawing, with nf-metro's own background in both themes;
  - the metro details copy;
  - the sample data.

## Alternatives

- Keeping the chevrons in the tree: more familiar, but the artboard has none, and `aria-expanded` carries the state.
- An HTML legend beside the map: it would duplicate nf-metro's own legend.
- A render of the SVG per app theme: a second stored file, or a render on every theme change.
