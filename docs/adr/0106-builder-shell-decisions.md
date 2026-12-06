# 0106. Build the builder shell, canvas and details to the Builder artboards, and record the points the artboards leave open

- Status: Accepted (agent)
- Date: 2026-12-06

## Context

F-713 redraws the builder shell, the canvas and the details pane to the Builder and BuilderDark artboards under ADR 0103. The artboards leave points open or in conflict with the spec and with F-701, F-707 and F-710. The plan (`docs/plan/handoff/plan-F-713.md`) listed fourteen of them and the main session settled them before the build (points 1 to 14). Review of the branch added points 15 to 17. This ADR records the answers and the places where the build differs from the plan or from the artboards.

## Decision

Settled points, as built:

1. **Storage banner.** `StorageNotice` shows the banner in `.app-notices` outside the `banner` landmark when persistence is refused or usage is high. Its Hide button dismisses it for the life of the page, in memory only: no new stored key (IO-03 amended). The @visual test grants persistence, so the banner is not in a baseline.
2. **Panel bar.** One bar under the tabs holds the path, the plugin strip (default workflow) and the view-mode toggle at the right. It floats over the canvas in workflow Graph mode and is a solid 40 px bar in every other mode (UX-20, amended). The tab strip loses its `controls` slot and the toggle; the history live region now sits in the header.
3. **Kind glyph kept in the node strip** (UX-21, QA-12), a recorded difference from the artboard: kind word plus glyph keep the kind readable without colour.
4. **Node names in the interface face**, as the artboard; UX-21 amended.
5. **Strip note** is the registry namespace only ("nf-core").
6. **Letters** with no artboard source: record R, enum E, function fn, include I (the Include pipeline item takes the workflow icon and W), plugin +, config C, take t, emit e, code {} and unparsed !.
7. **Registry copy.** Heading "Registry"; "Type to search modules and plugins." then "Snapshot from <d Mon yyyy>." (`formatDay`, en-GB, UTC) or "Live from registry.nextflow.io."; the age moves to the refresh button's tooltip (UX-14 amended).
8. **Breadcrumb.** "<file> / entry workflow" for the entry workflow, the file label carrying its folder for a nested `main.nf`; a workflow reached through a call keeps its trail of buttons before it, entry or named (UX-50). The file label is mono and muted.
9. **The + button** after the tabs shows the Files view, expands the column and focuses the tree's tab stop. The tree draws its rows after the panel is shown, so the focus is tried on the next frames, up to a second.
10. **Column switch.** The collapse chevron stays at the right end of the switch row, and the Components and Files switch takes the rest of the width.
11. **Theme button** is always the moon icon; its menu has Light, Dark and System as radio items.
12. **Details list.** One `dl`: File (with `:line`) then every directive in source order, the term shown with a capital first letter, the value in mono. The head is a large kind badge, the mono name and the kind with its origin ("Typed process · local module"). A port card keeps name, type and connections on one line, the description under it. A status note closes the pane: "Valid for Nextflow 26.10", or the problem count (`detailsStatus`; suggestions are not problems), with the problem list only when the node has diagnostics. The status bar shows `nextflow.enable.types = true` while the open workflow is typed.
13. **Fit floor.** Every fit (first fit, Fit view, F, the fit after auto-layout) keeps the zoom at 0.85 or more, left-anchored with a 24 px gutter, top-anchored when taller than the band (`flooredViewport`; the band's top is 52 px, `OVERLAY_TOP_PX`). The refit after a resize keeps the floor too, except the one that follows a view-mode change: as Split halves the pane it stays plain, so every node stays inside the pane (F-710 step 4).
14. **Column widths** follow the artboard tokens: 264 px left, 320 px right (UX-02 amended). The details Edit and Code buttons change in point 15.
15. **Details header.** This supersedes ADR 0102's out-of-scope line on the details Edit and Code buttons, as ADR 0103 supersedes parts of 0101 and 0102 for the screens it changes. The Edit and Code text buttons and the leading collapse chevron give way to three `.icon-btn` buttons at the right of the heading: Edit (pencil), Code (`<>`) and More (an ellipsis, `ActionIcon "more"`, added to `ui/action-icons.tsx`; the pencil and code shapes were already `edit` and `code`). Each is named by `aria-label` and has a tooltip; a disabled button carries its reason as the tooltip, not as `title`, and is described by a visually hidden span with the reason (`aria-describedby`). After Delete, focus goes to the canvas (`fallbackFocus`). More opens a `ContextMenu` with Copy and Delete (danger, in its own group), by click, Enter, Space or ArrowDown, and Escape returns focus to it. A single node's Copy and Delete buttons under the head are gone; the selection summary for several nodes keeps its buttons. Read-only offers no Edit, Code, Copy or Delete, so no buttons (UX-04, ADR 0056). The collapse chevron of the right column moves to the right end of the heading row: UX-02 still requires the column to collapse, and the artboard shows no control for it.
16. **Canvas dots, tab icons, port descriptions.** The canvas dot grid is 2 px (`<Background size={2}>`; React Flow's default 1 px is invisible beside the artboard) in the existing `--canvas-dot` token. Each editor tab starts with a glyph: the workflow glyph for a workflow tab, the file glyph for a file tab. Port descriptions in the details pane render backtick spans as `<code>` through `QuotedText` and no other Markdown.
17. **Accepted differences from the Builder artboards.**
    - The palette categories show an item count (already on main, and useful).
    - The item is "Params", not "Param": it adds a `params` block.
    - The first fit is floored at 85% and crops a large graph, left-anchored and centred vertically, where the artboard shows an uncropped graph at 100% (ADR 0103).
    - The node strip keeps its glyph and kind word (point 3) and a `typed` badge with 4 px padding (Consequences).
    - A tuple input's description joins its components as nf-docs does, "`a`: x; `b`: y", because the oracle compares that text (ADR 0072); the pane shows a space instead of the semicolon after a sentence's full stop.
    - Port types use `--code-type`, the artboard's colour, not the accent text colour.
    - The collapse chevron stays at the right end of the details heading (point 15).

Where the build differs from the plan:

- The plugin strip moved into the panel bar's row instead of a card under the breadcrumb (UX-31 amended); `.canvas-overlay` is gone and the e2e geometry checks name `.panel-bar`.
- A port card is a bordered surface with one row per port: a line of name, type and source (`.details-port-line`), then the note and the description. `e2e/details.ts` `readPorts` reads the line's elements; its assertions are unchanged. Summaries and the file and topics lists keep their own grey item cards.
- The details "Problems" section keeps suggestions, so a node with only a suggestion still lists it under a "Valid" status.
- `e2e/files.spec.ts` picks the undo tooltip by its text: the New file button's tooltip can still be showing under the pointer.
- The flaky `e2e/keyboard.spec.ts` "/ focuses the palette search; F fits; L lays out" had four test-side causes, none in the app: the fixture opener shows the blank project's node first and the first placement may keep it, so `home` and the fitted zoom were read from a layout that L then replaced; a second Enter on the already selected node opened the edit popup, which swallowed the keys; the click into Monaco could come before it took focus; and the letters typed into Monaco edit the file, which fits the canvas a moment later. The test now lays out and fits once before it measures, waits for the canvas to be still, does not press Enter, waits for Monaco's focus, and checks that the page's key handler left the letters alone (`defaultPrevented` false) instead of reading the zoom. It passed 96 of 96 runs at eight workers.
- `e2e/design-fixes.spec.ts` F-710 step 4 waits for "Saved in this browser" before it measures: the canvas fits the graph again (to the floor) when the first layout's save lands, and a switch to Split before then was cropped by that late fit (3 of 150 runs at ten workers; none of 300 with the wait).

## Consequences

- The node strip's `typed` badge has 4 px of horizontal padding where the design's `.badge` has 6 px, a deliberate difference: with the design's strip metrics (6 px gap, 8 px padding, 13 px name) a card of 220 px has 71 px for a name beside `typed`, and `SAY_HELLO` (74 px) was ellipsised in Hello world; 4 px gives 75 px. A longer name beside the badge will still be ellipsised.
- The builder matches the artboards except where the points above say otherwise; baselines come from CI (ADR 0021) and are compared side by side with the PNGs before merge.
- Dismissing the storage banner, or opening the problems panel, resizes the canvas and refits to the floor, so the zoom does not change. Only the refit after a view-mode change is plain.
- The details pane's status text reads the installed pack version, as the status bar does.

## Alternatives

- Remember the banner's dismissal in `localStorage`: a new stored key for a message that returns with the next refusal.
- Keep the breadcrumb and plugin strip as floating cards in every mode: they would sit over the code or form panes.
- Floor the refit after a view-mode change too: a Split pane could not show every node, which F-710 requires.
- Skip or lengthen the timeouts of the flaky keyboard test: the failures had causes the test could remove.
