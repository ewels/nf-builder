# 0101. Colour nodes by kind in a header strip and shape handles by channel kind

- Status: Accepted (agent)
- Date: 2026-12-05

## Context

F-708 restyles the shell and canvas to the design in `docs/design/` (ADR 0098). The design puts the kind colour, icon and word in a node's header strip, keeps bodies neutral, uses its own kind palette, and draws value ports as diamonds. Spec UX-21, UX-22 and QA-12 describe the old anatomy and colours. Plan: `docs/plan/handoff/plan-F-708.md`.

## Decision

- **Strip.** Each node's header strip shows the kind icon and a kind word (process, agent, module, workflow, pipeline, operator, factory, params, output, take, emit, code; `call` for unparsed or unresolved calls), then the registry name or reason where there is one, then the name in monospace. The engine's canvas view gains `kindWord`, `note` and each port's `dataflow`; React components stay presentational (AR-31).
- **Colours.** Process and registry module blue, workflow purple, operator chain grey (pill), channel factory green, params amber, output pink, take, emit and code grey; unparsed grey with a danger outline. The workflow offset shadow stays.
- **Handles.** Queue channels round, value and plain values diamond. Edge dash patterns unchanged (value `6 4`, plain `1 4`); unknown edges use a new `--edge-unknown` token. Highlighted and selected edges are 2.5 px in the selection colour, mismatches 3 px.
- **Metrics.** `CANVAS_METRICS` (card 208, header 44, rows 20) unchanged, so cards keep their size. Pills gain a kind-word prefix (at least 40 px; 62 px for `operator`), so chain pills are wider than before.
- **Shell.** Light header with the Nextflow mark drawn in the Nextflow brand colour (token `--brand`, rather than the design's white glyph on an accent tile, so the mark keeps its trademark colours) beside the unchanged "nf-builder" heading, a Read-only badge in read-only, a horizontal canvas toolbar bottom left with a zoom level, and the breadcrumb and plugin strip as floating cards. Column widths stay as UX-02 says.
- **Out of scope** (behaviour the design shows but the app lacks; noted on F-709): problems filter and resizable panel, details More menu, status-bar settings, tab unsaved dot, node error badge, drop-target outline, inline port types, shortcut hints in canvas tooltips.
- Spec UX-01, UX-04, UX-21, UX-22 and QA-12 amended.

## Consequences

- The kind reads as a word and an icon, so colour is never the only signal; handle shape adds channel kind without colour.
- Users see new kind colours; the end-to-end tests read them from tokens.

## Alternatives

- The design's 220 px cards and 22 px rows: moves every layout and test for no step's benefit.
- Keeping the old kind hues: contradicts the approved design and its contrast-checked tokens.
