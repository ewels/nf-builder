# Plan: F-603, samplesheet schemas in row mode, with record-type consistency diagnostics (FI-13)

I read the F-602 plan (including sections 5 and 6), the in-progress code in `/home/user/wt-F-602` (`schema-form.ts`, `schema/{json-tree,json-edit,types,document}.ts`; the last two aren't committed yet), the template, the record AST and `updateRecord`, `applyFix` and the e2e helpers. I changed nothing. Every F-602 interface below is used as planned. Where F-603 needs a refactor of F-602 code, the plan says so.

## 0. What I found (Nextflow 26.10.7, run locally from scratch files)

The docs (https://docs.seqera.io/nextflow/typed-parameters) say a `Channel<E>` param accepts a CSV, JSON or YAML samplesheet path, that E must be `Map`, `Record` or a record type, and that each row is converted to E. I checked the details the docs leave out with the pinned dist. Reproducer files are in `/tmp/claude-0/s/953691601588/scratchpad/f603/nf/`.
- **Empty cells.** An empty cell reads as null. For a non-nullable field the run fails: "Invalid record in samplesheet 'x.csv' for parameter `input` -- Input record [...] is missing field 'id' required by record type 'Sample'". This holds for String, Boolean and the rest.
- **Missing columns.** A missing column is accepted for a `T?` field (null) and fails for a non-nullable one, with the same message. So **non-nullable field ⇔ column in `items.required`**.
- **Extra columns** are kept in the record, not dropped and not an error.
- **Conversions that work:** Integer (`two` fails), Float (an integer cell becomes `2.0`), Boolean, Path (the file must exist: "Input file 'missing.fq' does not exist").
- **Conversions that fail:** Duration and MemoryUnit fail from CSV and JSON (upstream bug A). `List<String>` silently splits the cell into characters (upstream bug B).
- **nf-schema.** The `schema` key on a `file-path` param points to the samplesheet schema, by convention under `assets/` (example `"schema": "assets/foo_schema.json"`). I didn't confirm that it resolves against the pipeline root; that is the documented example only. A samplesheet schema is `type: array`, and `items.properties` keys must match the CSV headers. Nextflow's own record conversion never reads that schema. It is for nf-schema and launch forms.
- **The template** has `record Sample { id: String; fastq_1: Path; fastq_2: Path? }` and `params { input: Channel<Sample> }`. The `input` entry has no `schema` key, and there is no `assets/schema_input.json`, so today nothing links Sample to a samplesheet schema.
- **Applying fixes.** `applyFix` (`service.ts:980`) refuses a missing file ("No file … to fix."), so a QuickFix can't create a file.
- **Editing a record in `main.nf`.** FI-31's Edit button exists only in files with no workflow, so a record in `main.nf` is edited in the Code view. The e2e helper `insertAfterLine` (`e2e/code-view.ts:70`) does this.

## 1. Files and signatures

### `packages/lang-core`
**`src/schema-form.ts`** (extend):
```ts
export interface SamplesheetColumn extends SchemaParamRow { // hidden/helpText kept, not shown
  readonly exists: boolean;
  readonly errorMessage: string;          // "" = absent
}
export interface SamplesheetForm { readonly columns: readonly SamplesheetColumn[] }
export interface SamplesheetLinkView { readonly param: string; readonly record: string | null; readonly recordPath: string | null }
// SchemaView gains:
readonly mode: "params" | "rows";
readonly rows: SamplesheetForm | null;                     // rows mode
readonly link: SamplesheetLinkView | null;                 // rows mode: the matched record, if any
readonly samplesheets: Readonly<Record<string, string>>;   // params mode: param -> samplesheet schema path
// status gains "not-array"
```
**`src/edit.ts`:** add `UpdateSamplesheetSchema { kind: "updateSamplesheetSchema"; path: string; form: SamplesheetForm }` to `EditCommand` and `EDIT_COMMAND_KINDS`. Its doc comment says:
- only what changed is spliced;
- `required` follows the column;
- a column rename leaves the record alone.

### `packages/engine/src/schema/`
- **`types.ts`** (extend; amends the ADR 0092 table):
  - `schemaTypeOf("Channel<…>")` returns `{type: "string", format: "file-path"}`;
  - `typesAgree` takes `Channel<E>` as agreeing with `string` plus `file-path` or `path`;
  - new `columnTypeOf(fieldType: string): {type; format} | null`, which covers only Boolean, Integer, Float, String and Path, and returns null for everything else;
  - new `columnTypesAgree(fieldType, col): boolean`, where Integer needs `integer`, Float takes `number` or `integer`, and Path takes string with `file-path`, `path` or `directory-path`.
- **`samplesheet-document.ts`** (new):
  - `readSamplesheetSchema(text): SamplesheetDocument`, with `{status: "ok"|"invalid-json"|"not-object"|"not-array"; root; items: JsonObject|null; properties: JsonObject|null; required: JsonMember|null; columns: ColumnLoc[]; form: SamplesheetForm|null; draft}`;
  - it reuses `rowOfEntry` from `document.ts`.
- **`write.ts`** (refactor):
  - extract `propertiesEdits(text, properties: JsonObject, required: JsonMember | null, before: readonly Loc[], after: readonly SchemaParamRow[], indent): TextEdit[]` from F-602's per-group writer;
  - add `samplesheetEdits(doc, text, next: SamplesheetForm): TextEdit[]`, with new keys in F-602's order plus `exists` after `format` and `errorMessage` after `description`.
- **`samplesheet-links.ts`** (new):
  ```ts
  export interface SamplesheetLink { readonly param: string; readonly schemaPath: string; readonly valueRange: Range;
    readonly record: { readonly name: string; readonly path: string; readonly def: RecordDef } | null }
  export function samplesheetLinks(i: { model: ProjectModel; entryPath: string; schema: SchemaDocument | null; schemaPath: string }): SamplesheetLink[]
  export function samplesheetPaths(links: readonly SamplesheetLink[], has: (p: string) => boolean): string[] // links ∪ assets/schema_input.json
  export function normaliseSchemaRef(value: string): string | null // root-relative; null for absolute, URL, "..", "${"
  ```
  The record comes from `Channel<R>` on the params-block param, resolved with `model.lookup(entryPath, R)` (includes work). `Channel<Record>`, `Channel<Map>` and anything else give `record: null`.
- **`samplesheet-sync.ts`** (new): `samplesheetSync(i: {links; docs: ReadonlyMap<string, SamplesheetDocument>; state: EditState}): {byPath: Map<string, Diagnostic[]>; offers: Map<string, SchemaOffer[]>}`. The codes (open point 3):

  | Code | Where | Fix |
  |---|---|---|
  | `samplesheet-missing-column` | record field name | "Add column `f` to <schema>", which edits the schema; required if the field is non-nullable |
  | `samplesheet-extra-column` | column key | "Add `c` to the Sample record", which edits the record; `?` if the column isn't required |
  | `samplesheet-column-type` | field type | "Change `f` to Path", which edits the record and comes from `nextflowTypeOf` |
  | `samplesheet-column-required` | field | "Make `f` required in <schema>" or "Make `f` optional in <schema>" |
  | `samplesheet-schema-missing` | the `schema` value in `nextflow_schema.json` | none (fixes can't create files) |

  - The record edits come from an extracted `recordFieldsPatch(state, path, file, def, form): TextPatch` in `update-record.ts`.
  - A record in a registry folder gets no fix.
  - Diagnostics are deduplicated by code and range when two params share one schema.
- **`validate.ts`** (refactor):
  - extract `metaDiagnostics(root, text, path)`, which is the generated 2020-12 validator plus `schema-draft`;
  - add `validateSamplesheetSchema(doc, path): Diagnostic[]`, which adds `schema-default` per column and the warning `samplesheet-not-array` ("nf-schema reads a samplesheet as an array of rows: give this schema `type: array` and `items`.").
- **`view.ts`**: `schemaView` handles rows mode. Add `schemaKindOf(state, path): "params" | "rows" | null`.

### Engine wiring
- **`edit/commands/update-samplesheet-schema.ts`** (new): `updateSamplesheetSchema(state, cmd): TextPatch[]`. It refuses on:
  - invalid JSON (F-602 wording);
  - `not-array`: "This isn't a samplesheet schema … Nothing was changed.";
  - duplicate or empty names;
  - an uneditable row that was changed;
  - no change (`NO_CHANGE`).
- **`edit/apply.ts`**: the dispatch. **`history/labels.ts`**: "Edit <path>".
- **`edit/harness.ts`**: a generator whose prelude is `createFile` of the template's `assets/schema_input.json`.
- **`diagnostics/diagnose.ts`**: links, `validateSamplesheetSchema` for each samplesheet path and `samplesheetSync`, memoised once per snapshot next to F-602's sync.
- **`service/types.ts`, `service.ts`**: `schemaView` accepts samplesheet paths. Add `schemaKind(path): Promise<{revision; kind: "params" | "rows" | null} | EngineRefusal>`.

### Template (open point 2)
- `packages/lang-2610/templates/samplesheet-multiqc/assets/schema_input.json` (new), with columns in the engine's write style:
  - `id`: string, pattern `^\S+$`, required;
  - `fastq_1`: string, `file-path`, `exists: true`, required;
  - `fastq_2`: string, `file-path`, `exists: true`.
- `nextflow_schema.json`: `input` gains `"schema": "assets/schema_input.json"`.
- Regenerate `templates.json` with `pnpm gen:templates 26.10`.

### `apps/web`
- **`canvas/canvas-store.ts`**: in `openFile` and `openPath`, a `.json` path other than the root schema asks `engine().schemaKind(path)`. If the answer is `"rows"`, the path opens in `schemaTabFor(path)` (F-602's tab kind). On a refusal or an error it falls back to `fileTabFor`.
- **`engine/engine-client.ts`**: pass `schemaKind` through.
- **`schema/schema-store.ts`**: `apply` sends `updateSamplesheetSchema` when `view.mode === "rows"`. Add `addColumnOffer(path, name)`.
- **`schema/schema-pane.tsx`**:
  - rows mode shows one "Columns" card, with Add column, Remove, Move up and Move down, and drag;
  - a header line reads "Matches record Sample (main.nf) through params.input", or "No record type matches this samplesheet schema.";
  - "Not in the samplesheet schema" offers;
  - badges from `view.diagnostics`;
  - the F-703 read-only note, as in F-602.
- **`schema/schema-param-editor.tsx`**: a `mode` prop. Rows mode hides hidden and help text and shows "File must exist" and "Error message".
- **`schema/schema-drag.ts`**: `moveColumn(form: SamplesheetForm, from: number, to: number): SamplesheetForm`.
- **Params mode**: a row whose param has a samplesheet shows "Samplesheet schema: <path>" with Open.

## 2. Tests (written first)

### Engine unit tests (`packages/engine/test/`)
- **`schema/types.test.ts`** (extend):
  - "FI-13 Channel<E> agrees with string + file-path or path; its new entry is file-path" (this replaces the Channel half of F-602's "not compared" test; see open point 6);
  - "FI-13 column type table: Boolean, Integer, Float, String, Path compared; Duration, MemoryUnit, List, records not".
- **`schema/samplesheet-document.test.ts`**:
  - "FI-13 reads items.properties as columns, required from items.required, exists and errorMessage";
  - "a non-array schema is not-array";
  - "meta, unique and other keys are kept, unmodelled".
- **`schema/samplesheet-links.test.ts`**:
  - "FI-13 a Channel<Sample> param whose entry names a schema links Sample to it";
  - "a record included from another file resolves";
  - "Channel<Record>, Channel<Map> and Path params link no record";
  - "absolute, URL, `..` and `${}` schema values link nothing";
  - "assets/schema_input.json is a samplesheet path without a link".
- **`schema/samplesheet-sync.test.ts`**:
  - **"F-603 step 1: a field added to Sample gives samplesheet-missing-column on the field, whose fix adds the column (required when not nullable)"**;
  - "FI-13 a column with no field gives samplesheet-extra-column (suggestion) whose fix adds a nullable field when the column isn't required";
  - "FI-13 samplesheet-column-type with a fix that retypes the field";
  - "FI-13 samplesheet-column-required both ways (warning and suggestion)";
  - "FI-13 a missing referenced file warns samplesheet-schema-missing with no fix";
  - "no sync diagnostics without a link, or when the samplesheet JSON is invalid";
  - "a record in a registry folder gets the diagnostic without a fix";
  - "the samplesheet template has no samplesheet diagnostics".
- **`schema/validate.test.ts`** (extend):
  - "FI-12 FI-13 the template's assets/schema_input.json validates clean";
  - "a referenced non-array schema warns samplesheet-not-array".
- **`edit/update-samplesheet-schema.test.ts`**:
  - "FI-13 one changed column splices only that entry";
  - "FI-13 add, remove, rename and reorder columns (required follows)";
  - "unknown keys are kept";
  - "refuses invalid JSON, not-array, duplicates, an empty name or an edited uneditable row";
  - "a column rename leaves the record unchanged".
- **`edit/properties.test.ts`**: the new generator runs (via `EDIT_COMMAND_KINDS`).
- **`edit/oracle-goldens.test.ts`** (extend): from `template-samplesheet-multiqc`, adding `strandedness: String?` to Sample and then applying the step-1 fix writes `f603-column-added` byte for byte.
- **`service/schema-view.test.ts`** (extend):
  - "FI-13 schemaView of assets/schema_input.json is rows mode with the linked record";
  - "schemaKind gives params, rows or null".

### Package and web unit tests
- **`packages/lang-2610/test/templates.test.ts`** (extend): "FI-13 the samplesheet template's input entry names assets/schema_input.json, whose columns match Sample".
- **`apps/web/test/schema-pane.test.tsx`** (extend): rows mode renders columns, commits each field, Add column, offers, badges, the header link and keyboard moves.
- **`apps/web/test/schema-store.test.ts`**: rows mode sends `updateSamplesheetSchema` with its label.
- **`apps/web/test/canvas-store` routing test**: a rows `.json` opens a schema tab, and a null answer opens a file tab.

### End-to-end (`e2e/samplesheet-schema.spec.ts`, with `watchForCspViolations`, Chromium)
- **"F-603 step 1: adding a field to the Sample record offers the matching samplesheet column".**
  - Create a project from the Samplesheet to MultiQC template.
  - In `main.nf` Code, use `insertAfterLine` after `    fastq_2: Path?` to add `    strandedness: String?`.
  - The problems panel shows `samplesheet-missing-column` on `main.nf` with the fix "Add column `strandedness` to assets/schema_input.json".
  - Apply it. Then:
    - the stored files equal `f603-column-added`;
    - the diagnostic is gone;
    - the engine reports no problems above suggestion;
    - one undo removes only the column;
    - `assets/schema_input.json` opens in Form, in rows mode, listing id, fastq_1, fastq_2 and strandedness (not required).
- **"F-603 FI-13: editing a column type in row mode puts samplesheet-column-type on the record field, and its fix retypes it".**
- **"F-603 FI-13: below 1024 px a samplesheet schema tab shows the read-only note".**

### Oracle cases (`tools/oracle/cases/cases.yaml`)
- `template-samplesheet-multiqc` already exists and is unchanged; it covers the new template files.
- **`f603-column-added`**: the template plus `strandedness: String?` and its column. Lint clean. Stub run with `-profile test` and the fastqc and multiqc shims. A missing column for a `T?` field is accepted, as verified.
- **`f603-empty-required-cell`**: `expect: error` on run. The CSV has an empty `id` cell, and the run fails with "is missing field 'id' required by record type 'Sample'". This is the evidence for the required ⇔ non-nullable rule.

## 3. Tasks, in order
1. **Template and oracle cases.** Add `assets/schema_input.json` and the `schema` key, regenerate the templates, add both cases, and extend the `templates.test.ts` assertion. If Biome reformats the case JSON, add a Biome ignore for `tools/oracle/cases/f603-*/**/*.json`.
   - Proof: `pnpm gen:templates 26.10 --check && pnpm oracle --case template-samplesheet-multiqc --case f603-column-added --case f603-empty-required-cell && pnpm check`
2. **Types and reader.** The `lang-core` types, the `types.ts` additions, `samplesheet-document.ts` and their tests.
   - Proof: `pnpm --filter @nf-builder/engine test -- schema/ && pnpm check`
3. **The command.** `propertiesEdits` extraction (F-602's tests must stay green), `samplesheetEdits`, `update-samplesheet-schema.ts`, apply, labels and the harness generator.
   - Proof: `pnpm --filter @nf-builder/engine test -- schema/ edit/update-schema edit/update-samplesheet-schema edit/properties && pnpm check`
4. **Links, sync and validation.** `samplesheet-links.ts`, `samplesheet-sync.ts` (with the `recordFieldsPatch` extraction), `validateSamplesheetSchema` and the `diagnose.ts` wiring, plus the golden.
   - Proof: `pnpm --filter @nf-builder/engine test -- schema/ edit/ && pnpm test:corpus && pnpm check`
5. **Service and client.** Rows mode in `schemaView`, plus `schemaKind`, with its tests.
   - Proof: `pnpm --filter @nf-builder/engine test -- service/schema-view && pnpm check`
6. **Web routing and row-mode pane.** Routing, the store, the row-mode pane and editor, `moveColumn`, the params-mode link and the web tests.
   - Proof: `pnpm --filter @nf-builder/web test && pnpm check`
7. **End-to-end spec.**
   - Proof: `pnpm test:e2e -- --grep "F-603|F-602|F-203|F-703" && pnpm smoke && pnpm build && pnpm check:budget && pnpm check:hosts`
8. **Docs (main session).**
   - ADR 0096 and its README row;
   - FI-13 spec text: link rule, row-mode fields, the diagnostics;
   - AR-21: the new command;
   - ADR 0047 amendment (template file) and ADR 0092 amendment (Channel mapping);
   - `upstream-bugs.md`, `features.json` notes and `progress.md`.
   - Proof: `pnpm check`

## 4. Open points (each with a recommended answer, for ADR 0096)
1. **How a record matches a samplesheet schema.** Recommend:
   - a match only through a params-block `p: Channel<R>` whose `nextflow_schema.json` entry has `schema`;
   - the `schema` value is read as root-relative, like nf-schema's example; unresolvable values (absolute, URL, `..`, `${}`) link nothing;
   - row mode opens for `assets/schema_input.json` and every referenced path, linked or not;
   - no name heuristics.
2. **Template change (exported content).** Recommend adding `assets/schema_input.json` and the `schema` key to Samplesheet to MultiQC, so step 1 starts from the real template. This amends ADR 0047. Check the roadmap's "rebuild the template from blank" exit criterion, since a rebuilt project won't have this file. Alternative: a separate `f603-start` case and no template change.
3. **Severities and fix directions.** Recommend:
   - `missing-column`: warning, fix in the schema;
   - `column-type`: warning, fix in the record;
   - non-nullable field with an optional column: warning (rows with an empty cell fail at run time, verified);
   - nullable field with a required column: suggestion;
   - `extra-column`: suggestion, because Nextflow keeps extra columns, as verified;
   - `schema-missing`: warning, no fix.
4. **Compared field types.** Recommend Boolean, Integer, Float, String and Path only. Duration and MemoryUnit can't be read from a samplesheet today (bug A). Collections, records and VersionNumber are not compared.
5. **What new columns are written as.** A new Path column gets `"format": "file-path", "exists": true`, since Nextflow checks existence anyway. A non-nullable field's column goes into `items.required`.
6. **Channel params in `nextflow_schema.json` (amends ADR 0092's table).** Recommend that `Channel<E>` agrees with `string` plus `file-path` or `path`, and that new entries get `file-path`. F-602's "Channel … not compared" test changes to assert the new rule. Record this as an ADR amendment, not as weakening a test.
7. **Row-mode fields.** Recommend the FI-10 fields minus hidden and help text, plus `exists` and `errorMessage`. `meta`, `unique` and other keys are kept unmodelled; `meta` means nothing for records.
8. **Commands.** Recommend a separate `updateSamplesheetSchema` command rather than widening `UpdateSchema`. A column rename stays schema-only, unlike F-602 open point 9, because record field renames don't rewrite reads (F-323).
9. **Routing.** Recommend an engine `schemaKind(path)` call when a `.json` file opens. Tabs aren't persisted, so no stored format changes.
10. **Creating a missing samplesheet schema from a record.** Recommend deferring it: QuickFixes can't create files. Note it in the `features.json` notes.
11. **Comparing the CSV test data** (`assets/samplesheet.csv`) with the record. Recommend leaving it out of scope.
12. **Read-only and baselines.** Recommend the F-703 note in read-only, and no visual baseline.

## Upstream bugs (unnumbered; reproducers in `/tmp/claude-0/s/953691601588/scratchpad/f603/nf/`, `m3.nf` with `dur.csv`, `mem.csv`, `d.json` and `list.csv`)
- **A.** A `Channel<R>` samplesheet param can't read Duration or MemoryUnit fields from CSV or JSON: "Cannot cast object '1h' with class 'java.lang.String' to class 'nextflow.util.Duration'". The same value converts for a `Duration` param from `--t 1h`, and the docs say each row is "converted to the declared type".
- **B.** A `List<String>` record field read from the CSV cell `x;y` becomes `[x, ;, y]`, the string split into characters, with no error.
- **C (doc gap).** The Typed parameters page doesn't say that:
  - an empty cell reads as null, so a non-nullable field fails with "is missing field";
  - a missing column is allowed for a `T?` field;
  - extra columns are kept in the record.
- **Not Nextflow (vendored skill only).** `.claude/skills/nextflow-schema/SKILL.md` shows `"schema": "schema_input.json"` for a file under `assets/`, while nf-schema's spec example uses `"schema": "assets/foo_schema.json"`.

## 5. Decisions (main session, 2026-12-04)

- Open points 1 to 12: every recommendation accepted, including the template change (point 2, amends ADR 0047) and the Channel mapping amendment to ADR 0092 (point 6). Recorded in ADR 0096 (Accepted (agent)).
- Upstream bugs: A = 45 (Duration/MemoryUnit record fields from a samplesheet), B = 46 (List<String> field split into characters), C = 47 (Typed parameters doc gap). Reproducers in `/tmp/claude-0/s/953691601588/scratchpad/f603/nf/`; the builder adds them to `docs/research/upstream-bugs.md`.
- Build after F-602 merges, on a fresh worktree from main.
