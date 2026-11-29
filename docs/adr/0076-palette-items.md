# 0076. Add every palette item from one worker plan, ask for an include's source in a dialog, and write the first output with a placeholder channel

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

ADR 0060 made the palette add Process and Workflow as one queued task of grouped commands, with names chosen by a worker call and the new node placed by a predicted key; it left the other items focusable, `aria-disabled` and unaddable, and said no dialog asks for a name. F-314 adds the rest: channel factories, Record, Enum, Function, Include, Params, Output, Exec process, Agent, Include pipeline, the Plugins & config scopes and a plugin's functions and factories. ADR 0071 (LA-40) said the first output added creates the `output` block and the `publish:` section, because the blank template can't hold an empty one.

Facts checked on the pinned 26.10.7 release (oracle cases `f314-*`, `docs/research/upstream-bugs.md` entries 29 to 31):
- the entry workflow's `main:` must hold a statement whenever `publish:` is there; `publish:` after an empty `main:`, or alone, is a syntax error;
- `output { x: Channel<Path> { path 'x' } }` with `publish: x = null` lints clean and stub-runs when `main:` has statements; in a blank workflow `main: x = channel.empty()` with `publish: x = x` does;
- `record X {}` is a syntax error; `enum X {}` and `def f() {}` lint clean;
- a typed process with only an `exec:` section lints clean and stub-runs;
- an agent and its call lint clean, but `run -stub` fails with "No agent runner available", and agents have no `stub:` section;
- a pipeline is included as `include { workflow as NAME } from '…'`; with no `params` block it is called `NAME()`; with one, `NAME()` is a lint error and `NAME(record())` lints but fails at run time, while `record(first: <default>)` works;
- an assigned factory nothing reads warns, so a factory is added as a bare statement; `interval`, `watchPath` and `fromLineage` lint clean but never finish or need a lineage store, so their case is lint-only.

## Decision

- **One worker plan per add.** `EngineApi.paletteAddPlan({item, target, choice?})` returns the commands, the undo label, the new item's name, the file to reveal, where its node will appear, a file to open and the toast text, or a refusal that says why; it changes nothing. `canvasStore.addFromPalette` keeps its queued task, discard rollback, group `palette-<session>-<n>` and `refit: false`, and applies the plan's commands as one group (AR-23). `freshName` is widened to every kind (`NEW_EXEC_PROCESS`, `NEW_AGENT`, `NewRecord`, `NewEnum`, `new_function`, `new_param`, `new_output`, and a pipeline's upper-cased folder or file name), with `_2`, `_3` when taken, and the page no longer calls it.
- **Placement.** A plan names its node either by key (a call, `:params`, `:output`) or by kind (a factory, whose key can't be predicted) with the node ids before the add. The page places the first node of that description that wasn't shown before, at the drop point, in the same update as its projection (ADR 0052), and selects it. A node that was already there (Params when a block exists) isn't moved. The placement is used up by the view of the add's last revision.
- **New commands** (AR-21, `EDIT_COMMAND_KINDS`): `AddFactory` (a bare `channel.<name>(<insert>)` statement appended to `main`, the text from the pack's `palette.yaml` `insert:`), `CreateRecord` (a record with one field, or an enum with one constant), `CreateFunction` (`def new_function() {}`), `UpdateParams` and `UpdateOutputs` (the full row list of the block, `origin` null for a new row; F-314 only appends, keeps existing rows byte for byte and refuses other row changes until F-305), `CreateAgent`. Extended: `CreateProcess.variant` (`exec`), `AddCall.arguments` (parsed under the file's flags and refused if they don't parse, AR-24; a pipeline can be called), `AddInclude` (the name `workflow` with an alias and typed sources on both sides, and a `plugin/<id>` source). `Scaffold` gains `execProcess`, `agent`, `record`, `enumType` and `func`. The declarations go after the includes, params block and the other records, enums and functions, before the first process, agent or workflow.
- **The first output (LA-40).** `UpdateOutputs` creates the `output` block after the entry workflow and the `publish:` section. When `main:` has statements it publishes `new_output = null`, as `AddEmit` does; when `main:` is empty it also writes `new_output = channel.empty()` there and publishes `new_output = new_output`, so a factory node feeds the output and the user rewires it. `UpdateParams` and `UpdateOutputs` refuse a named workflow's script ("Params and outputs belong to the entry workflow"), and `UpdateParams` a script with legacy `params.x =` assignments.
- **Include and Include pipeline open a dialog.** This is an exception to ADR 0060's "no name dialogs": a source can't be guessed. `EngineApi.includeCandidates({caller, kind})` lists the processes, workflows, agents, functions, records and enums of other scripts that the caller doesn't bind (Include), or the typed scripts with an entry workflow that don't include the caller (Include pipeline). The dialog is a labelled listbox; Escape or Cancel changes nothing and the browser returns focus to the palette item. A process, workflow or agent is also called. Include pipeline calls a pipeline with no params as `NAME()`, otherwise `NAME(record(<each required param>: null))` with the fields named in the toast, or `NAME(record(<first param>: <its literal default>))` when every param has a default.
- **Agent and step 6.** `f314-agent` is lint clean with its run error recorded as `expect: error`, so F-314's "after the adds the files pass `nextflow lint` and `nextflow run -stub`" holds for every item except Agent, whose run needs a plugin and has no stub; `f314-palette-adds` has no agent. Step 6's text is unchanged.
- **Plugins & config.** `config:<scope>` (not `plugins`) creates `nextflow.config` when missing, adds an empty block with `AddConfigBlock`, and opens the config tab (ADR 0061); a scope that is already there opens the tab with the toast "nextflow.config already has a <scope> scope." and no edit. A plugin's function or factory adds its `include { name } from 'plugin/<id>'` only, with a toast saying to call it where needed (lint-only case `f314-plugin-include`); a plugin's operators wait for F-308's edge insert.
- **Operators** stay `aria-disabled`; F-308 adds them. Refusals are read-only (ADR 0056), a file tab, and those above, toasted as "Couldn't add X: <reason> Nothing was changed."

## Consequences

- Every palette item except operators and the registry's `plugins` row is addable by Enter or a drop, one undo step each.
- The page holds no per-item logic; `paletteAddPlan` is unit-tested in the engine, including that each plan undoes to the exact bytes.
- The pack's `palette.json` gains `insert` and `Scaffold` grows; both are pack data, not stored or exported formats. No new dependency or package boundary.
- A stale placement can't move an old node, but a kind placement can place a later node of the same kind when its add never shows one; the add that ends at its last revision clears it.
- Checked by unit tests in `packages/engine/test/{edit,service}/`, `apps/web/test/`, `e2e/palette-items.spec.ts`, and oracle cases `f314-palette-start`, `f314-palette-adds`, `f314-blank-output`, `f314-agent`, `f314-config-blocks`, `f314-factories-lint` and `f314-plugin-include` (the trees written by the golden tests and matched byte for byte).

## Alternatives

- Building the commands in the page, as F-301 did: it would duplicate pack and refusal logic in the UI against AR-31.
- Predicting a factory's key: it depends on the variable and occurrence counts of the whole workflow; matching by kind is simpler and exact.
- Writing `publish: new_output = null` after an empty `main:`: a syntax error. Refusing the first output until `main:` has a statement contradicts step 4.
- Inserting an include with no choice, or only pointing to the Code view: a source can't be guessed.
- Adding the agent to the step 6 case with a runner configured: the run then downloads a plugin, which the oracle can't do offline.
