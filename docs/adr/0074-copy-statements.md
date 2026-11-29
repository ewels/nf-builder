# 0074. Copy factory, chain and code nodes as whole statements, and paste them with renamed variables, resolved names and one AddStatements command

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

ADR 0067 let a copy carry process and workflow calls only and refused operator, factory, chain and code nodes ("X can't be copied yet"), leaving them to F-315. UX-26 and AR-23 ask for one undo step; AR-24 refuses a command whose result wouldn't parse; AR-21 lists the commands.

What the projection offers (F-106, F-107, F-108): one top-level `main` statement can make several nodes (`ch = channel.of(1).map { … }` makes a factory and a chain), a statement can bind a name without making a node (`selected = upper ?: greetings` is an alias), and a code node is a statement with ports from its free reads. `Connect` can't feed a code node's input or a chain's, so the connections of copied statements can only travel as the names the text uses. `AddCall` appends a bare call and reprints the workflow.

Facts checked on the pinned 26.10.7 release with oracle cases `f315-copy-source`, `f315-paste-chain` and `f315-paste-code`:
- an assignment nothing reads is a lint warning, so a copied `x = P(...)` whose `x` nothing copied reads has to be written `P(...)`;
- the pasted code statement is a code node when it is a statement the projection doesn't model, such as `log.info "…${upper}…${greetings}"`; the printer writes it as `log.info("…")`;
- an undeclared `params.x` read is a lint error when the typed `params` block declares other parameters, and lints clean with an empty block (`docs/research/upstream-bugs.md`, number 28).

## Decision

- **Units.** A selected factory, chain or code node copies its whole top-level statement, with every node the statement made; the summary counts those nodes, and the copy toast says which statements came whole ("Copied 2 nodes: the whole statement of upper."). When the selection holds any such node, every selected call is carried as its whole statement too, so connections travel as names; a calls-only selection keeps ADR 0067's path and bytes. A statement inside an `if` branch is copied without its guard, as calls already were. Comments attached to a copied statement are not carried. Take, emit, params and output nodes are still refused, now also as the reason the context menu's Copy is disabled with ("X can't be copied: takes, emits, params and outputs belong to their workflow."); so are calls the F-310 rules refuse, including the calls a widened statement brings with it.
- **The fragment** (still worker-only, never stored or exported) gains `statements`: for each one its text, the nodes it made with their offsets, and offsets into the text of every variable it assigns, every free read (classed `internal`, `callee`, `params` or `external`), every copied callee's name and every argument fed from outside the copy, which is cleared (a trailing positional or a named argument is removed, an earlier positional becomes `null`). A read of a `params` node is kept as written.
- **Planning** (`planPaste`):
  - callees, includes and aliases as ADR 0067, with the same "Paste with new names?" dialog;
  - each assigned name gets `freshName` against the target workflow's names, the file's scope, builtins and names planned so far (`greetings` becomes `greetings_2`), and the reads inside the copy follow; the success toast lists the renames ("Renamed greetings to greetings_2.");
  - names a statement uses that the source file's scope binds and the copy doesn't carry as a node (a function called without a receiver, an included function, a process or workflow read as `P.out`) are recorded with the definition they stand for. The target must bind each to the same definition: an existing include is reused, otherwise the definition's file is created and an include added (under an alias if the name is taken, offered in the same dialog). A definition that sits in the copied workflow's own file (a `def` in `main.nf`) can be pasted only into that file of the same project; anywhere else the paste is refused naming each such name;
  - every identifier bound inside the copied text (closure parameters, local `def`s) is kept out of the new names;
  - names the copy reads but doesn't carry (`external`) must be a take or a name assigned in the target workflow's `main`, or the paste is refused before anything is written, naming each one once ("Couldn't paste: `upper` and `greetings` aren't defined in the entry workflow. Nothing was changed.");
  - `params.x` reads must be declared when the target file has a typed `params` block that declares at least one parameter, or the paste is refused naming each ("`params.loud` isn't declared in the params block of main.nf. Add it there first."); with no block or an empty one the text is carried as written, as lint accepts it. Adding the declarations is left to a params command (F-305, F-314);
  - a copied `x = P(...)` or `def x = P(...)` whose `x` no copied statement reads is written `P(...)`;
  - pasting a call of the target workflow into itself is refused in the plan.
- **`AddStatements {kind, target, text}`** (AR-21). Parses `text` as the `main:` statements of a synthetic workflow under the target file's feature flags, refuses text that isn't only statements (AR-24), appends them to the target workflow's `main` with their ranges reset and reprints the declaration once. It resolves no names. A paste runs `CreateFile`s, `AddInclude`s and one `AddStatements` under the group "Paste N nodes", so the group, the discard rollback and the positions through the layout path (ADR 0052) are as before; the pasted nodes are the nodes of the last statements of the target projection, matched to the copied ones in order.
- **Context menu.** `NodeFacts.copyReason` disables Copy with the reason for the nodes that can't be copied. Read-only still refuses delete and paste (ADR 0056).

## Consequences

- Operator, factory, chain and code nodes copy and paste within and across projects as text, with their connections kept as names. A code node pasted alone is drawn connected to the target's nodes whose names it reads, but copies no connection of its own; a pasted assignment nothing reads gets lint's unused-variable warning, as any assignment does.
- A paste is refused rather than guessed when names are missing. Inputs of copied calls fed from outside the selection are cleared, as in ADR 0067.
- The printer rewrites a command call (`log.info "x"`) as `log.info("x")`, the form ADR 0032 already gives.
- `PastePlanned` gains `renames` and the clipboard summary gains `widened`, the names of statements copied whole; neither is stored or exported.
- Checked by unit tests in `packages/engine/test/{clipboard,edit,service}/`, `apps/web/test/`, `e2e/clipboard-statements.spec.ts`, and oracle cases `f315-copy-source`, `f315-paste-chain` and `f315-paste-code` (the second and third matched byte for byte by the service and end-to-end tests). The three cases' `nextflow_schema.json` is excluded from Biome's formatter so it stays byte-equal to the Hello world template's.

## Alternatives

- Copying only the selected node of a statement: its other nodes would lose their inputs or outputs, and a statement can't be split.
- Refusing a chain selected without its statement's other nodes: the user can't see the statement, so a refusal reads as arbitrary.
- One statement path for calls too: re-baselines ADR 0067's goldens for no gain.
- Rewiring through `Connect`: it can't feed a code node's or chain's input.
- Adding missing `params` declarations on paste: needs `UpdateParams`; refusing is the smaller safe step.
- Silent renames listed only in the dialog: renames are not a choice the user can make better than `freshName`; the toast reports them.
- Carrying comments: calls don't carry theirs either.
