# Plan: F-701 keyboard coverage and accessibility

Steps: (1) build the Hello world template from blank using only the keyboard; (2) axe reports no violations on the main screens. Spec UX-70, QA-10 to QA-14. F-710 to F-717 redesign the layout in parallel: no CSS or layout restructures here; behaviour, ARIA and text only.

## Today

G, S, C, undo and redo, copy and paste, Delete, Enter, Escape and Shift+F10 are done. Missing: `/` (search), `F` (fit), `L` (auto-layout); keyboard port connection (the engine has `connectionTargets` and `portDropPlan`; the canvas store has `addPortAndConnect`, one undo step); a selection live region; axe runs only `color-contrast` (`e2e/design.ts` `contrastViolations`, `e2e/theme.spec.ts`). Shift+Enter may already extend the selection (`multiSelectionKeyCode` includes Shift): test first.

## Decisions (ADR 0105, Accepted (agent); amends ADRs 0064 and 0077)

1. Keyboard connection is a "Connect…" dialog opened from the node's context menu (Shift+F10 or the menu key) and the details pane is not changed; no focusable handles (they would collide with F-713's node anatomy). No single-key shortcut (C is the view-mode key); the menu is the keyboard route.
2. Step 1 reads as: the keyboard build yields a project equivalent to Hello world's graph (params, factory, process with input, output and script, connection, output), checked by an oracle case `f701-keyboard-hello` that must lint clean and run `-stub`. The process stays at the path the palette gives it; the template's doc comments, manifest and schema are not part of the graph.
3. Axe runs WCAG 2.0/2.1/2.2 A and AA rules on every main screen in light and dark. The canvas drawing (`.react-flow__edges`, `.react-flow__nodes`) is excluded from `color-contrast` only (QA-10's canvas exemption); every other rule checks it.
4. No read-only "Edit anyway" override for v0.1 (ADR 0056 stands: 1024 px CSS width; zooming out the browser widens it). No problems-panel shortcut (the status-bar counts are buttons). Palette items stay native tabbable buttons (ADR 0060).
5. The axe helper is reusable: F-710 to F-717 call `expectNoAxeViolations` for their screens (appended to their notes).

## Files

Engine (pure): new `packages/engine/src/edit/connect-choices.ts`, exported from `index.ts`:
```ts
export type ConnectChoice =
  | { readonly kind: "port"; readonly node: string; readonly port: string; readonly label: string;
      readonly status: ConnectionStatus; readonly reason: string | null }
  | { readonly kind: "add"; readonly node: string; readonly label: string; readonly plan: PortDropResult };
export function connectChoices(view: CanvasView, from: PortRef,
  targets: readonly ConnectionTarget[],
  drops: ReadonlyMap<string, PortDropResult | EngineRefusal>): ConnectChoice[];
```
Labels "DESCRIBE · sample", "New input on SAY_HELLO", "New take on TALLY". Order: ok, mismatch, add, refused; refused carry their reason. Service API unchanged. (Check the real type names in the engine and adapt.)

Web:
- `apps/web/src/canvas/connect-dialog.tsx`: `ConnectDialog({ from, outputs, choices, onChoose, onClose })` on the shared `dialog` frame (`dialog-body`, `dialog-buttons` once F-710 lands; use what main has); a `Select` for the output when the node has more than one; a `Listbox` of choices, refused ones `aria-disabled` and described by their reason, mismatches described by their message; Enter connects; Escape closes and returns focus to the node.
- `canvas-store.ts`: `connectChoices(from: PortRef, session?: number): Promise<readonly ConnectChoice[] | null>` (one `connectionTargets`, `portDropPlan` per call node in parallel). Choosing runs `connect(from, to)` or `addPortAndConnect(plan)`; toast "Connected X to Y".
- `canvas-actions.ts`: node action `{ id: "connect", label: "Connect…" }`; left out in read-only; disabled with "This node has no outputs." when it has none.
- `apps/web/src/canvas/selection-announcement.ts`: `selectionMessage(selection, labelOf, edge)` → "SAY_HELLO selected", "3 nodes selected", "Channel greetings to SAY_HELLO selected", "Selection cleared".
- `workflow-canvas.tsx`: one visually hidden `role="status"` with that message; node description "Press Enter or Space to select, Shift+Enter to add to the selection, then the arrow keys to move it"; remove the stale "nodes can't be deleted yet" comment; edge description "its name gives its type" instead of "hover to see its type".
- `apps/web/src/shell/page-keys.ts`: `pageKeyAction(e, ctx): "search" | "fit" | "layout" | null`; hook `use-page-keys.ts`; fit and layout reach the canvas through `registerCanvasCommands(tab, { fit, layoutAll })` beside `registerViewport` in `viewport.ts`. None fire in text fields, Monaco, dialogs, with modifiers or on key repeat; L is inert in read-only, F is not.
- `apps/web/src/views/*`: when a mode switch removes the focused node, focus moves to the code editor (or the tab panel), not the body.

End to end: `e2e/a11y.ts` with `AXE_TAGS`, `axeViolations(page, opts)`, `expectNoAxeViolations(page, screen, opts)`, `MAIN_SCREENS` (welcome, New project, builder in Graph, Split and Code, edit popup Configure and Code, config form, schema builder, meta.yml form, Files, problems panel, read-only); fold `contrastViolations` into it (keep its callers working). New `e2e/a11y.spec.ts`, `e2e/keyboard.spec.ts`. Oracle case `f701-keyboard-hello` in `tools/oracle/cases/cases.yaml`. Wait past "Loading the form…" before axe on lazy forms.

## Tests (write first)

- `packages/engine/test/edit/connect-choices.test.ts`: "F-701 QA-11 UX-25: choices order ok, mismatch, add, refused; refused carry the reason"; "F-701 UX-51: a call node gets an add choice from its drop plan; a refusal gives none".
- `apps/web/test/selection-announcement.test.ts`: "F-701 QA-11: one, many, an edge and none".
- `apps/web/test/page-keys.test.ts`: "F-701 UX-70: / F L; none in fields, Monaco, dialogs, with modifiers or on repeat; L inert read-only".
- `apps/web/test/canvas-actions.test.ts`: "F-701 QA-11: Connect… on nodes with outputs, absent read-only".
- `apps/web/test/connect-dialog.test.tsx`: "F-701 QA-11: refused choices aria-disabled and described; Escape calls onClose".
- `e2e/keyboard.spec.ts`: "F-701 step 1 UX-70 QA-11: build Hello world from blank with only the keyboard; the files equal f701-keyboard-hello" (only `page.keyboard`; assert no mouse or click use); "F-701 QA-11 UX-25: Connect… lists the targets; a refused one is disabled with its reason; Enter connects in one undo step"; "F-701 QA-11 UX-25 UX-51: Connect… 'New input on COUNT' on f320-drop-start gives f320-drop-input; one undo restores it"; "F-701 QA-11 UX-26: Shift+Enter extends the selection; the live region reads '2 nodes selected'; Escape announces 'Selection cleared'"; "F-701 UX-70: / focuses the palette search; F fits; L lays out; none fire in a text field, Monaco or a dialog"; "F-701 QA-11: C from a focused node puts focus in the code editor"; "F-701 QA-11: Ctrl+M then Tab leaves the Code view's and the popup's Monaco".
- `e2e/a11y.spec.ts`: per screen and scheme "F-701 step 2 QA-14 QA-10: axe reports no violations on <screen> (<scheme>)".

## Tasks (each: `pnpm check` green, then the grep)

1. `connectChoices` + unit tests.
2. Store `connectChoices`, `ConnectDialog`, the Connect… action. `--grep "F-701 QA-11 UX-25|F-302|F-320"`.
3. Selection live region, description text, Shift+Enter. `--grep "F-701 QA-11 UX-26|F-310|F-206"`.
4. `page-keys` and `registerCanvasCommands`. `--grep "F-701 UX-70|F-208|F-703"`.
5. Focus after a mode switch; Monaco exit tests. `--grep "F-701 QA-11: C from|Ctrl\+M|F-208"`.
6. Oracle case and the step 1 test. `pnpm oracle` on the case (Java 17+), then `--grep "F-701 step 1"`.
7. `e2e/a11y.ts`, the move of `contrastViolations`, `a11y.spec.ts`; fix violations with attribute or text changes only. `--grep "F-701 step 2|F-706"`.
8. ADR 0105, README row, `progress.md`, notes. `pnpm check`, `pnpm smoke`, `--grep F-701`.

## Deferred (append to F-701 notes with the reason)

WCAG 2.5.7 column resize: shell markup is F-713's. New project radio groups and focus order: F-712 rebuilds the dialog (axe runs on it now). Problems panel roving list and focus: F-717. Popup Code and Configure tabs, Format button, discard prompt: F-711. Registry plugin rows, config dialogs, Add take and Add emit forms: F-711, F-712, F-715, each calling `expectNoAxeViolations`. Richer Connect undo label: `commandLabel` has no projection to name nodes from; the toast names both ends. Files tree `*` and focus after opening: F-716.
