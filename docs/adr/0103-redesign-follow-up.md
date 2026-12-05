# 0103. Build the screens to the artboards: popup and dialog parts, node size, attribution and read-only Export

- Status: Accepted (agent)
- Date: 2026-12-05

## Context

After F-706 to F-709 the app reads the design tokens, but most screens kept their old layout. The audit in `docs/design/audit.md` compares every screen with the approved artboards in `docs/design/artboards/` and groups the work into features F-710 to F-717. Some of what ADRs 0101 and 0102 left out now looks wrong next to the artboards, and three questions need a call: node size, the React Flow attribution, and Export in read-only (spec UX-04 against the `ReadOnly` artboard). Research: the options and measurements behind the three calls are summarised below; graph sizes come from running the engine's canvas view and ELK on both templates.

## Decision

- **The artboard is the reference.** Where an artboard and the app differ, the artboard wins unless an ADR records the difference. Each redesign feature's `@visual` baselines are compared side by side with the artboard PNGs before merge.
- **Superseded parts of ADR 0102.**
  - Popup: the head shows the kind tile, the name in mono, the file path and kind, and an × close; it gains a Docs tab (process, input and output descriptions); the footer carries the hint "Changes apply as one undo step". Declaration rows are compact: one header row, a grip, name, type and an × icon button per row, the description under them. Rows reorder by dragging the grip and with Alt+Up and Alt+Down, replacing the text Move buttons.
  - Dialogs: every dialog has an × close in its head and may carry a footer hint at the left (for example "Stored in this browser only"). The head and footer stay in view while the body scrolls.
  - meta.yml: keywords, authors and maintainers are chip inputs (Enter or comma adds, Backspace removes the last chip).
  - Schema: group cards and parameter rows get a More button whose menu holds the actions the rows have today (move, change group, remove). The schema filter field stays out.
- **Superseded parts of ADR 0101.**
  - Metrics: nodes take the artboard anatomy, kind word and name on one strip line, 22 px port rows and 13 px labels, and the fit gets a floor. Measured at 1440×900 the canvas pane is about 888 px wide and both templates lay out as one row (Hello world 1024×64, Samplesheet to MultiQC 1328×136), so a fit to the pane gives 70% and 54%, and labels render at about 7 px. The anatomy alone does not fix that, so every fit uses a minimum zoom of 0.85; when the graph is wider than the pane at that zoom, the fit anchors the graph's left (input) edge instead of centring it, and the user pans for the rest.
  - The problems panel's severity filter and filter field are in scope (F-717).
- **React Flow attribution.** Kept, small and out of the way at the bottom right of the canvas, clear of the minimap and toolbar. React Flow is MIT licensed and the link could be hidden, but its authors ask users without a Pro subscription to keep it; the notices page (F-704) also credits React Flow. This is a recorded difference from the artboards, which draw no attribution.
- **Export in read-only.** Read-only keeps "Export .zip" in the header, as the `ReadOnly` artboard does: one click downloads the zip with the layout, without the Export dialog. Export only reads, and ADR 0056 hid it for v0.1 scope, not for a technical reason. Spec UX-04 is amended; this supersedes ADR 0056's line on Export.
- **Theme control.** One icon button opening a menu with Light, Dark and System, as the artboard's moon button, so System stays reachable.
- **Left out, recorded.**
  - The grouped type-ahead palette search from the component spec: the palette stays a filter over its categories (UX-11, UX-14, UX-15; F-707 and F-709 notes). The search box gains the icon, the `/` hint and the shorter placeholder.
  - The add popup at the drop point is new behaviour, not layout: feature F-718, milestone M8 (deferred, ADR 0030).
  - Still out from ADR 0102: skeleton bars, new Retry and Reload actions, the diff `+N −M` summary, the samplesheet grid role. Still out from ADR 0101: tab unsaved dot, node error badge, inline port types.

## Consequences

- Features F-710 to F-717 (M7) carry the audit's items as steps; F-704 depends on them, so the docs and release come after.
- Canvas baselines and the engine's layout tests move with the anatomy; the fit floor changes the templates' first view.
- The read-only allow-list in the end-to-end tests gains Export.

## Alternatives

- Keep ADR 0101's metrics and only add a fit floor: the strip stays two lines and still differs from the artboard.
- Lay out top to bottom: fits both templates near 100% but reworks ports, ELK options and every baseline, and the artboards draw left to right.
- Hide the attribution and credit React Flow only on the notices page: allowed by the licence, against its authors' request.
- Keep Export out of read-only: contradicts the artboard for no technical reason.
