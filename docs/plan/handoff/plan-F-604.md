# Plan: F-604, the meta.yml editor and Update from process (FI-20, FI-21)

Worktree: `/home/user/wt-F-604`. I changed nothing in the repository. All my probes ran in `/tmp/claude-0/s/953691601588/scratchpad/`.

## 0. Findings that shape the plan

- **`nextflow module spec` is in the pinned 26.10.7, and I ran it.** Command: `nextflow module spec -dry-run -namespace <ns> <dir>`; it needs `-namespace` when given a path. Upstream source at commit 0ad848ef: `modules/nextflow/src/main/groovy/nextflow/module/{ModuleSpec,ModuleSpecFactory,ModuleSpecVisitorV1,ModuleSpecVisitorV2,ModuleValidator}.groovy`. What it does:
  - **Reads the old meta.yml** with `fromYaml`. It accepts both the v1 form (`{name, type, description}`) and the old nf-core form (`{<name>: {type, …}}`). An output or topic written as a map has its keys dropped.
  - **Sets `name`** to `<namespace>/<process name lowercased>`.
  - **Regenerates `input`, `output` and `topics`** from `main.nf`. Everything else comes from the old file: version, description, keywords, license, authors, maintainers, requires and tools, and unknown keys are kept but moved to the end. It also infers `requires.modules`. It drops all comments and writes a header comment plus `$schema`.
  - **Legacy processes (V1):**
    - The type is syntactic: `path`/`file` give `file`; `env`, `eval`, `stdin` and `stdout` give `string`; `val` gives `map` only when the name is `meta`, otherwise the old type or `TODO: Add type`.
    - An output's name is its `emit:` (or the last argument when that is a variable). A tuple output keeps no name.
    - Outputs that have `topic:` but no `emit:` go only into `topics`.
  - **Typed processes (V2):**
    - Input types come from the declared type: Path gives file, an Iterable of Path gives file, any other Iterable gives list, and Boolean, Float, Integer, Map, String, Channel, Value and record types map to their names.
    - Output types come from type inference: in my probe `bam = file(…)` gave `file`, `s = 'x'` gave `string`, and `pair = tuple(…)` gave `TODO`.
    - `record(…)` and `tuple(…)` outputs become component lists.
  - **Workflow modules** are supported through takes and emits.
  - **Merging with the old file is positional:**
    - **Rename (good):** a renamed input keeps its old description.
    - **Removal (bad):** removing an input attaches its description and type to the next input. I verified this; it is bug 43.
  - **Code types win** over old types (`directory` became `file`, `eval` became `string`).
  - **Empty sections** are omitted.
- **Our printing can match module spec's layout.** `yaml` 2.9.1 `stringify(v, {indentSeq: false, singleQuote: true, lineWidth: 0})` prints the same `- - name:` layout and the same quoting as SnakeYAML; I checked this.
- **Three upstream bugs, numbered 42 to 44, all reproduced on 26.10.7:**
  - **42:** a legacy tuple output loses its `emit:` name, and the emit keys of an nf-core output map are dropped. The v1 schema has nowhere to put them, although the registry API keys outputs by name.
  - **43:** positional merge. Removing a middle input puts its description and type on the next input.
  - **44:** `module spec` copies nf-core component keys (`'*.html'`, `${task.process}`) into `name`. The file it writes then fails `nextflow module validate -schema <v1>` ("does not match the regex pattern"). Reproduced on `tools/oracle/cases/f506-local-copy/modules/local/fastqc`.
- **`module validate` messages, which we mirror** (`ModuleValidator.validateProcess`/`validateWorkflow`):
  - "Module spec has N inputs but module declares M inputs"
  - "… N outputs but module declares M outputs"
  - "… N topic emissions but module has M topic emissions"
  - "Module spec has N inputs but workflow declares M take(s)"
  - "Placeholder description for input[i] (name)" and "Placeholder type for …"
- **v1 schema** (`https://raw.githubusercontent.com/nextflow-io/schemas/refs/heads/main/module/v1/schema.json`, 7155 bytes): the type enum is boolean, float, integer, string, list, map, file, directory, channel, value, record. The nf-core meta.yml files in the corpus use `eval` and the old map form, so checking the schema strictly would flag every one of them.
- **`yaml` 2.9.1 is in ADR 0003's stack but only a devDependency of `@nf-builder/engine`.** Using it in the worker makes it a new runtime dependency. Worker bundles are outside the QA-01 budget (`scripts/check-bundle-budget.ts`). The engine has no YAML handling at runtime today.
- **Reusable pieces:**
  - Tabs: `modesFor`/`CONFIG_MODES` (Form, Split, Code), and `configTabFor`/`openFile`/`openPath` in `canvas-store.ts`.
  - The config store and pane pattern (ADR 0061): a view pulled per revision, statement-level commands, and a form that is read-only while the file has parse problems.
  - `apps/web/src/popup/migrate-diff.tsx`: a lazy Monaco diff, currently Nextflow only.
  - The `migrationPreview` plus command pattern.
  - E2e fixtures come from oracle trees through `openStoredFixture`. The F-306 step 1 edit (rename `reads` to `fastq`, add `val(args)`) turns `f306-start` into `f306-legacy-inputs`.
- **Corpus meta.yml files:** 253 in total. fetchngs has 6 local, rnaseq 4, sarek 9; rnaseq-nf and rnaseq-nf-typed have none. The edit corpus property test needs every kind in `EDIT_COMMAND_KINDS` accepted on every pin, so the harness needs a snippet that writes a local module with a meta.yml.

## 1. Files

### lang-core
`packages/lang-core/src/edit.ts`: add both commands to `EditCommand` and `EDIT_COMMAND_KINDS`.
```ts
export type SpecPointer = readonly (string | number)[];
export type SpecJson = string | number | boolean | null | readonly SpecJson[] | { readonly [k: string]: SpecJson };
/** Set (or with value undefined, remove) one form-editable field of a module meta.yml (FI-20). */
export interface SetModuleSpecField { readonly kind: "setModuleSpecField"; readonly path: string; readonly field: SpecPointer; readonly value: SpecJson | undefined; }
/** Regenerate input, output and topics from the sibling main.nf (FI-21). */
export interface UpdateModuleSpec { readonly kind: "updateModuleSpec"; readonly path: string; }
```

### engine: new folder `packages/engine/src/module-spec/`
- **`types.ts`**
  - `SpecParam { name: string|null; type: string|null; description: string|null; pattern: string|null; pointer: SpecPointer; components: readonly SpecParam[] | null }`
  - `ModuleSpecView { path; kind: "Process"|"Workflow"|null; name; description; keywords; authors; maintainers; tools: readonly SpecToolRow[]; inputs; outputs; topics; editable: true | {reason: string}; update: {available: true; definition: string} | {available: false; reason: string} }`
  - `SpecToolRow { name; pointer; fields: Record<string, string | readonly string[]> }`
  - `ModuleSpecUpdatePreview { revision; before: string; after: string; changed: boolean; definition: string }`
- **`read.ts`**: `readModuleSpec(text: string): ParsedSpec | { problem: { message: string; range: Range } }`. It ports `fromYaml`, keeps each value's pointer and source node, and reads both formats.
- **`from-script.ts`**: `specFromScript(file: ScriptSourceFile, catalogue: Catalogue): GeneratedSpec | { reason: string }`. It ports the V1, V2 and workflow visitors onto our AST: `LegacyProcess`, `TypedProcess`, `TupleInput`, `RecordInput`, `NamedOutput` and the topics section. Type inference for typed outputs covers literals, declared types, input bindings and catalogue function return types (`file`, `files`, `env`, `eval`, `stdout`); anything else is `null`. The refusal message for anything but one process or workflow is "Module script should define a single process or workflow".
- **`merge.ts`**: `mergeParams(generated: readonly GenParam[], old: readonly SpecParam[]): MergedParam[]`, using the matching rule from open point 4.
- **`print.ts`**:
  - `printSections(merged, oldDoc): Map<"input"|"output"|"topics", string>` keeps the source style of scalars it carries over (for example `|` descriptions) and prints new nodes in the SnakeYAML style.
  - `sectionEdits(text, sections): TextEdit[]` replaces each top-level pair's range, inserts a missing section in module spec's key order, and removes an empty one.
  - `printTopLevelPair(text, key, value): TextEdit` is used by the form command.
- **`validate.ts`**: `moduleSpecDiagnostics(path, text, script: ScriptSourceFile | null, catalogue): Diagnostic[]` with three codes:
  - `module-spec-yaml` (error)
  - `module-spec-count` (warning, ModuleValidator wording)
  - `module-spec-placeholder` (warning)

  Registry folders are skipped. It is wired into `diagnostics/diagnose.ts` for files named `meta.yml`.
- **`view.ts`**: `moduleSpecView(state, path): ModuleSpecView | EngineRefusal` and `moduleSpecUpdatePreview(state, path)`.

### engine: other files
- **New `edit/commands/module-spec.ts`:**
  - `updateModuleSpec(state, cmd): CommandResult` is refused for: no sibling `main.nf`, `main.nf` doesn't parse, not exactly one definition, YAML errors, a root that isn't a map, and registry folders (the existing guard).
  - `setModuleSpecField(state, cmd)` accepts only allow-listed pointers and reprints one top-level pair.
- **Wiring:** `edit/apply.ts` dispatches both commands, `history/labels.ts` labels them ("Update meta.yml from LEGACY_COUNT", "Edit meta.yml"), and `index.ts` exports the types.
- **`service/types.ts` and `service.ts`** gain `moduleSpecView(path): Promise<{revision; view} | EngineRefusal>` and `moduleSpecUpdatePreview(path): Promise<ModuleSpecUpdatePreview | EngineRefusal>`. This amends ADR 0043's API list.
- **`packages/engine/package.json`**: move `yaml` 2.9.1 to `dependencies` (open point 1).
- **`test/edit/harness.ts`**: choices for both kinds, and a snippet that writes `modules/local/<x>/{main.nf,meta.yml}` so the rnaseq-nf pins accept them.

### web
- `files/file-kinds.ts`: `isModuleSpec(path: string): boolean`, true when the basename is exactly `meta.yml`.
- `canvas/canvas-store.ts`:
  - `WorkflowTab.kind` gains `"moduleSpec"`.
  - New `moduleSpecTabFor(path): WorkflowTab`, which opens in Form mode.
  - Branches in `openFile`, `openPath` and rename (around line 1779).
- `views/view-mode.ts`: `modesFor("moduleSpec", path)` returns `CONFIG_MODES`.
- `views/tab-panel.tsx`: the visual pane is `ModuleSpecPane`; in read-only mode it shows `ReadOnlyFileNote`.
- New `module-spec/` folder:
  - `module-spec-store.ts` (like `config-store.ts`; engine injected): `refresh()`, `set(path, field, value)`, `update(path)`.
  - `module-spec-pane.tsx`, `param-rows.tsx`, `tool-rows.tsx`, `update-dialog.tsx`, `module-spec.css`.
- The diff: move `popup/migrate-diff.tsx` to `code/text-diff.tsx` with props `{name, language: EditorLanguage, original, modified, labels}`. It stays a lazy chunk, and `migrate-dialog.tsx` switches to it.

### oracle
- `tools/oracle/src/cases.ts`: a new case key `moduleSpec?: { module: string; namespace: string; expected: string; known?: string[] }`. The key `spec` is already taken by requirement IDs.
- New `tools/oracle/src/module-spec.ts`: runs `nextflow module spec -dry-run -namespace <ns> <module>` in the run directory. It parses the YAML and checks that `input`, `output` and `topics` deep-equal the same sections of `expected`; `known` lists deviations. It is wired into `check.ts` and the report.
- Cases in `tools/oracle/cases/cases.yaml`, each with its tree:
  - `f604-start`: `f306-start` plus a v1 `modules/local/legacy_count/meta.yml` with descriptions, keywords, tools, authors and one comment. `moduleSpec.expected` is the file itself.
  - `f604-inputs`: `f306-legacy-inputs` plus the same meta.yml. Run is `expect: error`, as for f306; `expected` is `f604-updated`'s meta.yml.
  - `f604-updated`: `f604-inputs` with the updated meta.yml. `expected` is itself, which proves the update is idempotent.
  - `f604-typed`: a typed module with a tuple input, `List<Path>`, Integer, Boolean, a record type, named outputs with and without types, a `record(...)` output and a topic, plus `expected-meta.yml`.
  - `f604-workflow`, if open point 8 is accepted.
- Add `moduleSpec` to `f506-local-copy`, with `known` for bug 44 only if open point 5 changes.

### docs
These are the main session's to write: ADR 0093, `docs/adr/README.md`, amendments to FI-20 and FI-21 in `docs/spec/files.md`, `docs/research/upstream-bugs.md` 42 to 44, `docs/licences.md` (`yaml` becomes runtime), the AGENTS.md `pnpm oracle` row (moduleSpec check), `features.json` and `progress.md`.

## 2. Tests (write first; each fails on `main`)

### Engine (`pnpm --filter @nf-builder/engine test`)
- **`test/module-spec/read.test.ts`:**
  - "F-604 FI-20: reads name, description, keywords, authors, maintainers, tools, inputs and outputs of a v1 meta.yml with pointers"
  - "F-604 FI-20: reads nf-core-format inputs and map-form outputs as module spec's fromYaml does"
  - "F-604 ADR-0059: invalid YAML gives a problem with a range, never throws"
- **`test/module-spec/from-script.test.ts`:**
  - "F-604 FI-21: legacy LEGACY_COUNT gives the sections nextflow module spec gives (f604-inputs golden)"
  - "F-604 FI-21: a typed process gives f604-typed/expected-meta.yml's sections"
  - "F-604 FI-21: a topic-only legacy output goes to topics, emit+topic to both"
  - "F-604 FI-21: two definitions are refused with 'Module script should define a single process or workflow'"
  - The same against the workflow golden, if open point 8 is accepted.
- **`test/module-spec/merge.test.ts`:**
  - "F-604 FI-21: a renamed input keeps its description (positional)"
  - "F-604 FI-21 upstream-43: removing a middle input doesn't move its description to the next"
  - "F-604 FI-21: the code type wins, the old type fills a null"
- **`test/module-spec/print.test.ts`:**
  - "F-604 FI-21: only input, output and topics change; every other byte, comments included, stays"
  - "F-604: carried-over block scalars keep their style"
  - "F-604: a missing section is inserted in module spec's key order; an empty one is removed"
- **`test/edit/module-spec-commands.test.ts`:**
  - "F-604 step 1 FI-21 AR-21: updateModuleSpec on f604-inputs writes f604-updated's meta.yml byte for byte, as one undo step that restores exact bytes"
  - "F-604 FI-21: refusals (no main.nf, main.nf doesn't parse, YAML error, two definitions)"
  - "F-604 FI-22: refused in a registry folder with code registry-read-only"
  - "F-604 FI-20: setModuleSpecField edits a description, a keyword list, a tool field and a param type, changing only that top-level pair; non-allow-listed pointers are refused"
  - "F-604: updating twice is a no-op the second time"
- **`test/diagnostics/module-spec.test.ts`:**
  - "F-604 ADR-0059: a syntax error is a module-spec-yaml error"
  - "F-604: count mismatches use ModuleValidator's wording"
  - "F-604: placeholders are warnings"
  - "F-604: registry folders get none"
- **`test/service/module-spec.test.ts`:** "F-604 FI-20 FI-21: moduleSpecView and moduleSpecUpdatePreview through EngineApi; preview `changed: false` on f604-start"
- **`test/corpus/module-spec.corpus.ts`** (`pnpm test:corpus`): "F-604 FI-20: every corpus meta.yml is read without throwing; for every corpus module folder whose main.nf has one definition, the update preview parses as YAML and is idempotent"
- **Edit corpus harness:** the existing F-111 property test now requires both new kinds to be accepted on every pin.

### Web (`pnpm --filter @nf-builder/web test`)
- `view-mode.test.ts`: "F-604 UX-27: meta.yml tabs offer Form, Split, Code"
- `file-kinds.test.ts`: "F-604: isModuleSpec matches the basename meta.yml only"
- `module-spec-store.test.ts`: "F-604 AR-30: pulls one view per revision; set and update send one command each; refusals become notices"
- `update-dialog.test.tsx`:
  - "F-604 FI-21: Confirm is disabled and the dialog says 'meta.yml already matches main.nf.' when unchanged"
  - "F-604 FI-21: an answer for an older revision is dropped"

### Oracle (`pnpm --filter @nf-builder/oracle test`)
- `cases.test.ts`: "F-604: moduleSpec keys are validated"
- `module-spec.test.ts`: "F-604 FI-21: the section comparison passes on equal sections, fails on a difference, honours known"

### E2e (`e2e/module-spec.spec.ts`, Chromium)
- **Step 1:** "F-604 step 1 FI-21: change LEGACY_COUNT's inputs in the popup, open its meta.yml, Update from process: the YAML diff shows `name: fastq` and `name: args` added, Confirm writes f604-updated's meta.yml byte for byte, one undo restores f604-inputs"
  - Starts from `f604-start` and repeats the F-306 step 1 edit.
  - Asserts the diff editor's modified model text and the file after Confirm.
- "F-604 FI-20: the form shows name, description, keywords, authors, maintainers, tools, inputs and outputs; editing an input description changes one line; one undo restores"
- "F-604 FI-22: a registry module's meta.yml (f504-insert-fastqc) shows the form read-only and Update from process disabled with the registry reason"
- "F-604 ADR-0059: a malformed meta.yml opens; the form says it can't be edited until the YAML error is fixed; Code still edits"
- "F-604 F-703 UX-04: below 1024 px a meta.yml tab shows the read-only note"
- "F-604 QA-30: form and diff log no CSP violation"

## 3. Tasks (one builder run each; each ends with `pnpm check` green)

1. **Oracle check and cases.** Add the `moduleSpec` key and check with their tests, and the cases `f604-start`, `f604-inputs`, `f604-updated` and `f604-typed`. Write the expected sections from real `nextflow module spec -dry-run` output (planner-checked for f604-inputs: the inputs become the tuple `meta` and `fastq` with the old descriptions, then `args` with TODO placeholders). Proof: `pnpm --filter @nf-builder/oracle test && pnpm oracle --case f604-start --case f604-inputs --case f604-updated --case f604-typed`.
2. **Commands and reading.** Add the lang-core command types, move `yaml` to the engine's runtime dependencies, add `module-spec/types.ts` and `read.ts` with `read.test.ts`, and stub both commands as refusals so `EDIT_COMMAND_KINDS` typechecks. Proof: `pnpm --filter @nf-builder/engine test -- module-spec/read`.
3. **Derivation.** `from-script.ts` and `merge.ts` with their tests against the task 1 goldens. Proof: `pnpm --filter @nf-builder/engine test -- module-spec`.
4. **Update command.** `print.ts`, the `updateModuleSpec` command, `moduleSpecUpdatePreview` in the service, labels, harness choices and the corpus test. Proof: `pnpm --filter @nf-builder/engine test && pnpm test:corpus`.
5. **Form command and validation.** `setModuleSpecField`, `moduleSpecView`, `validate.ts` and the diagnoser wiring. Proof: `pnpm --filter @nf-builder/engine test && pnpm test:corpus`.
6. **Web form.** The tab kind, modes, store and form pane (all read-only states). Proof: `pnpm --filter @nf-builder/web test && pnpm test:e2e -- --grep "F-604 FI-20|F-604 FI-22|F-604 F-703|F-605|F-601"`.
7. **Web diff.** Generalise the diff into `code/text-diff.tsx`, add the Update dialog and the remaining e2e tests. Proof: `pnpm test:e2e -- --grep "F-604|F-322|F-306"`, `pnpm build && pnpm check:budget`, `pnpm smoke`.
8. **Docs, for the main session:** the docs and records listed in section 1. Proof: `pnpm check`.

## 4. Open points (my recommendation in brackets)

1. **Runtime dependency.** Make `yaml` 2.9.1 a runtime dependency of `@nf-builder/engine`, loaded only in the worker. [Yes. It is already in ADR 0003's stack and pinned elsewhere in the repo. ADR 0093 `Accepted (agent)`, record the worker size it adds, and add a licence row.]
2. **Where the port lives.** [The engine, in `module-spec/`, working on the lang-core AST. The schema is the registry's, not a language version's, so no pack interface is needed.]
3. **What Update rewrites.** [Only `input`, `output` and `topics` (topics are where topic outputs go), spliced in place. Everything else stays byte for byte: no header, `$schema`, `name` rewrite, key reorder or `requires.modules` inference. This is a deliberate narrowing of "as module spec does" to FI-21's "inputs and outputs"; record it in the ADR and in the FI-21 text.]
4. **How old descriptions are matched.** [Match by name first. Otherwise take the old entry at the same position, provided no new entry uses its name. Unnamed entries and tuples match by position. This equals module spec on renames and appends, and fixes bug 43 on removals. Deviation recorded.]
5. **Invalid carried names** (`'*.html'`, bug 44). [Keep parity with module spec in v0.1 so the oracle check stays exact; record the bug.]
6. **Lost tuple-output emit names** (bug 42). [Parity. The form labels such outputs "Output N (tuple)".]
7. **Print style.** [Carried-over scalars keep their source style; new nodes print SnakeYAML-style. The oracle compares parsed sections, not bytes.]
8. **Workflow modules** (`kind: Workflow`, takes and emits). [Support them: the V2 visitor covers them cheaply and subworkflows have meta.yml files too. Add case `f604-workflow`.]
9. **Which files get the form.** [Basename exactly `meta.yml`, anywhere. Update needs a sibling `main.nf` with exactly one definition; otherwise it is disabled with the reason.]
10. **Validation scope, which ADR 0059 assigned to F-604.** [YAML syntax errors (error); count mismatches and placeholders (warnings, in ModuleValidator's wording). No checks for schema `required` or the type enum in v0.1, because every nf-core-format meta.yml would be flagged. Skip registry folders.]
11. **Form scope** (FI-20).
    - Text fields: name and description.
    - List editors: keywords, authors and maintainers.
    - Tools: add, remove and edit (description, homepage, documentation, tool_dev_url, doi, licence, identifier).
    - Per input, output and topic: type (a select from the v1 enum, keeping an unknown existing value as an extra option), description and pattern.
    - Adding, removing or reordering inputs and outputs only through Update or Code. Version and license through Code.

    [As listed.]
12. **Form read-only states.** [Read-only behind a banner while the YAML has errors or the root isn't a map, as ADR 0061 does for configs. Read-only in registry folders, with Update disabled and the FI-22 reason.]
13. **A module without a meta.yml.** Offer "Create meta.yml"? [No. Out of FI-21's scope; it could be a later feature.]
14. **New oracle capability.** A `moduleSpec` check, which needs no workflow change because CI already runs `pnpm oracle`. [Accept, and update the `pnpm oracle` row in AGENTS.md.]
15. **ADR amendments.** ADR 0093 amends ADR 0043 (two API methods) and ADR 0059 (meta.yml now opens in Form, Split and Code rather than code-only). [Record both in ADR 0093.]
16. **Under-specified in FI-21:** "as `nextflow module spec` does" doesn't say whether the namespace, header and `requires` follow. Open point 3 settles it.

## 5. Upstream bugs to record (numbers 42 to 44)

Each reproducer is a `modules/local/<x>/{main.nf,meta.yml}` pair run with `nextflow module spec -dry-run -namespace local modules/local/<x>`. The probe trees are in `/tmp/claude-0/s/953691601588/scratchpad/m/` and `/tmp/claude-0/s/953691601588/scratchpad/fq/`; copy them into the repo before they are lost.

- **42:** the `emit:` name of a tuple output is dropped.
- **43:** positional merge moves a removed input's description and type onto the next input.
- **44:** nf-core keys are carried into `name`, and `module validate -schema v1` then rejects the file.

## 6. Decisions (main session, 2026-12-04)

- Open points 1 to 16: every recommendation accepted (including 8: workflow modules supported, case `f604-workflow`). Recorded in ADR 0093 (Accepted (agent)) by the main session.
- Upstream bugs 42, 43 and 44 as in section 5. Probe trees preserved in `/tmp/claude-0/s/953691601588/scratchpad/F-604/probes/`; the builder adds minimal reproducers to `docs/research/upstream-bugs.md` entries 42–44 in the docs task.
