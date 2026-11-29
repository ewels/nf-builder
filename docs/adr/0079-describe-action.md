# 0079. Give documentation suggestions a Describe action that opens the field, kept apart from quick fixes

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

LA-54 asks for suggestions on a process or workflow with no doc comment, an input, output, take or emit with no description, and a parameter with no schema description. F-312 says each carries a quick fix that opens the right field.

A `QuickFix` is text edits to one file (ADR 0042): the engine applies it as one undo step. Opening a field changes no text, so it does not fit. The page also can't resolve the field alone: the popup needs the call node of the process, which only the engine's projections know (AR-30).

## Decision

- `Diagnostic` gains an optional `open: DescribeAction`, a separate field from `fix`. `DescribeAction` is `{title, path, declaration, field}`: `title` is "Describe…", `path` the file holding the declaration, `declaration` its name (empty for the entry workflow, the parameter's name for a parameter), `field` a `FormField` (`{section: "description"}`, or `{section: "inputs" | "outputs", row, part: "description"}`). A rule returns it in `LintFinding.open`, and the diagnoser carries it across. A finding has a `fix` or an `open`, never both.
- Four codes, severity `suggestion`, spec LA-54, origin ours, not fixable: `undocumented-process`, `undocumented-workflow` (the entry workflow included), `undocumented-port` and `undocumented-param`.
  - A port suggestion is raised only on a declaration that has a doc comment, so an undocumented declaration gets one suggestion, not one per port. It covers named inputs of typed processes, their outputs, and the takes and emits of workflows; record and tuple inputs keep their tags as written (ADR 0072) and legacy processes have no form rows, so neither is checked.
  - Files of registry modules are skipped: they document themselves in `meta.yml`.
  - `undocumented-param` reads `nextflow_schema.json` (`properties`, `$defs` or `definitions`): a `params` block parameter whose entry has no non-empty `description` is flagged, also when the file doesn't exist. Its action opens that file in the code view. F-602 retargets it to the schema builder. A schema that isn't valid JSON raises nothing.
  - `LintContext` gains `registry: boolean` and `schema()` for these rules.
- `EngineApi.documentationTarget(d)` (amends ADR 0043's API list) gives `{kind: "popup", tab, node, field}` for a process that is typed and called in a modelled workflow (its first call), else `{kind: "code", path, range}`: the finding's own range, or the start of the file when the action points at another file. The page opens the tab, selects the node and opens the popup with `PopupRequest.focus`, which the popup focuses once. For a code target it opens the file and shows the code, the "Show in code" fallback.
- Workflows and legacy processes show in code until F-316 (workflow Configure form) and F-306 (legacy processes in Configure).
- The action is hidden in read-only (F-703), as the quick fix is.

## Consequences

- No new persisted or exported format: `open` is in memory, like `fix`.
- The suggestion count of any project with undocumented declarations or parameters rises. Fixtures that count suggestions were given doc comments instead of changing their assertions (apart from a line shift in `f309-problems`).
- F-316 and F-306 swap the code target for a popup one in `documentationTarget`; F-602 swaps the schema one.

## Alternatives

- A `QuickFix` union with an "open" variant: the quick-fix path (`applyFix`, stale checks, undo labels) would need a branch for something that is not an edit.
- Resolve the target on the page: the page holds one projection, so it can't find a call in another workflow.
- Move `undocumented-param` to F-602: LA-54 names it now, and reading the schema needs no builder.
