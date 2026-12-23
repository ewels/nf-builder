# 0136. Draw imported metro maps in memory and never write them

- Status: Accepted (agent)
- Date: 2026-12-23

## Context

Most nf-core pipelines bring their own `.mmd` for nf-metro. ADR 0097 leaves such a map alone and doesn't draw it, so its page showed a warning and an old picture, or none. The maintainer asked for the map to be drawn, never changed, and replaced only on request (issue 132).

## Decision

1. **A map without nf-builder's marker is drawn when its page is open**, in memory. So is a marked map beside an SVG that nf-builder didn't draw. Opening the project loads no renderer. Up to eight drawings are kept for the session.
2. **The drawing is never saved.** Download SVG gives a copy. The engine also refuses to save a drawing of an unmarked map.
3. **Which files are maps:** `assets/metro_map.mmd`, and any other `.mmd` with a `%%metro` line outside `.nf-builder/`, `modules/`, `pipelines/` and folders with their own `nextflow.config`. They open on the Metro map page, with a picker when there are several. Other `.mmd` files keep their tab.
4. **"Replace with a generated map…"** is offered for `assets/metro_map.mmd` only. It shows the diff and asks first, and is off when the entry workflow has no steps to draw. An SVG that nf-builder didn't draw stays, unless an unticked box is ticked. One undo brings back both files.
5. **Undo over a drawing:** the picture is written outside the history (ADR 0097), so an undo that brings back an SVG could find a drawing in its place, and failed. It now replaces a drawing that nf-builder made, and only that. This holds for a picture stored as a binary file too, such as an SVG that isn't UTF-8.
6. **Logos are left out** of the drawing, and the page says so: nf-metro reads them from disk, which the browser doesn't have. The file keeps them.
7. **A map that can't be drawn** shows nf-metro's reason, without the Python traceback, and a button to the code.

This supersedes "no SVG is rendered from it" and "a marked map next to such an SVG is not rendered" in ADR 0097, and the notice for a map nf-builder didn't make in ADR 0110 points 5 and 7. It amends ADR 0132 (the Metro map page's file, and the rail's "+").

## Consequences

- The first visit to an imported map loads about 17 MB, as a first drawing does.
- Spaces at the end of a map are left out of the text that is drawn, never of the file: nf-metro fails on them (upstream bug 51).
- An imported map's style and names don't carry over when it is replaced.
- Replacing doesn't set `manifest.diagram` or change the README, so a new picture may be shown nowhere.
- If nf-metro can't draw the new map after the SVG was replaced too, the project has no picture until undo.

## Alternatives

- Draw every map when the project opens: 17 MB for people who never look at it.
- Save the drawing beside the map: changes files the user didn't ask to change.
- Pass the logo in as a `data:` image: possible later, as its own feature.
