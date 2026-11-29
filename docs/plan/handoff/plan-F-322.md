# Plan: F-322 Migrate to typed (UX-45)

Written by the planner on 2026-11-29 from `main` at `ccae647` (F-306 merged). `feat/F-305` (worktree `/home/user/wt-F-305`, no commits yet) and `feat/F-324` were in flight. Paths are relative to the repository root.

## 0. Scope

**In scope:** the availability rule (step 1); a "Migrate to typed" action in the edit popup of a legacy process, hidden when the rule fails and in read-only mode; a dialog with a Monaco diff of the legacy and typed text, a type field per declared input name, Confirm and Cancel; one edit command that rewrites the process, adds the types flag and updates the callers, as one undo step; oracle case `f322-migrated`.

**Out of scope:** migrating workflows, params or whole files; records for tuple inputs; topic channels for versions outputs; a quick fix on the LA-35 suggestion (open point 6).

**Branch timing.** Start after F-305 merges, or rebase on it. Both change `packages/lang-core/src/edit.ts` (command union), `packages/engine/src/edit/apply.ts` (dispatch), `packages/engine/src/service/types.ts` and `service.ts`, `packages/engine/src/index.ts`, `packages/engine/src/history/labels.ts`, `apps/web/src/popup/edit-popup.tsx` and `popup-store.ts`. F-322 does not touch `update-declaration.ts` or the `DeclarationForm` union.

## 1. Findings (checked on 26.10.7 with `pnpm nextflow -- lint` and `run -stub`)

- Typed syntax (`docs/process-typed.mdx` at v26.10.7): input `name: Type`; tuple input `tuple(meta: Map, reads: Path)`; output `name: Type = value` or a bare value when there is one; values `file('p')`, `files('p')`, `tuple(a, file('p'))`, `record(k: v, ...)`. An untyped **input** is a lint warning (`missing-type`); an untyped output is not.
- **A direct migration of LEGACY_COUNT is not lint-clean.** Two typed outputs (`txt: Tuple<Map, Path> = tuple(meta, file(...))`, `versions: Path = file('versions.txt')`) lint with one warning, "Typed process should have only one output -- consider combining outputs into a record" (LA-37, `several-outputs` in `lints/typed.ts`), and run fine; the typed caller's `legacy_out.txt` is unchanged. Step 2 asks for `lint` clean (open point 1).
- One `record(txt: ..., versions: ...)` output lints clean and runs, but the caller's `legacy_out.txt` is then two lint errors; with `legacy_out.map { r -> r.txt }` it is clean and runs.
- **LA-14:** a legacy caller (`f306-legacy-callers`) of the migrated process lints and runs, with `.out.txt` (two outputs) and with `.out.map { r -> r.txt }` (record). So a process that legacy code calls can be offered the action.
- The pack has no migrator. `legacyProcessForm` (`form/read-legacy.ts`) already splits every line into qualifier, argument, options and components, and marks code rows; `legacyDeclared` gives the names. `declarationCalls`, `outputReaders` and `legacyOutReaders` (`edit/call-sites.ts`, `edit/commands/update-common.ts`) find the readers to rewrite.
- A legacy process can't share a script with typed definitions (LA-13), so the flag can be added only when the file declares no other legacy process or workflow (open point 2).
- History keeps labels, not commands (`history/labels.ts`), so a new command kind is not a stored format. Monaco ships a diff editor (`monaco.editor.createDiffEditor`): no new dependency.

## 2. Files and interfaces

**Create**
- `packages/engine/src/form/migrate.ts`:
  ```ts
  export type MigrationBlock = "input-qualifier" | "input-unnamed" | "input-options" | "output-qualifier" | "output-unnamed" | "output-options" | "when" | "code-row" | "file-mixed" | "piped-call" | "positional-read";
  export interface MigrationInput { readonly name: string; readonly qualifier: "val" | "path"; readonly type: string } // default type: "Path" for path, "" for val
  export function migrationBlock(model: ProjectModel, path: string, process: LegacyProcess, catalogue: ScriptCatalogue): { reason: MigrationBlock; message: string } | null;
  export function migrationInputs(form: LegacyProcessForm): MigrationInput[];
  /** The typed declaration text, doc comment and directives, script and stub as written. */
  export function typedProcessText(file: ScriptSourceFile, process: LegacyProcess, form: LegacyProcessForm, types: ReadonlyMap<string, string>): string;
  ```
- `packages/engine/src/edit/commands/migrate-process.ts`: `export function migrateProcess(state: EditState, command: MigrateProcess): TextPatch[]` (re-checks `migrationBlock`, parses the new text with the pack under typed flags and refuses on parse problems or an empty type, adds `nextflow.enable.types = true` before the first item after leading comments, swaps the declaration, rewrites readers per open point 1, runs the LA-13 guard).
- `apps/web/src/popup/migrate-dialog.tsx`: `export function MigrateDialog(props: { at: FormAddress; onClose(): void }): JSX.Element` (diff editor, type fields, Confirm, Cancel).
- `tools/oracle/cases/f322-migrated/` (+ `f322-legacy-callers-migrated/` per open point 3), entries in `cases.yaml`.
- `docs/adr/00NN-migrate-to-typed.md` (`Accepted (agent)`, next free number at landing; 0082 and 0083 are likely taken by F-321 and F-324).
- Tests in section 3.

**Change**
- `packages/lang-core/src/edit.ts`: `export interface MigrateProcess { readonly kind: "migrateProcess"; readonly path: string; readonly name: string; readonly types: readonly { readonly name: string; readonly type: string }[] }`, added to `EditCommand` and `EDIT_COMMAND_KINDS`.
- `packages/engine/src/edit/apply.ts`: dispatch. `packages/engine/src/history/labels.ts`: "Migrate NAME to typed".
- `packages/engine/src/service/types.ts`: `DeclarationFormResult.migration: { readonly inputs: readonly MigrationInput[] } | null` (null when blocked or not a legacy process); `EngineApi.migrationPreview(request: { at: FormAddress; types: readonly {name: string; type: string}[] }): Promise<MigrationPreview | EngineRefusal>` with `MigrationPreview { revision; legacy: string; typed: string; files: readonly { path: string; reads: number }[] }`. Read-only, in the serial queue.
- `packages/engine/src/service/service.ts`, `packages/engine/src/index.ts`, and the web worker bridge if it lists methods by name.
- `apps/web/src/popup/popup-store.ts`: `migration` from the form result; `openMigrate()`, `confirmMigrate(types)` (applies the command, closes the popup), no-op when `readOnly()`.
- `apps/web/src/popup/edit-popup.tsx` (or `legacy-process-form.tsx`): render the "Migrate to typed" button only when `migration !== null` and not read-only.
- `docs/spec/ux.md` UX-45 (drop "until then no action is shown"; state the rule), `docs/spec/language.md` LA-14 if open point 3 is accepted, `docs/adr/README.md`, `features.json`, `progress.md`.

## 3. Tests (write first; each fails on `main`)

**`packages/engine/test/form/migrate.test.ts`**
- "F-322 step 1 UX-45: LEGACY_COUNT of f306-start is available; its inputs are meta (val, \"\") and reads (path, Path)".
- "F-322 step 1 UX-45: one process per reason shows no action": `each x`, `env 'FOO'`, `stdin`, `path 'a.txt'` input (no name), deprecated `file x`, `stdout` output, `env 'X'` output, `eval('cmd')` output, `path 'a', topic: t`, `path 'a', emit: a, optional: true`, two outputs one without `emit:`, a `when:` section, a code row (closure argument); for each, `migrationBlock` returns the expected reason.
- "F-322 step 1": a sole unnamed `path 'a.txt'` output is available.
- Gaps (only if open points 2, 4 are accepted as recommended): "F-322 LA-13: a file with a second legacy process is blocked (`file-mixed`)"; "F-322: `path(x, stageAs: 'y')` input is blocked (`input-options`)".
- "F-322 LA-14": a process called by a legacy workflow is available (open point 3); one whose legacy caller reads `.out[0]` is blocked (`positional-read`); a pipe-fed call is blocked (`piped-call`).

**`packages/engine/test/edit/migrate-process.test.ts`**
- "F-322 step 2 UX-45": the command adds the flag, the process parses as typed, the doc comment, directives, script and stub keep their bytes; it is one `TextPatch` set (one undo step through `history`).
- "F-322 step 2": an empty type refuses with a field-like message naming the input; text that doesn't parse as typed refuses.
- "F-322 step 3 UX-45 ADR-0007": the property harness still finds no edit other than `migrateProcess` that sets `typed` or adds the flag (extend `properties.test.ts`).

**`packages/engine/test/edit/oracle-goldens.test.ts`**
- "F-322 step 2 LA-14: f306-start plus MigrateProcess(LEGACY_COUNT, meta Map, reads Path) equals oracle case f322-migrated byte for byte".
- (open point 3) "F-322 LA-14: f306-legacy-callers plus the same command equals f322-legacy-callers-migrated".

**`packages/engine/test/service/migration.test.ts`**
- "F-322 step 2 AR-30": `migrationPreview` changes no revision, file or history; `typed` equals the declaration in the golden; `files` names `main.nf`.
- "F-322 step 1": `declarationForm` gives `migration: null` for a typed process, a workflow and every blocked fixture.

**`apps/web/test/migrate-dialog.test.tsx`** and **`popup-store.test.ts`**
- "F-322 step 1 UX-45": no button when `migration` is null; "F-322 step 3 F-703": no button in read-only mode.
- "F-322 step 3 UX-45": Cancel sends no command; Confirm is disabled while a type is empty; Confirm sends one `migrateProcess`.

**`e2e/popup-migrate.spec.ts`** (`pnpm test:e2e -- --grep F-322`)
- "F-322 step 2 UX-45": open f306-start, LEGACY_COUNT's popup, Migrate to typed, the diff shows both texts, set meta to `Map`, Confirm: stored files equal `f322-migrated`, problems have no error or warning from the module, one Ctrl+Z restores the f306-start bytes.
- "F-322 step 3 UX-45": Cancel leaves the stored files and history status as they were; after the F-306 step 2 edits no file gained the flag; in read-only mode the button is not rendered.
- "F-322 QA-30": no CSP violation or console error.

## 4. Tasks (one builder run each)

1. Oracle cases `f322-migrated` (and `f322-legacy-callers-migrated`) from section 5. Check: `pnpm oracle` (cases `f322-*` pass, lint clean).
2. `form/migrate.ts`: `migrationBlock`, `migrationInputs`, `typedProcessText`, `migrate.test.ts`. Check: `pnpm --filter @nf-builder/engine test -- migrate`.
3. `MigrateProcess` command type, `migrate-process.ts`, dispatch, label, `migrate-process.test.ts`, golden(s), property-harness line. Check: `pnpm --filter @nf-builder/engine test -- "migrate|oracle-goldens|properties"` and `pnpm test:corpus`.
4. `DeclarationFormResult.migration`, `migrationPreview`, exports, worker bridge, `service/migration.test.ts`. Check: `pnpm --filter @nf-builder/engine test -- service/migration` and `pnpm check`.
5. `migrate-dialog.tsx`, store actions, the button; web tests. Check: `pnpm --filter @nf-builder/web test`.
6. `e2e/popup-migrate.spec.ts`. Check: `pnpm test:e2e -- --grep F-322` (with `PW_CHROMIUM_EXECUTABLE` set).
7. ADR, UX-45 (and LA-14), README, `features.json`, `progress.md`. Check: `pnpm check`.

## 5. Oracle cases (syntax checked with the pinned 26.10.7)

Both start from the f306 trees; `run.output` as `f306-start`. With open point 1 answer (a):

`tools/oracle/cases/f322-migrated/modules/local/legacy_count/main.nf` (header comment kept as the golden writes it, then):
```nextflow
nextflow.enable.types = true

process LEGACY_COUNT {
    tag "${meta.id}"

    input:
    tuple(meta: Map, reads: Path)

    output:
    record(
        txt: tuple(meta, file("${meta.id}.count.txt")),
        versions: file('versions.txt')
    )

    script: ... stub: ... (unchanged)
}
```
`main.nf`: f306-start with `legacy_out.map { r -> r.txt }.view { ... }` and `legacy_out.map { r -> r.versions }.view { ... }`. Checked: `lint` clean, `run -stub` ok (prints `txt: [[id:s1], ...s1.count.txt]` and `versions: ...`).

`f322-legacy-callers-migrated`: same module; `main.nf` of f306-legacy-callers with `LEGACY_COUNT.out.map { r -> r.txt }` and `.versions`. Checked: lint clean, stub run ok.

With answer (b) instead: two outputs `txt: Tuple<Map, Path> = tuple(meta, file("${meta.id}.count.txt"))` and `versions: Path = file('versions.txt')`, callers unchanged; checked: lint ok with the one LA-37 warning (so `lint: {expect: ok}`, not `clean`), run ok.

`cases.yaml` entries: `spec: [F-322, UX-45, LA-14, ADR-NNNN]`, `sources: docs/process-typed.mdx@v26.10.7` (tuple input, outputs, record output), `lint: {expect: ok, clean: true}`, `run: {expect: ok, output: ["txt: ", "s1.count.txt", "versions: "]}`.

## 6. Open points (none decided here)

1. **Step 2 can't be lint-clean with LEGACY_COUNT's two outputs as two typed outputs** (LA-37 warning). (a) Migrate two or more `emit:` outputs into one `record(...)` output and rewrite readers: typed `x.e` to `x.map { r -> r.e }`, legacy `P.out.e` to `P.out.map { r -> r.e }`; block on positional `.out[i]` reads. (b) Keep one typed output per `emit:`, callers unchanged, and weaken step 2 to "lint with only the several-outputs warning" (needs an ADR and `scope-change`). **Recommend (a):** it meets the step as written and follows the vendored skill ("every process should output a single wide record"); the diff dialog lists the caller files.
2. **Mixed files (LA-13).** The rule in step 1 is per line; a process sharing a script with another legacy process or workflow can't gain the flag. **Recommend:** block with `file-mixed` ("Move it to its own file first"); moving it is out of scope.
3. **LA-14: a process that legacy code calls.** Checked to lint and run in both shapes. **Recommend:** offer it, with oracle case `f322-legacy-callers-migrated`; block only for `.out[i]` reads and pipe-fed calls.
4. **Options the step doesn't name.** Input `stageAs:`/`arity:` (typed: a `stage:` directive) and output options other than `emit:` (`arity:`, `maxDepth:`, ...). **Recommend:** not available (`input-options`, `output-options`), keeping the first rule narrow; `emit:` alone is allowed.
5. **Types.** Inputs need a type (else `missing-type`); outputs may go without. **Recommend:** the dialog has one field per declared input name, `path` defaulting to `Path` (user may write `List<Path>`), `val` empty and required; outputs are written without types; `path 'glob'` outputs map to `file(...)`, never `files(...)` (the user changes it in Code).
6. **LA-35 suggestion.** The note says "offer it where step 1's rule holds". **Recommend:** keep the lint message as is and add no quick fix in F-322; the action lives in the popup.
7. **New command kind and API method** (amend ADR 0043's list, ADR 0081's F-322 line): one ADR `Accepted (agent)`. Not a stored format (history keeps labels).
8. **Copy:** button "Migrate to typed", dialog title "Migrate NAME to typed", buttons "Confirm" and "Cancel", undo label "Migrate NAME to typed", block messages per reason in British English, sentence case.

## Settled (orchestrator, 2026-11-29)

All recommendations are accepted:
- **Open point 1:** option (a), one `record(...)` output with the readers rewritten, so step 2's clean lint holds as written.
- **LA-14:** legacy callers are allowed, with the second oracle case `f322-legacy-callers-migrated`.
- **Blocked for:** mixed legacy files (LA-13), input `stageAs:`/`arity:`, and output options other than `emit:`.
- **Types:** one per input (`path` → `Path`); outputs untyped.
- **LA-35:** no quick fix.
- **Records:** one ADR `Accepted (agent)` at the next free number at landing.

Start after F-305 merges.
