# 0079. Give documentation suggestions a Describe action that opens the field, kept apart from quick fixes

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

LA-54 asks for suggestions on a process or workflow with no doc comment, an input, output, take or emit with no description, and a parameter with no schema description. F-312 says each carries a quick fix that opens the right field.

A `QuickFix` is text edits to one file (ADR 0042): the engine applies it as one undo step. Opening a field changes no text, so it does not fit. The page also can't resolve the field alone: the popup needs the call node of the process, which only the engine's projections know (AR-30).

## Decision

- `Diagnostic` gains an optional `open: DescribeAction`, a separate field from `fix`. `DescribeAction` is `{path, declaration, field}`: `path` the file holding the declaration, `declaration` its name as declared in its own file (empty for the entry workflow, the parameter's name for a parameter), `field` a `FormField` (`{section: "description"}`, or `{section: "inputs" | "outputs" | "takes" | "emits", row, part: "description"}`). A workflow's rows use `takes` and `emits`, the names of F-316's workflow form, so the popup's focus (`takes.<i>.description`) needs no mapping. The button's wording is the page's, decided from the resolved target. A rule returns it in `LintFinding.open`, and the diagnoser carries it across. A finding has a `fix` or an `open`, never both.
- Four codes, severity `suggestion`, spec LA-54, origin ours, not fixable: `undocumented-process`, `undocumented-workflow` (the entry workflow included), `undocumented-port` and `undocumented-param`.
  - A port suggestion is raised only on a declaration that has a doc comment, so an undocumented declaration gets one suggestion, not one per port. It covers named inputs of typed processes, their outputs, and the takes and emits of workflows; record and tuple inputs keep their tags as written (ADR 0072) and legacy processes have no form rows, so neither is checked.
  - Files of registry modules are skipped: they document themselves in `meta.yml`.
  - `undocumented-param` reads the root `nextflow_schema.json` (`properties`, `$defs` or `definitions`): a parameter of the entry file's `params` block whose entry has no non-empty `description` is flagged (LA-53: an included pipeline's block is not documented by this schema). With the schema file, its action opens it in the code view; with no schema file the suggestion stays and has no action, because there is nothing to open (F-602 adds one that creates it). F-602 retargets the action to the schema builder. A schema that isn't valid JSON raises nothing.
  - `LintContext` gains `registry: boolean` and `schema()` for these rules.
- `DiagnosticsResult.documentation` (amends ADR 0043's API list) maps each diagnostic with an action (by `problemKey`) to a `DocumentationTarget`: `{kind: "popup", tab, node, field}` for a process that is typed and called in a modelled workflow (its first call, found by its declared name, so an include alias doesn't hide it; `Callee.declared` carries it), else `{kind: "code", path, range}`: the finding's own range, or the start of the file when the action points at another file. The page words the button from it: "Describe…" (with `aria-haspopup="dialog"`) for a popup, "Show in code" for code, and describes it by the row's message so each button has its own description. Choosing it opens the tab, selects the node and opens the popup with `PopupRequest.focus`, which the popup focuses once; or opens the file and shows the code.
- Workflows and legacy processes show in code until F-316 (workflow Configure form) and F-306 (legacy processes in Configure).
- The action is hidden in read-only (F-703), as the quick fix is.

## Consequences

- No new persisted or exported format: `open` is in memory, like `fix`.
- The suggestion count of any project with undocumented declarations or parameters rises. Count-sensitive fixtures and tests were given doc comments where that kept their assertions (`f309-problems`, `f206-details`, one inline test; the position of `f309-problems`' legacy module moved a line). Not all were: the `f205-canvas` and `f206` visual baselines change in CI and are approved from the CI artefact.
- F-316 and F-306 swap the code target for a popup one in `documentationTarget`, which must reuse the popup focus effect and the `takes` and `emits` names; F-602 swaps the schema one.

## Alternatives

- A `QuickFix` union with an "open" variant: the quick-fix path (`applyFix`, stale checks, undo labels) would need a branch for something that is not an edit.
- Resolve the target on the page: the page holds one projection, so it can't find a call in another workflow. A request on click would not let the button be worded before it is pressed.
- Move `undocumented-param` to F-602: LA-54 names it now, and reading the schema needs no builder.
