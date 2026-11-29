# 0080. Insert an operator into an edge as one command, keep the selected edge in the store, and expand chains in place

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

F-308 adds operators to the canvas: dropping one on an edge inserts it into the chain, and chains expand and collapse in place (UX-15, UX-28, ADR 0008). ADR 0064 kept edge selection local to the canvas component, which cannot serve a key press in the palette, and ADR 0060 left operators unaddable and AR-21's `AddChain` unbuilt. An operator needs a receiver, so it has no meaning on empty canvas.

## Decision

- **`InsertOperator {target, to, operator}`** (AR-21). `to` is an input port of the target workflow. The command reads the argument `E` that port reads and writes `E.<operator><text>`, then reprints the declaration. The text after the name comes from the pack's palette (`insert:`, checked by oracle case `f314-operator-inserts`), or is `()` for a name the script includes from a plugin. An edge into a chain's receiver therefore prepends, and an edge out of an inline chain appends, so the chain stays one node (ADR 0008). Assignments are not touched, so no unread variable appears (F-310). An argument that is not a primary expression would be parenthesised first.
  - It refuses, with the reason: edges read inside another expression (`direct: false`, as `record(input: x)`); a code node's input; an emit or output fed by name; an input read some other way than as an argument (a legacy pipe); an input with nothing connected; an operator the palette doesn't offer; an operator with no catalogue entry for what the edge carries ("filter works on channels; this edge carries a value."), also for a plain value. An operator included from a plugin is not checked against the catalogue.
  - Label "Insert <operator>". The layout carry needs no hint: matching nodes by kind already gives a chain that gained a first operator its old position (a test pins it).
- **One plan for every add.** `PaletteAddRequest` gains `edge?: PortRef`; for an operator (`operator:<name>` or `plugin:<id>:operator:<name>`) `paletteAddPlan` returns `[InsertOperator]`, preceded by `AddInclude {source: "plugin/<id>"}` for a plugin operator the script doesn't include yet. Its placement is `{kind: "chain", notIn}` when the insert makes a new chain, and none when it joins one (the chain keeps its place). The page applies the plan with `addFromPalette`'s queue, group, rollback and `refit: false`, through `canvasStore.insertOperator({item, tab, edge, at})`, which looks up the edge's input port in the tab's projection. No new `EngineApi` method.
- **Drop on an edge.** An operator drag also carries `application/x-nf-builder-operator`, because the key can't be read before the drop. While it is over the canvas the edge under the pointer (`edgeAtPoint`, from `elementsFromPoint` and the edge's `data-id`) is drawn with `is-drop-target`; that is not a selection, and the drop neither selects nor disconnects it. The drop effect stays `copy` over the whole canvas so that a drop elsewhere reaches the page. On empty canvas the drop toasts "Drop an operator on an edge to insert it." and changes nothing. Read-only (ADR 0056): the store refuses before any engine call, and the palette is not shown.
- **Keyboard.** `selectedEdge` and `selectEdge` move from `workflow-canvas.tsx` state into the canvas store (amends ADR 0064's canvas-local edge selection). Enter (or a click) on an operator in the palette inserts it into the selected edge, and the layout places the chain; with no edge selected the toast says "Select an edge on the canvas, then press Enter to insert map." The edge stays selected while focus is in the palette, so the canvas no longer clears it on blur; focusing anything else in the canvas still does, and Delete still acts only on the canvas. The store clears it when a project or tab is shown or the edge is gone.
- **`AddChain` is removed from AR-21.** An operator dropped on empty canvas has no receiver, so no command is needed.
- **Expand and collapse.** `CanvasViewOptions.expanded` draws a chain as a card with a row per step (`steps`, each port's `row`); handle ids don't change, so edges stay attached, and nothing is relaid out. A disclosure button in the node (`aria-expanded`, a real button: Tab, Enter, Space) and the menu items "Expand chain" and "Collapse chain" toggle it, also read-only. The state is `canvasStore.expandedChains` (tab to node ids), for the session only and cleared when a project is shown or closed; nothing is stored, so no format changes. A chain whose first operator changes gets a new node key and comes back collapsed. A toggle holds the viewport for 1.5 s, so the nodes being measured again don't refit it.

## Consequences

UX-15, UX-28, AR-21 and IO-33 are updated. Plugin operators can be inserted like core ones (IO-33). The edit harness gains `insertOperator` (accepted on every corpus pin); the engine API list of ADR 0043 is unchanged. Checked by `packages/engine/test/edit/insert-operator.test.ts`, `test/service/palette-add.test.ts`, `test/canvas/view.test.ts`, `test/layout/carry.test.ts`, the golden "f308-insert-start -> f308-insert-filter" with its oracle cases, `apps/web/test/edge-hit.test.ts`, `canvas-store.test.ts`, `canvas-actions.test.ts`, `canvas-nodes.test.tsx` and `use-palette-add.test.ts`, and `e2e/operator-chains.spec.ts`. No new dependency, package boundary, stored or exported format.

## Alternatives

- Keep `AddChain` for a drop on empty canvas: an operator with no receiver can't be written.
- An edge context-menu item "Insert operator…" with a listbox: a second route besides Enter on the palette item; Enter on the selected edge is enough for the keyboard.
- Highlight and insert by reading the dragged key in `dragover`: browsers hide it until the drop.
- Keep clearing the edge selection on blur and select the edge from the palette: the palette can't know which edge.
- Store expanded chains in the layout file: expansion is a view state and would change a stored format.
