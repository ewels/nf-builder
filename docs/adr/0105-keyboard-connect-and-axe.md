# 0105. Connect from the keyboard with a Connect… dialog, and run axe on every main screen

- Status: Accepted (agent)
- Date: 2026-12-05

## Context

F-701 asks for two things: Hello world built from blank with only the keyboard (step 1), and no axe violations on the main screens (step 2; UX-70, QA-10 to QA-14). Connecting ports was drag only (ADRs 0064 and 0077), and focusable handles would collide with the node anatomy F-713 is redrawing. F-710 to F-717 restyle the layout in parallel, so this feature changes behaviour, ARIA and text, not CSS or layout.

## Decision

1. **Connect… dialog.** A node's context menu (Shift+F10 or the menu key) has Connect…, which opens a dialog that lists every input the output can reach (one engine call to `connectionTargets`), plus "New input on …" and "New take on …" for each call node whose drop plan allows one. Refused targets stay in the list, disabled and described by their reason; mismatches are described by their message. Enter connects (one undo step, a toast names both ends); Escape closes and returns focus to the node. This is the keyboard route for connecting by port and for drop-on-a-node, and amends ADRs 0064 and 0077. There is no single-key shortcut, because C is the view-mode key. The item is absent in read-only mode and disabled, with "This node has no outputs.", on a node without outputs.
2. **Step 1.** "Build Hello world" is read as "yield a project whose graph is equivalent to Hello world's": the params, the factory, the process with its input, output and script, the connection and the published output. An oracle case, `f701-keyboard-hello`, holds the files the keyboard test produces; it must lint clean and run with `-stub`, and the test fails unless the project's files equal it. The keyboard flow renames the process, the output and its path, so these match Hello world: `SAY_HELLO` at `modules/local/say_hello/main.nf`, the param `greeting`, the output `greeting_file` published to `'greetings'`. Two names differ, because no keyboard-reachable form renames a variable: the factory's variable is `of_ch` (Hello world: `greetings`) and the call's is `say_hello` (Hello world: `greeting_file`). The doc comments, README, manifest and schema text are not part of the graph either. The test also counts every `pointerdown`, `mousedown`, `mouseup` and `click` that is not the browser's own activation of a button by Enter or Space (trusted, no pointer, just after that key went down), so `locator.click`, `dispatchEvent` and `element.click()` fail it.
3. **Axe.** `e2e/a11y.ts` runs the WCAG 2.0, 2.1 and 2.2 A and AA rule sets on every main screen (welcome, New project, the builder in Graph, Split and Code, the Connect… dialog, the edit popup's Configure and Code tabs, the config form, the schema builder, the meta.yml form, Files, the problems panel and the read-only view) in light and dark. Two narrow exclusions:
   - the canvas drawing (`.react-flow__edges`, `.react-flow__nodes`) is left out of `color-contrast` only, as QA-10 allows; node text contrast is still covered by `e2e/theme.spec.ts` (F-706 step 3);
   - the chain toggle (`.canvas-chain-toggle`) is left out of `target-size` only. It is 18 px at 100 % zoom and scales with the graph, but WCAG 2.5.8's equivalent-control exception applies: Expand chain and Collapse chain in the node menu do the same at full size.
   `expectNoAxeViolations` is reusable: F-710 to F-717 call it for the screens they redesign.
4. **Contrast token.** The light `--code-line-number` is `#5f6b7a` (5.06:1 on its background; the design's value was 4.35:1, below the 4.5:1 AA minimum). It differs from `docs/design/tokens.css` on purpose.
5. **Keys.** Escape on a focused node clears the whole selection. `/` focuses the palette search (switching the left column from Files to Components first), `F` fits and `L` lays out; none fire in text fields, code editors or dialogs, with a modifier or on key repeat, and `L` is inert in read-only mode. A selection live region announces "N nodes selected", the node's title or the channel, and "Selection cleared".
6. **Left as they are.** No read-only "Edit anyway" override (ADR 0056 stands: 1024 px CSS width; zooming the browser out widens it). No problems-panel shortcut (the status-bar counts are buttons). Palette items stay native tabbable buttons (ADR 0060).

## Consequences

- Every mouse action on the canvas has a keyboard route, and the proof is a test that cannot be passed with a pointer.
- Axe runs in the existing Playwright jobs on 14 screens in two schemes; a regression fails CI. Screens F-710 to F-717 add are checked by their own tests.
- The Connect… dialog has no undo label naming the nodes (`commandLabel` has no projection to name them); the toast does.
- Two variable names in the keyboard-built project differ from Hello world until a form can rename them.

## Alternatives

- Focusable port handles on nodes: collide with F-713's anatomy and double the tab stops per node.
- A single-key connect shortcut: C is taken by the view mode.
- A "graph equivalent" check by comparing the projection instead of files: weaker, and it would not run the result through Nextflow.
- Excluding the whole canvas from axe: hides real violations in node markup.
