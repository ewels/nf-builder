# 0084. Configure the params block, the output block, operator chains and channel factories, generalise the Code tab to every kind, and split records, functions and includes into F-323

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

F-305 asks for Configure forms for operator chains, channel factories, the `params` block, the `output` block, records, functions and includes (UX-41, LA-24 to LA-26), with a Monaco field for operator closures. The edit popup (ADRs 0066, 0069, 0078, 0081) opens for processes and workflows, addressed by a `FormAddress`; F-316 already added the `params`, `outputs`, `include` and `statement` addresses to the type, and F-314 added `UpdateParams` and `UpdateOutputs` taking the full row list of their block, but implemented only appends (ADR 0076).

The planner's plan (`docs/plan/handoff/plan-F-305-F-306-F-316.md`) predates F-306, F-308, F-312 and F-314; where the merged code differs, this ADR records what was built:

- `UpdateParams` and `UpdateOutputs` already existed with a row shape of their own (`ParamRow {origin: string | null, name, type, value: string | null}`, `OutputDeclRow {origin, name, type | null, path}`), so the forms **reuse those commands** and convert their own rows to them (`paramRowsOf`, `outputRowsOf`, `formCommand`). Their append-only rule is lifted: change, rename, reorder and remove are now accepted, and unchanged rows keep their bytes.
- `popupTarget(node)` takes no workflow and gives no titles; a params or output node's file comes from its node key (`parseNodeKey`), and the title comes from `formTitle(at, kind)`.
- `FormAddress`, `formAt`, `ReplaceDeclaration.at`, `DeclarationCode.at` and the popup's address-based store were already in place from F-316.

Checked on Nextflow 26.10.7 (oracle cases `f305-*`, built from the Hello world tree of `f308-insert-start`):

- A typed params block with a renamed param (its `params.x` reads renamed) and a new param, an output renamed and re-pathed with its `publish:` entry renamed, a chain whose closure is edited and a factory with a changed and an added literal argument lint clean and run with `-stub`. `nextflow_schema.json` still names the old param and lint does not mind.
- The same tree with the last output removed together with `publish:` and the `output` block lints with one warning (the channel variable is unused) and runs. An `output` block with no entry workflow, or a `params` block with none, is a parse error ("Params block cannot be defined without an entry workflow"), so the Code tab parses those two beside a stub entry workflow.

## Decision

- **Four forms** join the `DeclarationForm` union; each is clone-safe data with `origin`s so untouched rows keep their text and comments:
  - `ParamsForm {params: {origin, name, type, mode: "string" | "expression", value | null}[]}`: the default is Text (single-quoted, `$` not replaced) or Expression, as for directives (ADR 0071). An empty Expression is no default. The type is one text with its `?`.
  - `OutputsForm {outputs: {origin, name, type, path, custom, source}[]}`: rename, retype, change the published path, remove; **no Add** (a new output needs a `publish:` source, which is the palette flow of F-314). A body that is not one `path '...'` is `custom` and kept as written. `source` is what `publish:` gives the name, shown read-only.
  - `ChainForm {receiver, steps}`: the receiver is read-only (it is connected on the canvas). A step is `{kind: "step", operator, args, closure}` (the arguments between the parentheses as written, the trailing closure's text without its braces) or a code row (a step with two closures, `?.`, `*.` or a string method name), kept as written.
  - `FactoryForm {namespace, factory, args}`: the namespace is read-only; an argument is `{name, mode, value}` in Text or Expression mode.
- **`UpdateParams`** rewrites the block: an unchanged row is its own text with its comments, a changed row keeps its comments, a new row is a line, the order is the rows'. A rename renames the `params.<old>` reads in **every script of the project** (one reprint per declaration that reads one; swaps are applied at once). A removed param that a script still reads **refuses**, naming the file ("greeting is still read in main.nf"). No rows removes the block. **`nextflow_schema.json` and config `params.x` are not touched**: a renamed param leaves the schema stale until F-602 syncs it, and lint does not report it. The success path says nothing about it; the form shows a note.
- **`UpdateOutputs`** edits declarations in place (head and path rewritten, comments kept), renames and removes the matching `publish:` entry, and appends new rows as before. A new or renamed name must not clash with a variable of the entry workflow. **Removing the last output removes the `output` block and the `publish:` section together** (checked: lint passes with one unused-variable warning, `run -stub` passes). The printer then leaves out `main:` when no other section follows, as it does for any workflow.
- **`UpdateStatement {target, node, form}`** is new (AR-21). The node is a projection node; its expression is found by range and must be a method call (a chain written with pipes is refused: "Edit it in the Code tab"). A chain is rebuilt from its steps: an unchanged step keeps its node, a changed one is parsed from `operand_.<operator>(<args>) { <closure> }` under the file's flags, and an operator must be in the catalogue, a plugin include, or the step's own. A factory is parsed afresh from its arguments and must be a catalogue factory (the namespace is kept as written). Problems come back on the step and part at fault (`steps.2.closure`). The receiver and the assigned variable are not edited.
- **Entry points**: double-click, Enter and the header Edit open the forms for params, output, chain and factory nodes (`popupTarget`; the params and output forms only for the entry script, "Params are declared in the entry script"; a script with `params.x = ...` assignments or no block refuses when read, "Legacy params are edited in the Code tab"). Code nodes keep the reason "Code nodes have no Configure form yet."
- **The Code tab works for every kind (amends UX-43)**: `ReplaceDeclaration` takes any `FormAddress`.
  - A params block, an output block and an include parse alone as one item of that kind (the two blocks beside a stub entry workflow); a record, an enum, a function and an agent parse alone as one declaration of the name it has now.
  - A chain or factory shows **the node's expression** (not its assignment) and is parsed as the only statement of a workflow under the file's flags; it must be the same kind of node (a chain text for a factory is refused). The text replaces the expression as written.
  - Renames that happen in place in the text (the same count, no swaps) follow: params rename their reads, outputs rename their `publish:` entries, as the forms do.
  - `parseDeclaration`, `formatDeclaration` and `declarationText` work for the four canvas kinds; for records, functions and includes the command works but there is no popup entry yet (F-323).
- **The popup** applies a block or statement form as one command in one group, labelled "Edit params", "Edit outputs", "Edit operator chain" or "Edit channel factory" (`formTitle`); a rename of an unassigned chain or factory's first operator or factory keeps the node selected.
- **`ClosureField`** is a text area until the lazy `closure-editor` chunk (the existing Monaco build, a model of its own, never a file's) has loaded, and stays a text area if the chunk fails. No new dependency; `check:budget` is unchanged because the chunk is already part of the lazy Monaco code.
- **Scope split (`scope-change`)**: records, functions and includes leave F-305 for a new feature **F-323** (M3, depends on F-305): their forms, `UpdateInclude`, the function call-site rules and an Edit button on their rows of the file details Declarations list (FI-31). F-305 keeps params, output, chain and factory and both of its steps. F-319 step 6 asserted "Params nodes have no Configure form yet." and is retargeted to a code node ("Code nodes have no Configure form yet."), its tests with it; nothing is weakened (`scope-change`).

## Consequences

AR-21 names `UpdateStatement` and the full `UpdateParams` and `UpdateOutputs`; UX-32, UX-41 and UX-43 are updated. `features.json` gains F-323 and changes F-305's description and F-319's step 6, so the PR carries the label. Checked by `packages/engine/test/edit/update-params.test.ts`, `update-outputs.test.ts`, `update-statement.test.ts`, `oracle-goldens.test.ts` (`f305-forms`, `f305-output-removed`), the property harness (`updateStatement`, with `addFactory` as its prelude), `service/blocks-code.test.ts`, `form/popup-target.test.ts`, `apps/web/test/block-forms.test.tsx`, `closure-field.test.tsx`, `popup-store.test.ts`, `e2e/popup-kinds.spec.ts` and the oracle job (`f305-*`). No new dependency, package boundary or stored or exported format.

A renamed param leaves `nextflow_schema.json` (and a config's `params.x`) stale until F-602. Record field renames, function parameter changes and include alias changes have no form until F-323. A chain written with pipes can only be edited in the Code tab. A step with two closures is shown as code.

## Alternatives

- **One branch for all seven kinds**: records, functions and includes need `UpdateInclude`, function call-site rules and a file-details entry point; together with the four canvas kinds it is too large to review as one.
- **Rewrite the schema and config reads on a param rename**: F-602 owns the schema. Configs do read params (`outputDir = params.outdir`), but which config files and which reads belong to the pipeline needs the config model, so config files are not rewritten and the form's note warns about it; F-602 is told in its notes.
- **Disable the Code tab for chains and factories**: contradicts the F-304 note that Code is enabled wherever Configure is, and the text is easy to parse as one statement.
- **Allow Add in the outputs form**: a new output needs a `publish:` source and, in a blank project, a placeholder channel; the palette (F-314) already does both.
- **Per-argument nodes for a factory**: a literal's text is the only thing the form edits; re-parsing the call keeps one code path, and a graph argument is just expression text that keeps its port.
