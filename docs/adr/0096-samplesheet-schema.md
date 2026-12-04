# 0096. Edit samplesheet schemas in row mode and check them against the record a Channel param reads

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-603 (FI-13) opens samplesheet schemas in the F-602 builder (ADR 0092) in "row" mode and reports mismatches with the record type that reads them. nf-schema converts a `Channel<R>` param whose `nextflow_schema.json` entry has a `schema` key into a channel of records, one per row. A researcher checked on 26.10.7 how rows convert: an empty cell reads as null, a missing column is allowed for a `T?` field, extra columns are kept, and Duration, MemoryUnit and List fields don't convert (upstream bugs 45 to 47). Plan: `docs/plan/handoff/plan-F-603.md` (deleted on merge).

## Decision

- **Link.** A record matches a samplesheet schema only through a params-block param `p: Channel<R>` whose schema entry has a `schema` key; `R` is resolved through includes. The value is read as root-relative; absolute paths, URLs, `..` and `${}` link nothing. Any param whose entry has `schema` links the file, with no record when the param isn't `Channel<R>` of a record. Row mode opens for `assets/schema_input.json` and every linked path. No name heuristics.
- **Diagnostics** (FI-13), each on the side that has the fix:
  - `samplesheet-missing-column` (warning, on the record field): fix "Add column `f` to <schema>", required when the field is not nullable. A warning even for a nullable field, as a nudge to document the column.
  - `samplesheet-extra-column` (suggestion, on the column): fix adds the field to the record, nullable when the column isn't required. Nextflow keeps extra columns, so this is advice.
  - `samplesheet-column-type` (warning): fix retypes the record field. Only Boolean, Integer, Float, String and Path are compared (bugs 45 and 46 keep the rest out).
  - `samplesheet-column-required`: a non-nullable field with an optional column is a warning (an empty cell fails the run); a nullable field with a required column is a suggestion.
  - `samplesheet-schema-missing` (warning, no fix: fixes can't create files) and `samplesheet-not-array` (warning).
  - A record in a registry folder gets the diagnostic without a fix. Record fixes are plain text edits after the last field or in place; a record whose last field shares a line with `}`, or is followed by an unclosed `/*` on that line, gets no fix (a record with no fields is a syntax error).
- **Channel params in `nextflow_schema.json`** (amends ADR 0092's type table): `Channel<E>` agrees with `string` plus `format: file-path` or `path`, and a new entry gets `file-path`. F-602's `schema-param-type` fix is not offered for Channel params, so it can't turn `Channel<Sample>` into `String`.
- **New columns.** A Path column is written with `"format": "file-path", "exists": true`; a non-nullable field's column goes into `items.required`. Columns are written in the F-602 write style with their own key order (`exists` after `format`, `errorMessage` after `description`).
- **Row-mode fields.** The FI-10 fields minus hidden and help text, plus "File must exist" (`exists`) and "Error message" (`errorMessage`). `meta`, `unique` and other keys are kept but not modelled.
- **Command.** A separate `updateSamplesheetSchema` (AR-21, amends ADR 0043's command list); one undo step; label "Edit <path>". A column rename changes only the schema, since record field renames don't rewrite reads (F-323).
- **Routing.** Opening a `.json` file other than the root schema asks the engine `schemaKind(path)`; "rows" opens a schema tab. Tabs aren't persisted, so no stored format changes.
- **Template** (amends ADR 0047). Samplesheet to MultiQC gains `assets/schema_input.json` (`id`, `fastq_1` required, `fastq_2`), and its `input` entry names it. Oracle cases `f603-column-added` (the step-1 result, byte for byte from the engine's fix) and `f603-empty-required-cell` (an empty required cell fails the run, `expect: error`). The roadmap's M3 exit, rebuilding the template from blank on the canvas, is about the `.nf` files and is unaffected. `biome.json` ignores the two f603 cases' JSON files, as for F-602, so they stay byte-identical to the engine's output.
- **Deferred.** Creating a missing samplesheet schema from a record, and comparing `assets/samplesheet.csv` with the record.

## Consequences

- A field added to a record, or a column added to a schema, is flagged on the other side with a one-click fix.
- The template now shows a working samplesheet schema; its published docs and validation describe the samplesheet.
- Limits: only the five scalar types are compared; Duration, MemoryUnit and collections wait on upstream bugs 45 and 46.
- Checked by `e2e/samplesheet-schema.spec.ts` (F-603), engine and web unit tests, the property harness (`updateSamplesheetSchema` with a `createFile` prelude) and the two oracle cases.

## Alternatives

- Widening `updateSchema` to rows: the two forms have different fields and refusals.
- Matching records to schemas by name: guesses wrong in multi-samplesheet pipelines.
- A separate `f603-start` oracle case instead of changing the template: the step asks for the real template's record.
- Erroring on extra columns: Nextflow accepts them.
