# Plan: F-315, copy and paste operator, factory, chain and code nodes

Written by the planner on 2026-11-28 from `main` at `f837314`, for the state after `feat/F-318` and `feat/F-319` (toasts replace the clipboard notice; context menu in `apps/web/src/canvas/canvas-actions.ts`) merge. I changed nothing except this file. Paths are relative to the repository root.

## 0. Scope

**Steps:** (1) copy a channel factory, the operator chain it feeds and the process call the chain feeds, paste into another workflow: all three come across with their connections, as one undo step; (2) copy a code node and paste it into another workflow: its statement uses channel names that exist in the target, or the paste is refused naming each name it can't resolve, and nothing changes; (3) after the pastes the files pass `nextflow lint` and `nextflow run -stub` (oracle case, byte for byte).

**In scope:** `buildFragment` and the worker-side paste (one group, discard rollback, positions through the layout path, ADR 0052) extended to factory, chain and code nodes; renaming the variables they assign when the target already uses the name; resolving the names they read from outside the selection; the context menu's Copy disabled with a reason for nodes that still can't be copied (UX-26 "shown disabled with the reason"); refusal of delete and paste in read-only (already true, ADR 0056, kept by tests).

**Out of scope:** take, emit, params and output nodes (still refused); copying across browser tabs (ADR 0067); adding missing params declarations (open point 4); the palette's `AddFactory`/`AddChain` (F-314), which may later reuse this feature's command.

## 1. Findings

- **UX-26 / ADR 0067:** copy carries process and workflow calls only; other nodes refuse with "X can't be copied yet: only process and workflow calls can." (`packages/engine/src/clipboard/fragment.ts` `buildFragment`). Paste = `CreateFile`s, `AddInclude`s, `AddCall`s, `Connect`s under group `paste-N`, labelled "Paste N nodes"; a refused part is rolled back with a discarding undo; inputs fed from outside the selection stay unconnected. `planPaste` (`clipboard/paste.ts`) decides aliases (`called`, `taken`) shown in the page's "Paste with new names?" dialog. **AR-23:** one user action, one step. **AR-24:** a command that wouldn't parse is refused before writing.
- **Projection** (`packages/lang-core/src/projection.ts`): `FactoryNode`, `ChainNode`, `CodeNode` (`text` = the statement's exact source); `Projection.statements` lists each top-level main statement with the node ids it made and the names it binds; one statement can make several nodes (`ch = channel.of(1).map { … }` gives a factory and a chain). Code node inputs come from `statementVariables` (`projection/free-variables.ts`, `FreeRead {name, properties, range, inClosure}`, `Write {name, range}`).
- **Editing helpers:** `AddCall` appends a bare `CALLEE()` and reprints the workflow (`reprintDeclaration`); `Connect` can't feed a code node's input (its ports have `argument: null`), so code and chain inputs can't be rewired by `Connect`; `clearArgument` and `dropUnreadAssignments` exist (`edit/workflow.ts`, `edit/unread.ts`); `form/declaration-text.ts` parses text alone under a file's feature flags (`flagPrefix`, `parseDeclarationText`); `freshName(base, taken)` gives `base`, `base_2`, …; `namesInWorkflow`, `builtinNames`.
- **Lint facts checked by the planner on 26.10.7** (scratch copies, not memory):
  - an assignment nothing reads warns "Variable was declared but not used", so a pasted call whose result no copied node reads must be written bare, as F-310's `AddCall` does;
  - a read of an undeclared `params.x` in a file whose typed `params` block declares other params is a lint **error** ("Unrecognized parameter `loud`"); with an empty `params {}` it lints clean and the run only warns ("Access to undefined parameter");
  - the trees in 4.4 lint as recorded there and stub-run (`[SUCCESS]`).
- Web: `canvas/canvas-store.ts` (copy, paste, alias dialog through `paste-dialog.tsx`, clipboard messages, now toasts after F-319); `canvas/canvas-actions.ts` `NodeFacts {opens, editReason}`, Copy always enabled; `canvas/workflow-canvas.tsx` fills `NodeFacts`.
- Tests to change by design (not weakened): `packages/engine/test/clipboard/fragment.test.ts` "F-310: a chain or factory node refuses, naming it" becomes the take/emit/params/output refusal with the same assertions; the new ADR records why.

## 2. Design

### 2.1 What a copy carries
- **Units.** A selected node of kind `factory`, `chain` or `code` copies its whole top-level statement (every node the statement made, found through `Projection.statements`); the summary counts the nodes that come along (open point 1). A selected call whose statement is only that call stays an F-310 call unit. When the fragment holds any statement unit, every call unit in it is carried as a statement too, so all connections travel as names; a calls-only fragment keeps F-310's path and bytes unchanged (open point 2).
- **`FragmentStatement`** per copied statement: the statement's source text (its range, without attached comments: open point 6); the node ids it made, with offsets; and, as ranges relative to the text, every **write** (`Write`), every **free read** (`FreeRead`, `params.x` reads kept with their property), every **callee identifier** of a copied call (with its definition, as `FragmentNode` holds now), and for call statements each **argument** fed from outside the selection.
- **Read classes**, decided at copy time: `internal` (bound by an earlier copied statement), `callee` (a copied call's name, as in `P.out.x`), `params`, `external` (anything else). A read inside a closure is classified the same way.
- **Still refused**, now as a disabled reason too: take, emit, params and output nodes ("<label> can't be copied: takes, emits, params and outputs belong to their workflow."). Calls of plugin, pipeline or unresolved callees stay refused as in F-310. Size limits unchanged.

### 2.2 Planning a paste (`planPaste`, extended)
1. Files, includes and callee aliases exactly as F-310 (same `called`/`taken` dialog).
2. **Writes:** each name a copied statement assigns gets `freshName(name, taken)` against the target workflow's names, the file's scope, builtins and names planned so far (`greetings` → `greetings_2`); internal reads follow.
3. **External reads** (code, chain and factory statements): the name must be visible in the target workflow (a take, or a name assigned in `main`); otherwise the paste is refused before anything is written, naming every unresolved name once: "Couldn't paste: `upper` and `greetings` aren't defined in the entry workflow. Nothing was changed." **Outside-fed call arguments** are cleared, as F-310 leaves them unconnected (last positional and named arguments removed, earlier positional ones `null`, as `clearArgument`).
4. **Params reads:** when the target file has a typed `params` block, every `params.x` read must be declared there, else the same refusal names `params.x` (open point 4).
5. **Unread call results:** a copied `x = P(…)` whose `x` no copied statement reads is written as `P(…)`.
6. The final text of each statement is built by splicing those ranges (renames, aliases, cleared arguments, dropped assignment targets). `PastePlanned` gains `renames: readonly {from: string; to: string}[]` for the success toast; the alias dialog is unchanged.

### 2.3 Running it (`pasteGroup`, worker)
- Same group, label and rollback. Order: `CreateFile`s, `AddInclude`s, then either F-310's `AddCall` + `Connect` (calls only) or **one `AddStatements`** with every statement in source order (source order is already a valid dataflow order).
- **`AddStatements {kind: "addStatements"; target: WorkflowTarget; text: string}`** (new command, AR-21): parses `text` as the `main:` statements of a synthetic workflow under the target file's flags (`flagPrefix`), refuses text that isn't only statements, appends them to the target workflow's `main` and reprints the declaration once (`reprintDeclaration`). It doesn't resolve names; the planner did. F-314 may reuse it for factories and chains.
- **Ids:** the pasted nodes are the nodes of the last K entries of the target projection's `statements`, matched to the copied nodes in order; positions through `writeSidecar` as now.
- **Page:** success toast "Pasted N nodes and M connections." plus "Renamed greetings to greetings_2." when there are renames; refusals as error toasts (F-319). `canvas-actions.ts`: `NodeFacts` gains `copyReason: string | null` and Copy is disabled with it.

## 3. Files

| Path | Change |
|---|---|
| `packages/lang-core/src/edit.ts` | `export interface AddStatements { readonly kind: "addStatements"; readonly target: WorkflowTarget; readonly text: string }`; `EditCommand`, `EDIT_COMMAND_KINDS` |
| `packages/engine/src/edit/commands/add-statements.ts` (new) | `export function addStatements(state: EditState, command: AddStatements): TextPatch[]` |
| `packages/engine/src/edit/apply.ts`, `history/labels.ts` | case; label "Add statements" (inside a paste the group label "Paste N nodes" wins) |
| `packages/engine/src/clipboard/fragment.ts` | `export type FragmentUnit = FragmentNode \| FragmentStatement`; `export interface FragmentStatement { readonly kind: "statement"; readonly nodes: readonly { source: string; offset: Point }[]; readonly text: string; readonly writes: readonly TextSpan[]; readonly reads: readonly FragmentRead[]; readonly callees: readonly FragmentCallee[]; readonly outsideArguments: readonly ArgumentSpan[] }`; `export interface FragmentRead extends TextSpan { readonly class: "internal" \| "callee" \| "params" \| "external"; readonly property: string \| null }`; `interface TextSpan { readonly start: number; readonly end: number; readonly name: string }` (offsets in `text`); `interface FragmentCallee extends TextSpan { readonly definition: string; readonly kind: "process" \| "workflow"; readonly inline: boolean }`; `interface ArgumentSpan { readonly start: number; readonly end: number; readonly remove: boolean }` (`remove` false writes `null`); `NodeFragment.statements: readonly FragmentStatement[]`; `export function copyReason(node: GraphNode): string \| null` |
| `packages/engine/src/clipboard/statements.ts` (new) | `export function statementUnits(state: EditState, request: CopyRequest): readonly FragmentStatement[]`; `export function statementText(unit: FragmentStatement, names: StatementNames): string` (the splice); `export interface StatementNames { writes: ReadonlyMap<string, string>; callees: ReadonlyMap<string, string>; dropAssignment: boolean }` |
| `packages/engine/src/clipboard/paste.ts` | `PastePlan` gains `statements: readonly string[]` (final texts) and `renames`; external and params resolution; `setupCommands` unchanged |
| `packages/engine/src/service/service.ts`, `service/types.ts` | `pasteGroup` statement path; `PastePlanned.renames`; `Pasted` unchanged |
| `packages/engine/src/index.ts` | export `copyReason` |
| `apps/web/src/canvas/canvas-actions.ts`, `workflow-canvas.tsx` | `NodeFacts.copyReason`; Copy `disabled: facts?.copyReason ?? null` |
| `apps/web/src/canvas/canvas-store.ts` | paste toast text with renames |
| `tools/oracle/cases/cases.yaml`, `f315-copy-source/`, `f315-paste-chain/`, `f315-paste-code/` | section 4.4 |
| `e2e/clipboard-statements.spec.ts` (new), `e2e/clipboard.ts` | helpers reused |
| Docs | UX-26 (what a copy carries, renames, name resolution), AR-21 (`AddStatements`), new ADR amending ADR 0067, `docs/adr/README.md` |

## 4. Tests (write first)

### 4.1 Engine (`pnpm --filter @nf-builder/engine test`)
- `test/clipboard/fragment.test.ts`:
  - "F-315 UX-26: a factory, its chain and the call it feeds copy as statement units with their offsets and internal reads".
  - "F-315: selecting only the chain of `ch = channel.of(1).map { … }` copies the whole statement and counts both nodes".
  - "F-315: take, emit, params and output nodes refuse naming the node; copyReason gives the same text" (replaces the F-310 chain/factory refusal, ADR).
  - "F-315: a calls-only selection gives the F-310 fragment unchanged".
- `test/clipboard/paste.test.ts`:
  - "F-315 step 1: into hello-world, `greetings` is renamed `greetings_2`, SAY_HELLO is offered as SAY_HELLO_2, and the statement texts are those of f315-paste-chain".
  - "F-315 step 2: a code node reading `upper` and `greetings` resolves in a target that has both".
  - "F-315 step 2: in the blank template it refuses naming `upper` and `greetings`, each once; nothing is planned".
  - "F-315: an undeclared `params.x` refuses when the target has a typed params block, and passes with no params block (open point 4)".
  - "F-315: an outside-fed call argument is cleared; an unread call result is written bare".
- `test/edit/add-statements.test.ts`: "F-315 AR-21: appends statements to main and reprints once"; "F-315 AR-24: text that doesn't parse, or holds a declaration, is refused and nothing changes"; "F-315: typed and legacy files parse the text under their own flags".
- `test/service/clipboard.test.ts`: "F-315 step 1 AR-23: one paste is one undo step and undo restores every byte"; "F-315 ADR-0060: a refused part discards the group; the message ends 'Nothing was changed.'"; "F-315 ADR-0052: pasted factory, chain and call get positions from `at` plus offsets".
- `test/edit/harness.ts`, `properties.test.ts`: `addStatements` examples (corpus harness iterates `EDIT_COMMAND_KINDS`).
- `test/edit/oracle-goldens.test.ts`: "f315-copy-source + template-hello-world -> f315-paste-chain" and "-> f315-paste-code" through copy and paste, byte for byte.

### 4.2 Web (`pnpm --filter @nf-builder/web test`)
- `test/canvas-actions.test.ts`: "F-315 UX-26: Copy is enabled on factory, chain and code nodes and disabled with the reason on take, emit, params and output nodes".
- `test/clipboard-store.test.ts`: "F-315: the paste toast names renamed variables"; "F-315 ADR-0056: read-only paste and delete make no engine call".

### 4.3 End-to-end (`pnpm test:e2e -- --grep F-315`), `e2e/clipboard-statements.spec.ts`
- "F-315 step 1 UX-26 AR-23: copy greetings, its map chain and SAY_HELLO from f315-copy-source, paste into Hello world: three nodes and two connections, one undo restores the target": accept the SAY_HELLO_2 dialog; assert node labels and edges; project files equal `f315-paste-chain`; one Undo gives the template bytes.
- "F-315 step 2 UX-26: paste the `selected` code node: into the pasted project it reads upper and greetings; into a blank project it is refused naming both and nothing changes".
- "F-315 step 3: the project after both pastes equals oracle case f315-paste-code byte for byte".
- "F-315 ADR-0056: read-only: paste is inert and Copy of a chain still fills the clipboard".

### 4.4 Oracle (`pnpm oracle`, CI `oracle`). All three trees were linted and stub-run by the planner on 26.10.7.
- `f315-copy-source`: hello-world with its entry workflow's `main:` as below; `lint: {expect: ok, clean: true}`, `run: {expect: ok}`.
  ```nextflow
  greetings = channel.of(params.greeting)
  upper = greetings.map { g -> g.toUpperCase() }
  greeting_file = SAY_HELLO(upper)
  selected = upper ?: greetings
  selected.view()
  ```
- `f315-paste-chain`: hello-world plus `include { SAY_HELLO as SAY_HELLO_2 } from './modules/local/say_hello/main.nf'` after the first include, and after `greeting_file = SAY_HELLO(greetings)`:
  ```nextflow
  greetings_2 = channel.of(params.greeting)
  upper = greetings_2.map { g -> g.toUpperCase() }
  SAY_HELLO_2(upper)
  ```
  `lint: {expect: ok, clean: true}`, `run: {expect: ok}`.
- `f315-paste-code`: `f315-paste-chain` plus `selected = upper ?: greetings` at the end of `main`; `lint: {expect: ok}` with one warning, "Variable was declared but not used" on `selected` (the pasted node's output is unconnected, as on the canvas; record it in `about`), `run: {expect: ok}`. The builder confirms the projection makes `selected = upper ?: greetings` a code node with inputs `upper` and `greetings`; if not, pick another code statement and re-check it with the oracle.

## 5. Tasks

Branch `feat/F-315`, after F-318 and F-319 merge. `pnpm format && pnpm check` before each commit.

1. **AddStatements.** Type, command, label, harness, tests. Done: `pnpm --filter @nf-builder/engine test && pnpm check`.
2. **Statement units in the fragment.** `statements.ts`, `buildFragment`, `copyReason`, fragment tests (with the replaced refusal test). Done: `pnpm --filter @nf-builder/engine test`.
3. **Planning.** Renames, external and params resolution, cleared arguments, bare results, statement texts; paste tests. Done: same.
4. **Worker paste.** `pasteGroup` statement path, ids from `statements`, positions; service tests. Done: same, plus `pnpm test:corpus`.
5. **Oracle cases and goldens.** Done: `pnpm oracle` (local Java) or CI `oracle` green.
6. **Page.** `copyReason` in `canvas-actions.ts` and `workflow-canvas.tsx`, toast text; web tests. Done: `pnpm --filter @nf-builder/web test && pnpm test:e2e -- --grep "F-310|F-319"`.
7. **End-to-end.** Done: `pnpm test:e2e -- --grep F-315`, `pnpm smoke`.
8. **Records:** ADR, UX-26, AR-21, `features.json`, `progress.md`, delete this plan. Done: `pnpm check`.

## 6. Open points

1. **Partial statements.** Selecting the chain of a statement that also makes a factory. Recommend copying the whole statement and saying so in the copy toast ("Copied 2 nodes: the whole statement of upper."). Alternative: refuse until every node of the statement is selected.
2. **Mixed fragments carry calls as statements.** Recommend it (connections travel as names, no `Connect` into code inputs needed), keeping F-310's `AddCall`/`Connect` path for calls-only fragments so f310 bytes don't change. Alternative: one statement path for all pastes (simpler code; re-baseline the f310 goldens through an ADR).
3. **Renaming assigned variables.** Recommend silent `freshName` renames listed in the success toast. Alternative: add them to the "Paste with new names?" dialog with the callee aliases.
4. **`params.x` reads.** Typed params blocks make undeclared reads lint errors. Recommend refusing, naming each param, until a params command exists (`UpdateParams`, F-305/F-314); with no typed params block, carry as written. Alternative: add the declarations from the source's params block (needs `UpdateParams` now).
5. **Statements inside `if`.** A branch statement copies without its guard, as F-310's calls already do. Recommend that, stated in the ADR. Alternative: refuse guarded statements.
6. **Comments.** Recommend not carrying comments attached to a copied statement (calls don't carry theirs either). Alternative: carry leading comments.
7. **Legacy statements into typed files** (`.set { x }`, `Channel.fromPath`). Recommend: allowed when they parse under the target's flags (AR-24 guard); diagnostics then show what's wrong. Alternative: refuse across syntax styles.

**Decide and record (AGENTS.md):** spec change (UX-26, AR-21 `AddStatements`) and a change to an accepted decision (ADR 0067 "operator, factory, chain and code nodes are refused"), so a new ADR `Accepted (agent)` that amends ADR 0067. The clipboard fragment is worker-only and never stored or exported (ADR 0067), so no format change. No new dependency, package-boundary, workflow or `features.json` change beyond `passes`/notes. Possible upstream doc gap for `docs/research/upstream-bugs.md`: an undeclared `params.x` is a lint error with a non-empty typed `params` block but lints clean with `params {}` (26.10.7); the builder reproduces it before recording.

## Settled (orchestrator, 2026-11-28)

Every recommendation in the open points is accepted. Each feature takes the next free ADR number when it lands.
