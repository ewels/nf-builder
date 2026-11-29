# 0077. Add an input or take by dropping an output on a node, planned in the worker as existing commands

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

ADR 0071 (maintainer feedback of 2026-11-28) asked for adding a take or input by dropping an output on a workflow or process node, and required an ADR when it was built (F-320). Connect needs an input port to exist (ADR 0064). Adding the port is `UpdateDeclaration` for a typed process (ADR 0066) and `AddTake` for a named workflow (ADR 0068), and the connect is `Connect`. The feature left open what happens when the name is taken.

## Decision

- **No new command.** `EngineApi.portDropPlan({path, workflow, from, node})` returns `{revision, offer: "input" | "take", name, type, label, commands}` or a refusal with its reason. It is computed in the worker by `portDropPlan` (`packages/engine/src/edit/port-drop.ts`) and changes nothing.
  - A **typed process** call plans `UpdateDeclaration` of the process's form with one appended input row (`origin: null`, the output's element type: `Channel<Path>`, `Value<Path>` and `Path` all give `Path`), which writes `null` at every call site, then `Connect` to the new port.
  - A **named workflow** call plans `AddTake {name, type}`, where `type` is the full flow type text (`Channel<Path>`) for a typed workflow and null for a legacy one, then `Connect`. Other call sites of that workflow are left without the new argument, as for any `AddTake` (UX-51).
  - **Refused**, with the reason shown as the tooltip and the toast: a registry module ("Registry modules are read-only. Make a local copy first, then add the input."), a legacy process ("Add inputs to legacy processes in the Code view.", until F-306), an output whose type isn't known when the target is typed, an agent, a pipeline, an unresolved or unparsed callee, a node that isn't a call, and the source node itself. The canvas asks only while the pointer rests on a call node: over a params, factory, chain, output, take or emit node it offers nothing (no request, no tooltip, no toast), so the engine's "isn't a process or workflow call" refusal is a safeguard the page doesn't show. The registry refusal says "add the input" for a process and "add the take" for a workflow.
- **Name.** The variable the edge would read (`greeting_file`), else the port id when it says something (not `out`, `$n` or `[n]`), else the source's label in lower case. A node with several outputs uses the port id first, because the variable names the whole result. A name already taken by an input, output or stage directive of the process, by any name it declares or reads (rows kept as written and its body included), or by a name in the workflow or its emits, takes a suffix (`greeting_file_2`, `_3`), as `freshName` does elsewhere. A refusal would leave the user to rename by hand, which is what the drop avoids.
- **Canvas.** While an output is dragged, `nodeAt` finds the node under the pointer. When no handle is near (`toHandle` is null) and the pointer has stayed on one node for `DROP_ADD_DELAY_MS` (1000 ms, `useDropDwell`), the canvas asks for the plan once and shows it in the canvas tooltip: "Drop to add input and connect", "Drop to add take and connect", or the refusal. Releasing the pointer there applies the plan; on a refusal it toasts the reason. Over an input port the connect works as before and no tooltip shows. Read-only mode (ADR 0056) offers nothing and the store refuses.
- **One undo step.** `canvasStore.addPortAndConnect` applies the plan's commands as one history group labelled "Add input <name> and connect" or "Add take <name> and connect", with `refit: false` (ADR 0052). A refused part undoes the parts before it with `discard`, so a refusal leaves nothing to redo (ADR 0060). A plan made at an older revision is still shown (a new projection asks again, and an engine error is tried once more), but the drop refuses it, with a toast, when the revision has moved on. A refusal is toasted by the store, which also takes the drop of a node that offered only a reason.
- **Keyboard.** None here. Connecting by keyboard belongs to F-701 (ADR 0064), and adding a port by keyboard goes with it; the Configure form and the workflow summary's Add take already add ports without the pointer (UX-44, UX-51).

## Consequences

UX-25 and UX-51 describe the drop. AR-21 is unchanged. The engine API gains `portDropPlan` (amends ADR 0043's API list). The plan reads `UpdateDeclaration`'s `InputRow` shape, so a field added to input rows (F-311's `description`) must be added where the row is built (`inputRow` in `port-drop.ts`). Checked by `packages/engine/test/edit/port-drop.test.ts`, `test/service/port-drop.test.ts`, the goldens "f320-drop-start -> f320-drop-input" and "-> f320-drop-take" in `oracle-goldens.test.ts`, the oracle cases `f320-drop-start`, `f320-drop-input` and `f320-drop-take` (the take case lints with one "Parameter was not used" warning, as nothing in the workflow reads the take), `apps/web/test/node-at.test.ts`, `drop-dwell.test.tsx` and `canvas-store.test.ts`, and `e2e/drop-add-port.spec.ts`. No new dependency, package boundary, stored or exported format.

## Alternatives

- Refuse a taken name: leaves the rename to the user, and the drop is for speed.
- A new `AddInput` command: `UpdateDeclaration` already writes the input and the call sites' `null`.
- Offer the add straight away on entering a node: the offer would flash while the user aims at a port.
- A context-menu "Connect to new input of…" with a node picker now: it is a second connection route before F-701 designs keyboard connection.
