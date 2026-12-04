# Plan: F-602, the `nextflow_schema.json` builder (FI-10, FI-11, FI-12)

I read the code in `/home/user/wt-F-602` at `9615e5e` and changed nothing.

## 0. What I found

- **Ajv is not a dependency anywhere**, not even transitively. ADR 0003 already names Ajv for JSON Schema, and `docs/research/2026-11-21-schema-builder-and-stagenest.md` (Q9) decided two things:
  - We build our own React form, with the logic in the engine. nf-schema-builder has no licence and can't be embedded.
  - The 2020-12 validators are precompiled at build time with Ajv standalone code. Runtime Ajv compiles with `new Function`, and QA-30 forbids `'unsafe-eval'`.
- **Draft.** nf-schema v2 expects JSON Schema 2020-12 with `$defs` groups joined by `allOf` (vendored skill `.claude/skills/nextflow-schema/SKILL.md`, "Generation guidelines"). Draft-07 `definitions` is legacy. This settles FI-12's "confirm the draft in M6".
- **Budget.** QA-01 leaves out worker bundles until F-702, and the engine runs in the worker, so Ajv costs QA-01 nothing. The last measure was 155 kB of 450 kB. No lazy chunk is needed.
- **Schema today.** `packages/engine/src/diagnostics/schema.ts` (`schemaParams`) only works out which params have a description, for `undocumented-param` (`packages/lang-2610/src/lints/docs.ts:204`). With no schema file the rule gives no action; ADR 0079 hands both the retarget and the create action to F-602.
- **Quick fixes.** A `QuickFix` has its own `path` and is applied as `replaceFileText` (`service.ts:980`), so a fix can edit a file other than the one diagnosed. Pack rules can't do that: `diagnose.ts:117` forces `fix.path` to the linted file.
- **Param renames.** `UpdateParams` (`edit/commands/params-outputs.ts:130`) renames `params.x` reads through `renameParamReads` but leaves the schema and configs alone (ADR 0084).
- **Tabs.** The tab kinds are `"workflow" | "file" | "config"` (`canvas-store.ts:78`). `modesFor` lives in `apps/web/src/views/view-mode.ts`. The config tab (`configTabFor`, `ConfigPane`, `config-store.ts`) is the pattern to copy. Tabs are not persisted, so a new tab kind changes no stored format.
- **Property harness.** `packages/engine/test/edit/properties.test.ts:80` iterates `EDIT_COMMAND_KINDS`, so a new command needs a harness generator.
- **Templates.** All three already ship a 2020-12 schema. `samplesheet-multiqc` types `input: Channel<Sample>` against `"type": "string", "format": "file-path"`, so record and channel types must not be compared (that is F-603's samplesheet work).

## 1. Files and signatures

### `packages/lang-core`
- **`src/schema-form.ts` (new, exported from `index.ts`).** Clone-safe data that crosses the worker boundary.
  ```ts
  export type SchemaType = "string" | "integer" | "number" | "boolean" | "object" | "array";
  export type SchemaFormat = "" | "file-path" | "directory-path" | "path" | "file-path-pattern";
  export type SchemaScalar = string | number | boolean;
  export interface SchemaParamRow {
    readonly origin: string | null;          // name it was read as; null = new
    readonly name: string;
    readonly type: SchemaType;
    readonly default: SchemaScalar | null;   // null = no default (nf-schema: omit, never null)
    readonly description: string;            // "" = absent
    readonly helpText: string;               // help_text
    readonly enum: readonly SchemaScalar[] | null;
    readonly pattern: string;
    readonly format: SchemaFormat;
    readonly required: boolean;              // stored in the group's `required`
    readonly hidden: boolean;
    readonly editable: boolean;              // false: a type list, $ref, etc.; kept as written
  }
  export interface SchemaGroupRow {
    readonly origin: string | null; readonly key: string; readonly title: string;
    readonly description: string; readonly params: readonly SchemaParamRow[];
  }
  export interface SchemaForm {
    readonly groups: readonly SchemaGroupRow[];
    readonly ungrouped: readonly SchemaParamRow[]; // top-level `properties`
  }
  export interface SchemaOffer { readonly name: string; readonly entry: SchemaParamRow; readonly range: Range } // a params-block param that is not in the schema
  export interface SchemaView {
    readonly status: "ok" | "missing" | "invalid-json" | "not-object";
    readonly draft: "2020-12" | "draft-07" | "other" | null;
    readonly form: SchemaForm | null;
    readonly offers: readonly SchemaOffer[];
    readonly diagnostics: readonly Diagnostic[];   // the schema file's, for row badges
    readonly ranges: Readonly<Record<string, Range>>; // param name -> entry range
  }
  ```
- **`src/edit.ts`.** Add `export interface UpdateSchema { readonly kind: "updateSchema"; readonly path: string; readonly form: SchemaForm }` to `EditCommand` and `EDIT_COMMAND_KINDS`. Its doc comment:
  - only what changed is spliced;
  - a missing file is created;
  - renaming an entry whose origin is a param in the entry script's params block also renames the param (open point 9).
- **`src/lint.ts`.** Add `readonly names: ReadonlySet<string>` to `LintSchema`: every param the schema has, described or not.

### `packages/engine/src/schema/` (new)
- **`json-tree.ts`**
  - `parseJsonTree(text): {ok: true; root: JsonNode} | {ok: false; message: string; offset: number}`
  - `JsonNode = JsonObject | JsonArray | JsonScalar`, each with `range`. Object members carry `keyRange`, `valueRange` and `span` (the span includes the separating comma).
  - `nodeAt(root, pointer: string): JsonNode | null` for Ajv's `instancePath`.
- **`json-edit.ts`**
  - `setMember`, `insertMember(obj, index, key, valueText)`, `removeMember`, `renameMember`, `moveMember(from, toObj, index)`, each returning `TextEdit[]`.
  - `printJson(value, indent: string, column: number): string`, in the style of open point 5.
  - `indentOf(text): string`.
- **`types.ts`** (open point 6)
  - `schemaTypeOf(nfType: string): {type: SchemaType; format: SchemaFormat} | null` (null = not compared)
  - `nextflowTypeOf(row: SchemaParamRow): string | null`
  - `typesAgree(nfType, row): boolean`
  - `schemaDefaultOf(expr: Expression, text): SchemaScalar | undefined` (literals only)
  - `nextflowLiteralOf(value, nfType): string` (single-quoted strings, escaped)
- **`document.ts`**
  - `readSchema(text): SchemaDocument` holds the tree, the `defsKey` (`"$defs" | "definitions"`), the `allOf` refs, the draft and the form.
  - `formOf(doc): SchemaForm`
- **`validate.ts`**
  - `validateSchema(doc, path): Diagnostic[]`. It runs the generated validator and maps `instancePath` to a range.
  - It adds our own checks: `schema-draft`, `schema-group-unused` (a fix adds the `allOf` ref), `schema-default` (a default that doesn't match its type, enum or pattern; patterns go through `RegExp` with the `u` flag, and a pattern that won't compile is skipped) and `schema-duplicate`.
- **`write.ts`**
  - `schemaEdits(doc, text, next: SchemaForm): TextEdit[]`. It diffs by `origin`: an unchanged entry keeps its bytes, unknown keys are never touched, and new keys follow the order of open point 5.
  - `newSchemaText(form): string`
- **`sync.ts`**
  - `schemaSync(input: {model; entryPath; schema: SchemaDocument | null; schemaPath}): {byPath: Map<string, Diagnostic[]>; offers: SchemaOffer[]}`
  - Codes:
    - `schema-missing-param`: warning on the param's name in `main.nf`, fix "Add `x` to nextflow_schema.json" (edits the schema);
    - `schema-param-type`: warning on the param type, fix "Change `x` to Float" (edits `main.nf`);
    - `schema-param-default`: warning on the default, fix "Set `x`'s default to …";
    - `schema-extra-param`: warning on the schema entry's key, fix "Add `x` to the params block" (edits `main.nf`).
- **`view.ts`**: `schemaView(input): SchemaView`
- **`index.ts`**: re-exports.

### `packages/engine/src/generated/json-schema-2020-12.js` and `.d.ts` (generated, never hand-edited)
`export const validate2020: ((data: unknown) => boolean) & {errors?: {instancePath: string; keyword: string; message?: string}[] | null}`

### Engine edits
- **`edit/commands/params-follow.ts` (new)**
  - `followParamRenames(state: EditState, renames: ReadonlyMap<string, string>): {path: string; edit: TextEdit}[]`. It covers the schema entry key and `required` entries, and in configs the `params.old` reads (interpolation included), `params.old = …` and `params { old = … }`.
  - `pipelineConfigs(state): string[]` returns the root `nextflow.config` plus its static `includeConfig` closure, minus registry folders.
  - It is called from `updateParams`, from `replaceDeclaration` for the params block (in-place renames, ADR 0084) and from `updateSchema`.
- **`edit/commands/update-schema.ts` (new)**: `updateSchema(state, command: UpdateSchema): TextPatch[]`. It refuses when:
  - the file isn't valid JSON ("Fix the JSON in the Code view. Nothing was changed.");
  - names or group keys are duplicated;
  - a name or key is empty;
  - an uneditable row was changed;
  - nothing changed (`NO_CHANGE`).
- **`edit/commands/params-outputs.ts`**: `updateParams` uses `followParamRenames`. Extract `addParamEdit(file, row: ParamRow): TextEdit` so `sync.ts` can build its fix.
- **`edit/apply.ts`**: add the dispatch. **`history/labels.ts`**: "Edit nextflow_schema.json".
- **`diagnostics/schema.ts`**: `schemaParams` reads through `readSchema` and fills `names`.
- **`diagnostics/diagnose.ts`**: add `validateSchema` and the `schemaSync` diagnostics for each path, memoised once per snapshot.
- **`problems/doc-target.ts`**: add `{kind: "schema"; path; param: string; field: FormField; create: boolean}`.
- **`service/types.ts` and `service.ts`**: `schemaView(path: string): Promise<{revision: number; view: SchemaView} | EngineRefusal>`.
- **`packages/lang-2610/src/lints/docs.ts`**: `undocumentedParam` skips names not in `schema.names`, since `schema-missing-param` covers those. It always sets `open` (path `nextflow_schema.json`). The "create" action when the file is missing is resolved in `doc-target`.

### `scripts/` and the root
- **`scripts/gen-schema-validator.ts` (new)**: Ajv2020 with `code: {source: true, esm: true}`, `strict: false`, `allErrors: true`, `validateFormats: false`, then `standaloneCode` for the 2020-12 meta-schema. `--check` compares instead of writing.
- **`package.json`**:
  - new script `gen:schema-validator`;
  - `ajv` `8.20.0` exact in root `devDependencies` and in `@nf-builder/engine` `dependencies` (the generated code imports `ajv/dist/runtime/*`).
- **`biome.json`**: ignore `packages/engine/src/generated/**` and `tools/oracle/cases/f602-*/nextflow_schema.json`.
- **`scripts/non-fetched-urls.ts`**: prefix `https://json-schema.org/draft/` if `check:hosts` flags it (open point 15).

### `apps/web`
- **`files/file-kinds.ts`**: `isPipelineSchema(path): boolean` (`path === "nextflow_schema.json"`).
- **`canvas/canvas-store.ts`**: tab kind `"schema"`, `schemaTabFor(path): WorkflowTab`, and routing in `openFile`, `openPath` and rename.
- **`views/view-mode.ts`**: `modesFor("schema", …)` gives Form, Split and Code (reuse `CONFIG_MODES`).
- **`views/tab-panel.tsx`**: `SchemaPane` in the visual slot. Read-only shows `ReadOnlyFileNote`, as config tabs do.
- **`schema/schema-store.ts`**
  - state: `{tabs: Record<path, {status, revision, view, selected, expanded, notice}>}`
  - actions: `refresh()`, `apply(path, form, label)`, `select(path, name)`, `create(path)` (an `UpdateSchema` built from the offers), `addOffer(path, name, groupKey)`
- **Components**: `schema/schema-pane.tsx`, `schema-group-card.tsx`, `schema-param-row.tsx`, `schema-param-editor.tsx` (every FI-10 field), `schema-offers.tsx` ("Not in the schema" with Add) and `schema.css`.
- **`schema/schema-drag.ts` (pure)**:
  - `moveParam(form, from: {group: string | null; index}, to: {group: string | null; index}): SchemaForm`
  - `moveGroup(form, from, to): SchemaForm`
- **`problems/problems-store.ts`**: `describe` handles the schema target. It opens the schema tab in Form, selects and expands the entry and focuses the field, or runs `create` first.
- **`popup/params-form.tsx`**: the rename note now says the schema entry and config reads follow.
- **`engine/engine-client.ts`**: pass `schemaView` through.

## 2. Tests (written before the code)

### Generator and validator
- `test/gen-schema-validator.test.ts`: "FI-12 gen:schema-validator --check is clean". It also asserts that the generated file contains neither `new Function` nor `eval(`.
- `packages/engine/test/schema/validate.test.ts`:
  - "FI-12 every template schema validates clean against 2020-12";
  - "FI-12 `type: 'text'` is a schema-invalid error at its value's range";
  - "FI-12 a draft-07 $schema warns schema-draft";
  - "FI-12 a $defs group missing from allOf warns, and its fix adds the ref";
  - "FI-12 a default not of its type, enum or pattern warns schema-default".

### Reading and writing JSON
- `schema/json-tree.test.ts`:
  - "FI-10 member ranges round-trip, and values equal JSON.parse" (fixed cases plus fast-check over `JSON.stringify` of arbitrary values);
  - "invalid JSON gives message and offset".
- `schema/document.test.ts`:
  - "FI-10 reads groups, ungrouped properties and every FI-10 field";
  - "required comes from the group's array";
  - "definitions (draft-07) reads as groups";
  - "a type list or $ref entry is not editable".
- `schema/types.test.ts`: "FI-11 the type mapping table both ways", and "Channel<…> and record types are not compared".

### Editing (`edit/update-schema.test.ts`)
- "FI-10 changing one field splices only that entry (the rest byte-equal)".
- "FI-10 add, remove and rename a param (required follows)".
- "FI-10 reorder within a group".
- "FI-10 regroup (required moves)".
- "FI-10 reorder groups (allOf and $defs move together)".
- "FI-10 add and remove a group".
- "FI-10 unknown keys (fa_icon, exists, mimetype) are kept".
- "creates the file when missing".
- "refuses invalid JSON, duplicates, an empty name or an edited uneditable row".
- "FI-11 renaming an entry renames the params-block param and its reads" (open point 9).

### Sync (`schema/sync.test.ts`)
- "F-602 step 1: a param added to the params block is an offer and a schema-missing-param warning whose fix adds it to the schema".
- "F-602 step 2: a type changed in the schema gives schema-param-type on the params block with a fix that changes the type".
- "FI-11 a different literal default gives schema-param-default with a fix".
- "FI-11 a schema entry with no param gives schema-extra-param with a fix that adds it to the params block".
- "no sync diagnostics without a typed params block, or without a schema".

### Renames, goldens and properties
- `edit/update-params.test.ts` (extend):
  - "FI-11 a param rename renames its schema entry and required entry";
  - "FI-11 a param rename rewrites params.x reads and params assignments in nextflow.config and its includeConfig files, not in registry folders".
- `edit/replace-declaration.test.ts` (extend): "FI-11 an in-place param rename in the Code tab follows into the schema and configs".
- `edit/oracle-goldens.test.ts` (extend): from `f602-start` the engine writes `f602-param-added`, `f602-type-fixed` and `f602-renamed` byte for byte.
- `edit/harness.ts` and `properties.test.ts`: an `updateSchema` generator (prelude `createFile` of a template schema).

### Service, actions and lints
- `problems/doc-target.test.ts`: "FI-11 undocumented-param targets the schema builder", and "with no schema file the target creates it".
- `service/schema-view.test.ts`: "schemaView returns revision and view", and "refuses a non-schema path".
- `packages/lang-2610/test/lints/docs.test.ts` (extend): "undocumented-param skips params absent from the schema" and "sets open with no schema file". The second replaces the "no action without the file" assertion; the behaviour change goes in the ADR.

### Web unit tests
- `apps/web/test/schema-store.test.ts`: one fetch per revision; `apply` sends one `UpdateSchema` with its label.
- `apps/web/test/schema-pane.test.tsx`:
  - groups, rows and every field render and commit;
  - offers' Add;
  - mismatch badges;
  - a read-only banner on invalid JSON;
  - Move up, Move down and "Move to group" by keyboard.
- `apps/web/test/schema-drag.test.ts`: the pure moves.
- `apps/web/test/view-mode.test.ts` (extend): a schema tab gets Form, Split and Code.

### End-to-end (`e2e/schema-builder.spec.ts`, each with `watchForCspViolations`, all from the oracle case `f602-start`)
- **"F-602 step 1: adding a param in the params block offers its schema entry".** Add `times: Integer = 2` in the params popup. Open `nextflow_schema.json`: Form shows `times` under "Not in the schema". Add it. Then:
  - the stored files equal `f602-param-added`;
  - `schema-missing-param` is gone;
  - this is one undo step.
- **"F-602 step 2: changing a type in the schema puts a diagnostic with a quick fix on the params block".** Set `times` to `number` in the builder. Then:
  - `main.nf` shows `schema-param-type` on the `times` row, with the fix "Change `times` to Float";
  - applying it makes the files equal `f602-type-fixed`;
  - the diagnostic is gone.
- **"F-602 FI-10: drag reorders and regroups, and every property is editable".**
- **"F-602 FI-12: an invalid schema shows Ajv errors in the problems panel and a read-only form".**
- **"F-602 FI-11: a param rename renames its schema entry and config reads"** (equals `f602-renamed`).

### Oracle cases (`tools/oracle/cases/cases.yaml`)
All lint clean and run with `-stub`; CI's `oracle` job covers them.
- `f602-start`: `f305-forms-start` plus `nextflow.config` with `profiles { test { params.greeting = 'Hi' } }`.
- `f602-param-added`
- `f602-type-fixed`: `times: Float = 2`. If lint refuses an Integer literal for Float, the fix writes `2.0` (open point 12).
- `f602-renamed`: greeting renamed to `salutation` in the scripts, the schema and the config.

## 3. Tasks, in order

1. **Validator generator.** Add `ajv` 8.20.0 to the root (dev) and the engine (runtime), write `scripts/gen-schema-validator.ts`, generate the files, ignore them in Biome, and add `test/gen-schema-validator.test.ts`. Also add AGENTS.md's Commands row and its Generated files entry; `test/agents-md.test.ts` requires both.
   - First verify that the ESM standalone output uses `import` and not `require`, and that `$dynamicRef` compiles. If either fails, stop and report rather than patching the output.
   - Proof: `pnpm gen:schema-validator --check && pnpm check && pnpm build && pnpm check:hosts`
2. **Oracle cases** `f602-*`.
   - Proof: `pnpm oracle --case f602-start --case f602-param-added --case f602-type-fixed --case f602-renamed`
3. **`json-tree.ts` and `json-edit.ts`** with their tests.
   - Proof: `pnpm --filter @nf-builder/engine test -- schema/json && pnpm check`
4. **`types.ts`, `document.ts`, `lang-core/schema-form.ts`** with tests.
   - Proof: `pnpm --filter @nf-builder/engine test -- schema/ && pnpm check`
5. **`validate.ts`** and its wiring into `diagnose.ts` for the schema file, with tests.
   - Proof: same as task 4.
6. **The `UpdateSchema` command**: `write.ts`, `update-schema.ts`, apply, labels and the harness generator.
   - Proof: `pnpm --filter @nf-builder/engine test -- edit/update-schema edit/properties && pnpm check`
7. **`sync.ts`**: the four codes and their fixes, `addParamEdit`, `LintSchema.names`, the narrowed `undocumented-param`, and the `diagnose.ts` wiring. Add the `f602-param-added` and `f602-type-fixed` goldens.
   - Proof: `pnpm --filter @nf-builder/engine test -- schema/sync edit/oracle-goldens && pnpm --filter @nf-builder/lang-2610 test -- docs && pnpm check`
8. **`params-follow.ts`** in `updateParams`, `replaceDeclaration` and `updateSchema`, plus the `f602-renamed` golden.
   - Proof: `pnpm --filter @nf-builder/engine test -- edit/ && pnpm test:corpus && pnpm check`
9. **Service, client and doc target**: `schemaView` in the engine API, the engine client and the schema doc target.
   - Proof: `pnpm --filter @nf-builder/engine test -- service/schema-view problems/doc-target && pnpm check`
10. **Web shell**: the tab kind, modes, routing, `tab-panel`, `schema-store`, the read-only note, and a pane that lists groups and rows.
    - Proof: `pnpm --filter @nf-builder/web test && pnpm check`
11. **Web editing**: the row editor with every FI-10 field, group add, remove and rename, offers' Add, and mismatch badges.
    - Proof: as task 10.
12. **Web reordering**: native drag and drop plus keyboard moves (`schema-drag.ts`).
    - Proof: as task 10.
13. **Describe and create**: `describe` and `create` in `problems-store`, and the `params-form` note.
    - Proof: as task 10.
14. **End-to-end spec** `e2e/schema-builder.spec.ts`.
    - Proof: `pnpm test:e2e -- --grep "F-602|F-305|F-312|F-601|F-605|F-703" && pnpm smoke && pnpm build && pnpm check:budget && pnpm check:hosts`
15. **Docs** (main session):
    - ADR 0092 and `docs/adr/README.md`;
    - spec edits: FI-10 to FI-12 (2020-12 confirmed), AR-21 (`UpdateSchema`), UX-41 (drop "until F-602"), LA-54 (the builder action and create), UX-27 (schema tab modes);
    - `docs/licences.md` row for Ajv;
    - `features.json` notes (F-602 done; F-312 retarget done);
    - `progress.md`.
    - Proof: `pnpm check`

## 4. Open points (each with a recommendation; record the answers in ADR 0092)

1. **New runtime dependency, Ajv (Ask first).** Recommend `ajv` 8.20.0, pinned exactly. Only the meta-schema validator is precompiled by a build-time generator, and the bundle carries only the `ajv/dist/runtime/*` helpers. Rejected alternatives:
   - runtime Ajv in the worker, which works only because a meta CSP doesn't govern workers (ADR 0040), and that is fragile;
   - no Ajv, which goes against FI-12.
2. **New generated file and new root script (Ask first).** Recommend `packages/engine/src/generated/` and `pnpm gen:schema-validator` (`--check` runs in `pnpm check`), each with its AGENTS.md row.
3. **Draft and meta-schema (FI-12, a spec change).** Recommend confirming 2020-12 and validating against the official 2020-12 meta-schema only. nf-schema-specific structure is covered by our own checks (`schema-draft`, `schema-group-unused`). nf-schema's own meta-schema is not used: it would be a third-party file on no host list.
4. **Checking values inside the user's schema** (defaults against type, enum and pattern). Recommend our own code. Compiling the user's schema with Ajv needs eval at run time.
5. **Write style for the user's file.** Recommend:
   - splice at entry level, so untouched bytes and unknown keys are kept;
   - indentation detected from the file, 2 spaces by default;
   - new objects expanded, arrays of scalars inline when they fit in 80 columns (as the templates and nf-core write them);
   - new keys in the order type, format, pattern, enum, default, description, help_text, hidden.

   This is nf-schema's format, not an app format, but it is still an exported file, so the ADR records it.
6. **Mapping between Nextflow and schema types.** A researcher must check this against docs.seqera.io/nextflow (typed params) before task 4. Proposal:

   | Nextflow | Schema |
   |---|---|
   | Boolean | boolean |
   | Integer | integer (integer is also accepted under `number`) |
   | Float | number |
   | String, Duration, MemoryUnit | string |
   | Path | string with a path format (a String under a path format is accepted) |
   | Map | object |
   | List or Set of scalars | array |

   Not compared: `Channel<…>`, records, and lists of records (F-603). The `?` is ignored.
7. **What sync covers.** Recommend only the entry script's typed `params` block. Projects with `params.x =` assignments or params declared only in config get no sync diagnostics. Config `params` values are not compared with the block beyond the rename follow. This settles ADR 0061's hand-off without adding a diagnostic; record it.
8. **Which configs a rename rewrites.** Recommend the root `nextflow.config` plus its static `includeConfig` closure, minus registry folders. Dynamic includes are skipped.
9. **Does a rename in the schema builder rename the param?** Recommend yes, when the params block has that name: one undo step, and the reads and configs follow too, so a rename behaves the same from both sides. Otherwise the rename stays schema-only, and the diagnostics offer the rest.
10. **Severities and changing `undocumented-param`.** Recommend errors for `schema-json` and `schema-invalid`, warnings for the rest.
    - `undocumented-param` no longer fires for params absent from the schema, which `schema-missing-param` now covers.
    - Its action opens the builder at the entry. With no file it offers "Create nextflow_schema.json", built from the params block as one undo step.
    - This changes F-312 behaviour and one lint test's assertion; record it as an amendment to ADR 0079, not as weakening a test.
11. **Which files get the builder.** Recommend the root `nextflow_schema.json` only. Other JSON files keep Monaco (ADR 0059). Row mode is F-603.
12. **A fix that would leave a default of the wrong type.** Recommend offering the type fix only when there is no default or the literal converts (an Integer under Float, written as is or as `2.0` according to the `f602-type-fixed` oracle result). Otherwise the diagnostic has no fix and says so.
13. **Drag and drop.** Recommend native HTML5 drag and drop plus keyboard buttons (Move up, Move down, Move to group). No new dependency; the palette already uses native drag.
14. **New group and new file defaults.** Recommend:
    - a new group's key is the snake_case of its title;
    - ungrouped properties show as an "Ungrouped parameters" card;
    - an offer goes to a group chosen in a picker, defaulting to the first group;
    - a new file has `$schema` 2020-12, `title: "Pipeline parameters"`, `type: "object"`, `$defs`, `allOf`, and no `$id`.
15. **IO-41 host scan.** The worker bundle will contain `https://json-schema.org/draft/2020-12/...` identifier strings. Recommend adding the narrowest non-fetched prefix with a reason. That edits the IO-41 configuration, so record it.
16. **Visual baseline.** Recommend none for F-602, to avoid a CI round trip for baselines. The schema form is covered by DOM assertions.
17. **Read-only below 1024 px.** Recommend the F-703 note, as config tabs show.

Upstream bug numbers 39 to 41: none found yet. Keep them for anything the oracle turns up in task 2, for example how `Float` defaults lint.
## 5. Decisions (main session, 2026-12-04)

- Open points 1 to 17: every recommendation accepted, recorded in ADR 0092 (Accepted (agent)) by the main session.
- Open point 6 (type mapping): a researcher checks it against the Nextflow docs before task 4; the main session passes the result to the builder.
- Upstream bugs: report any to the main session for a number.

## 6. Type mapping (open point 6), verified by a researcher against 26.10.7 source and runs

Replaces the table in open point 6. "Agrees" means no `schema-param-type` diagnostic.

| Nextflow | Agrees with schema | Notes |
|---|---|---|
| Boolean | `boolean` | |
| Integer | `integer` | `number` is loose: warn (fractions fail at runtime) |
| Float | `number` or `integer` | fix writes Float for `number` |
| String | `string` (any format, including path formats and `file-path-pattern`) | |
| Duration, MemoryUnit, VersionNumber | `string` | defaults must be literals like `1.h`, `2.GB`; `schemaDefaultOf` returns undefined for them (not compared) |
| Path | `string` with format `file-path`, `directory-path` or `path` | not `file-path-pattern` |
| List/Set/Bag of scalars | `array` | |
| Map | `object` | |
| Value<V> | as V | |
| Channel<E>, records, Tuple, Iterable | not compared | |

- `?` doesn't change the type. A param with neither `?` nor a default is required by Nextflow; comparing that with the schema's `required` is NOT part of F-602 (no diagnostic).
- `nextflowTypeOf(row)` (the fix direction): boolean→Boolean, integer→Integer, number→Float, string+path format (not pattern)→Path, string→String; array and object: no fix offered (the diagnostic says why).
- `times: Float = 2` lints clean, so the Float fix keeps the literal as written.
- Upstream bugs recorded by the main session: 39 (Map param values are not converted or checked), 40 (lint rejects a List literal default for a `Set<E>` param). Evidence in `/tmp/claude-0/s/953691601588/scratchpad/research-602/`.
