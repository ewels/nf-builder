# 0109. Build the schema builder, samplesheet schema and config form to the Forms artboards

- Status: Accepted (agent)
- Date: 2026-12-06

## Context

F-715 builds the schema builder, the samplesheet schema and the config form to the `Forms` artboards (ADR 0103). The artboards leave points open or meet the spec where it says otherwise:
- the Parameters / Samplesheet rows control looks like a mode toggle, but the mode follows the file (`schemaKindOf`);
- the Meta column has no data, because ADR 0096 leaves nf-schema `meta` unmodelled;
- the expanded row shows fewer fields than FI-10 requires;
- the config form has no artboard of its own.

The plan is `docs/plan/handoff/plan-F-715.md`.

## Decision

1. **Parameters / Samplesheet rows.** The segmented control shows the current file's mode. Choosing the other one opens the other file's tab:
   - from the params schema, it opens the samplesheet linked by the first param in form order;
   - from a samplesheet schema, it opens `nextflow_schema.json`;
   - when there is no such file, the option is disabled.
   The control carries `aria-describedby` "Opens the other schema file", because arrow keys on a radio group select at once.
2. **Meta.** nf-schema `meta` is shown read-only as `meta.<name>` and edited in Code. It travels on `SchemaView.meta`, not on `SamplesheetColumn`, so `UpdateSchema` and the writer never see it. This refines ADR 0096's "not modelled"; no stored or exported format changes.
3. **Fields.** Type and Format stay separate selects, not the artboard's merged "string · file path" (FI-10, F-707's shared controls). Name, Default, Help text and Allowed values stay as form rows. For a samplesheet, Error message and File must exist stay too (ADR 0096).
4. **Adding.** "Add parameter", "Add column" and "Add group" reveal an inline name field. Enter adds the item; Escape cancels and returns focus. Nothing is inserted under a placeholder name, so no sync warning is raised (FI-11) and the "already in the schema" check still applies.
5. **More menus.** They use F-713's `ContextMenu`:
   - parameter: Move up and Move down, then "Move to <group>", then a danger Remove;
   - group: Move up and Move down, then Remove group, which is disabled with a reason while the group is not empty;
   - column: Move up and Move down, then Remove.
   The buttons are named "More for <name>", "More for group <title>" and "Edit group <title>", because the artboard's names aren't unique when there are several groups. There is no Alt+arrow on schema rows.
6. **Group edit labels.** The visible labels are "Title" and "Description"; the accessible names are "Group title" and "Group description".
7. **Row extras.**
   - Diagnostic badges follow the name; the tooltip gives the full message.
   - "hidden" is a neutral badge after the type badge.
   - The samplesheet link becomes "Edit samplesheet" in the editor's Schema row.
   - The "Not in the schema" offers card, the notice line and the rows-mode record link stay above the groups.
8. **Status badge.** For a schema tab the panel bar shows the file path in mono, then one badge:
   - "Valid 2020-12" (success);
   - "Draft-07" (warning);
   - "1 error" or "N errors" (danger);
   - "Invalid JSON", "Not an object" or "Not an array" (danger);
   - "No schema file" (warning) when the file is missing.
   A schema with no `$schema` counts as 2020-12, the draft nf-schema validates with (FI-12). In read-only mode the panel bar is not shown, as before, so the path and badge are not either.
9. **Pattern hint.** An invalid `pattern` raises no diagnostic, so the hint reads "A JSON Schema 2020-12 regular expression", not the artboard's "Checked with the JSON Schema 2020-12 rules". Pattern validation is not added here.
10. **Fixture.** The tests and baselines use the Samplesheet to MultiQC template, which already has a pattern and a samplesheet link. No new oracle case was added, so no Nextflow code was written.
11. **Config form.**
    - Scopes are cards with a `--surface-2` head: an h3 toggle with a chevron, then the flag and summary, with the add buttons at the right.
    - Collapsing is kept (FI-01).
    - Buttons that open a dialog keep the "…" ("Add scope…", "Add option…").
    - Options are form rows with × buttons.
12. **Details.** Selecting a schema file shows its name, the schema title, Groups, Parameters or Columns (for example "5, 2 required"), and Used by. A samplesheet schema gets the same view, called "Samplesheet schema".
13. **No shared `SectionHead`.** `popup/section-head.tsx` stays where it is; config uses card heads and `ui/add-button.tsx`.

FI-10 and FI-13 are amended to name these controls. There is no new dependency, no change to package boundaries and no workflow edit.

## Consequences

- The schema builder, samplesheet and config form share F-713's form rows, menus and badges. Their axe tests and the `@visual` test in `e2e/design-schema.spec.ts` keep them there, and the visual test collects every mismatch.
- Moving a parameter to another group remounts its row, so focus doesn't follow it.
- `PencilIcon` and `MoreIcon` in `shell/icons.tsx` duplicate F-713's `edit` and `more` action icons; unify them when either changes.
- Differences from the artboard, to look for when testing: separate Type and Format, the extra form rows, the hint wording, the offers card above the groups, and "…" on dialog buttons.

## Alternatives

- A real mode toggle on one file: the mode is a property of the file, so the toggle would lie.
- Modelling `meta` in `SamplesheetColumn`: it would change the writer and the stored format for a field the artboard only displays.
- A placeholder name on Add: it raises sync warnings and bypasses the duplicate-name check.
