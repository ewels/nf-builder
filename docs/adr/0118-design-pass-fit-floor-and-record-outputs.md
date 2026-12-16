# 0118. Record the maintainer's design pass: a 0.5 fit floor and record outputs in the record editor

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

Between #119 and 91f4ed4 the maintainer's sessions pushed a design pass straight to `main` (4c7edc2, b371569, cc5a73e, 73076bc, c9886ac) without updating the end-to-end tests or visual baselines, and `main`'s CI has been red since 771ca60. The maintainer asked, on 2026-12-16, for all CI to be fixed, including these failures. A researcher traced each failure: they are stale tests and baselines after intended changes, plus two test-side flakes. Three of the intended changes contradict accepted ADRs, the spec or a feature step:

- the fit floor dropped from 0.85 (ADR 0103, ADR 0106 point 13) to 0.5 with 4% side padding (b371569: "so a template's whole graph shows beside both panes");
- record outputs moved from a read-only view to the editable record editor (4c7edc2), while F-710 step 3 says a record output "shows read-only like a record input";
- typed process outputs lost their one-line description field in Configure (4c7edc2), which UX-46 and F-311 step 1 asked for.

## Decision

1. **Fit floor.** Every fit keeps the zoom at 0.5 or more, with 4% padding at the sides (`FIT_FLOOR` and `FIT_OPTIONS` in `apps/web/src/canvas/viewport.ts`). This supersedes the 0.85 in ADR 0103 and ADR 0106 point 13; the left anchor, gutter and the read-only exception (ADR 0111) are unchanged.
2. **Record outputs** are edited in the record editor, like record inputs: one row per field with its name, type and value. F-710 step 3 now reads that a record output shows in the record editor with no empty name or type fields and no single-line field holding newlines.
3. **The other changes in the pass** (custom suggestion lists instead of native datalists, "Optional" instead of "Nullable", the grouped directive picker with an "added" badge, the popup titled by the shown name, "This project" in the palette, template card counts in the card foot) are taken as intended: tests and baselines follow them.
4. **Output descriptions.** The pass also dropped the one-line description field from typed process outputs in Configure, on purpose (its unit test says "outputs are one line: name, value, type; no description row"). The Docs tab still edits them, so UX-46 and F-311 step 1 now say output descriptions are edited there.

## Consequences

- Large graphs open smaller and show more of themselves; the canvas, template and read-only baselines change.
- `main` gets green CI back once this lands; until then PRs carry the same failures.

## Alternatives

- Put the floor back to 0.85: undoes a deliberate maintainer change.
- Keep record outputs read-only: undoes the record editor the maintainer added.
