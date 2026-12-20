# Plan: F-414 include a typed pipeline from GitHub (IO-23, ADR 0128)

Written by the planner on 2026-12-20 from `claude/keen-cannon-vzz4li` at `c5a5151`. Revised the same day for two maintainer additions: params of the nested pipeline come from the command line, and the GitHub route gets a config wizard.

Maintainer request: pass a GitHub repository name and import it as a building block. Maintainer answer: **typed only**.

## Settled by the main session (2026-12-20)

1. Binary files are kept, up to 10 MB each. This amends ADR 0089's "Adds to an open project keep skipping binary files" for this route only.
2. `owner/repo@ref` goes into the shared `parseRepoInput` (IO-10, both GitHub routes). A ref typed in the ref field wins.
3. The folder is `pipelines/<repo>/`:
   - case is kept;
   - characters other than `[A-Za-z0-9_-]` become `_`;
   - `_2`, `_3` are added when taken, compared without regard to case;
   - a second import is not refused.
4. ~~No `includeConfig`~~. **Superseded:** the config step's ticked files are included (4.13 to 4.16).
5. Nothing records where the folder came from, so no stored format changes.
6. The ignore list isn't editable here: it is `DEFAULT_IGNORE` plus `/.nf-builder/`. A limit breach refuses before any download.
7. Listing failures and refusals stay in the dialog, which stays open. Success closes it and shows a toast.
8. `includeCandidates` with `kind: "pipeline"` returns `[]` instead of refusing, so the dialog opens on GitHub. This amends ADR 0076.
9. One new `@visual` shot of the dialog's GitHub route, now both steps. Baselines come from CI (ADR 0021).
10. The PR needs the `scope-change` label.
11. **New:** nested params come from the command line on **both** Include pipeline routes (4.12). This amends ADR 0076.
12. **New:** the GitHub route has two steps, with a config wizard (4.13 to 4.16). The local route gets no config step in v1.

13. **Settled after the revision (main session, 2026-12-20):** 4.17 keep ADR 0076's `record(...)` call for named-workflow targets, toast says to include in the entry workflow for command-line params; 4.18 name the call's input port `params`; 4.19 leave `tests/` paths out of the list and the early download (still copied); 4.20 if schema-sync (ADR 0092) flags the record-typed param, the import writes a `type: object` entry for it into an existing `nextflow_schema.json` with the same group (no new file); 4.21 selector match counts through included pipelines are a follow-up, not v1; 4.14 `includeConfig` lines are appended at the end of the root config.

## 0. Facts the plan rests on

### Nextflow 26.10.7, verified with lint and `run -stub`
Scratch trees are in `/tmp/claude-0/s/947169652310/scratchpad/` and `r2/`; the oracle cases below repeat them.
- **Typing.** `include { workflow as NAME }` needs `nextflow.enable.types = true` in both scripts, with the two compile errors quoted before.
- **Paths.** `projectDir` is the caller's root, and `moduleDir` is the included script's folder.
- **The include and call the import writes** (r2/b1):
  ```nextflow
  include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'
  params {
      greetings: GreetingsParams
  }
  workflow {
      main:
      GREETINGS(params.greetings)
  }
  ```
- **What `greetings: GreetingsParams` does.**
  - It needs no default: an empty record is passed and the nested defaults apply.
  - Values reach the nested pipeline from `--greetings.names x`, from `-params-file` JSON or YAML `{"greetings": {...}}`, and from config `params { greetings { names = '...' } }`. The command line wins over config.
- **A required nested param that isn't supplied** lints clean. It fails at run time at the call: "Parameter `names` of pipeline `GREETINGS` is required but no value was provided".
- **Single fields.** `params.greetings + record(names: ...)` lints and runs, and the record wins.
- **A nested pipeline with no params block.** `params as X` is an error ("Included name 'params' is not defined in module …"), so the include is `include { workflow as X }` and the call is `X()`. An empty `params {}` block is fine.
- **Naming.**
  - A type alias must start upper-case (`CapitalizedIdentifier`, ScriptParser.g4:806).
  - The command line uses the param name exactly (`--nf_greet.x`), with no kebab or camel conversion.
  - A duplicate param, a type alias equal to an existing include or record, or a clashing workflow alias is an error.
- **Config included from the caller's root `nextflow.config`** with `includeConfig 'pipelines/greetings/conf/base.config'`:
  - process selectors apply to the nested processes, and a relative `includeConfig` inside resolves next to the included file;
  - selectors match the full name with the alias prefix, `GREETINGS:NFCORE_GREETINGS:GREET_ALL:GREET`;
  - `GREET`, `.*:GREET`, `GREETINGS:.*` and the full name with the prefix match;
  - `NFCORE_GREETINGS:GREET_ALL:GREET`, `GREET_ALL:GREET` and `NFCORE_GREETINGS:.*` silently don't.
- **Config closures read the caller's params.** With `params.outdir` undeclared in the caller, Nextflow warns that it is undefined, publishes to `./null/...` and rejects `--outdir`. Declared (`outdir: String = 'results'`), it works.
- **Including the nested root `nextflow.config`** gives no lint error, but:
  - its `manifest` replaces the caller's;
  - its `params.outdir = …` silently overrides the caller's typed default;
  - its config params don't reach the nested pipeline;
  - profiles merge;
  - `plugins {}` downloads plugins, which fails offline.
- **Linting configs.** `nextflow lint .`, which the oracle runs, lints every `.config`, and a missing included file is an error.

### Our code
- **The include syntax is already supported.**
  - Parser, AST and printer: `packages/lang-2610/test/ast/fixtures/include-pipeline.nf` and `test/printer/formatted-ast/include-pipeline.nf`. The formatter keeps a one-line include on one line (`script-formatter.ts:176-205`).
  - Model: `includable.ts` gives `params` the slot `params` with `pipeline: true`, so `include { params as X }` binds to the ParamsBlock. Oracle case `f105-includes-resolve` already uses it.
  - Pack lints: `include-alias` and `pipeline-include-types` fixtures.
  - Undefined-name lint: an include of non-method kind goes to `rootVars`, which is never reported (`lints/undefined.ts:126-143`).
  - `UpdateInclude` accepts a `pipeline` entry and requires its alias (`update-include.ts:212`). `referenceEdits` renames `TypeRef`s too, so renaming the alias in the include form also renames `greetings: GreetingsParams`.
- **`UpdateParams`** accepts the type `GreetingsParams` (`TYPE_TEXT`) with `value: null`. It creates the block when it is missing, but only in a script with the entry workflow (`params-outputs.ts:194-206`). It refuses legacy `params.x =` scripts.
- **Projection.** A pipeline call whose argument isn't `record(...)` gets positional ports, so `GREETINGS(params.greetings)` shows one port `$1`, fed from the params node's `greetings` port (`projection/project.ts:1017-1050`).
- **No edit command adds an `includeConfig` statement.** The config AST has `ConfigInclude`, the printer prints it (`config-formatter.ts:111`), and `insertStatement` exists (`edit/config/splice.ts:203`).
- **`params-follow.ts`**: `pipelineConfigs` follows the root config's static includes; `isParamsRead` and the `params {}` and `params.x =` visitors can be reused for the config scan. Once a pipeline config is included, renaming a caller param rewrites its reads there too (FI-11), which is right because those configs read the caller's params.
- The rest is unchanged from before:
  - the registry insert precedent;
  - `insertRegistryModule`'s `vendored` exemption;
  - binary `TextPatch` creates;
  - `HISTORY_LIMITS`;
  - `AddInclude.checkPipeline`;
  - `pipelineAlias`, `pipelineArguments` and `freshPaletteName` (`palette-add.ts:187-221`, `:556-593`);
  - ADR 0057's worker-side decoding;
  - `parseRepoInput`, `manifestName`;
  - the `EDIT_COMMAND_KINDS` property harness.

## 1. Files

### lang-core (`packages/lang-core/src/edit.ts`)

```ts
/** One file of an imported folder: text, or bytes for a binary file (F-414, ADR 0128). */
export type ImportedFolderFile =
  | { readonly path: string; readonly text: string; readonly bytes?: undefined }
  | { readonly path: string; readonly text?: undefined; readonly bytes: Uint8Array };

/** Create every file of an imported folder at once (F-414, IO-23, ADR 0128); exempt from AR-24 and LA-13; the inverse deletes them. */
export interface ImportFolder {
  readonly kind: "importFolder";
  readonly folder: string;
  readonly files: readonly ImportedFolderFile[];
}

/**
 * Append `includeConfig '<source>'` to the config file `path` as a top-level statement, after the last one (F-414, AR-21,
 * ADR 0128). `source` is relative to `path`'s folder and must name a config file of the project. Refused when `path`
 * already includes that file.
 */
export interface AddIncludeConfig {
  readonly kind: "addIncludeConfig";
  readonly path: string;
  readonly source: string;
}
```

`AddInclude` gains one optional field:
```ts
  /** With `name: "workflow"`: also include the pipeline's params block under this alias (F-414, ADR 0128). */
  readonly paramsAlias?: string;
```
- Add `ImportFolder` and `AddIncludeConfig` to the union, and append `"importFolder"` and `"addIncludeConfig"` to `EDIT_COMMAND_KINDS`.
- Export the new types from `index.ts`.

### Engine (`packages/engine`)

- **New `src/edit/commands/import-folder.ts`**: unchanged from before. It refuses no files, `newFolderProblem`, a joined path failing `newPathProblem`, duplicate or managed paths, and a registry module folder. It returns one `create` patch per file.
- **New `src/edit/commands/add-include-config.ts`**: `export function addIncludeConfig(state: EditState, command: AddIncludeConfig): TextPatch[]`.
  - It uses `configFile(state, path)`.
  - It refuses a source that isn't a plain relative path (no quotes, `$`, `://` or a leading `/`), a source that doesn't resolve to a config file in the model (resolved as `file-model.ts` resolves config includes), and a file that already includes that target.
  - It inserts with `insertStatement(file, printer, configInclude(source), append(null, []))`.
  - New node builder `configInclude(source: string): ConfigInclude` in `src/edit/config/nodes.ts`.
- **`src/edit/commands/add-include.ts`**: when `paramsAlias` is set:
  - refuse unless `name === "workflow"`;
  - refuse unless `paramsAlias` matches `/^[A-Z][A-Za-z0-9_]*$/` (CapitalizedIdentifier): "A params type starts with a capital letter.";
  - refuse unless the source declares a params block (its `declarations.get("params")?.pipeline`);
  - refuse when the caller already binds it.

  It writes one include, `includeOf` with two entries, params first: `include { params as P ; workflow as W } from '…'`. `includeOf` in `src/edit/nodes.ts` gains an optional entry list.
- **`src/edit/apply.ts`**:
  - `case "importFolder"` and `case "addIncludeConfig"`;
  - `importFolder` creates are added to the `vendored` set.
- **`src/history/labels.ts`**: labels "Import <folder>" and "Include config <source>".
- **New `src/pipeline-call.ts`**: the call of an included pipeline, shared by both routes. It moves `pipelineAlias` and `pipelineArguments` here and exports them.
  ```ts
  export interface PipelineNames {
    /** GREETINGS, GREETINGS_2: the upper-cased folder or file stem. */
    readonly workflow: string;
    /** greetings, greetings_2: null when the pipeline has no params block or the call isn't in the entry workflow. */
    readonly param: string | null;
    /** GreetingsParams, Greetings2Params: PascalCase of `param` + "Params"; null with `param`. */
    readonly type: string | null;
  }
  /** Picks the three names together: the smallest suffix (none, _2, _3, …) free for all three among the caller's params, bindings (includes, processes, workflows, agents, functions, records, enums) and the pack's built-in names. */
  export function pipelineNames(state: EditState, caller: WorkflowTarget, stem: string, hasParams: boolean, taken?: ReadonlySet<string>): PipelineNames;
  /** The nested params block as rows: name, type text, default text or null, required. */
  export function nestedParams(source: ScriptSourceFile): readonly NestedParam[];
  export interface NestedParam { readonly name: string; readonly type: string; readonly value: string | null; readonly required: boolean }
  /**
   * `[AddInclude (paramsAlias when names.type), UpdateParams (existing rows + `param: Type` + `extra`) when a row is added,
   * AddCall(NAME, `params.<param>` | undefined | ADR 0076 record when not the entry workflow)]`, and the summary sentence.
   */
  export function pipelineCallCommands(state: EditState, request: {
    readonly target: WorkflowTarget;
    readonly source: string;        // include source, relative to the caller
    readonly entry: ScriptSourceFile;
    readonly names: PipelineNames;
    readonly extra?: readonly ParamRow[]; // params declared for included configs (4.15)
  }): { commands: EditCommand[]; summary: string };
  ```
  - The param stem is the folder or file stem lower-cased, with characters outside `[a-z0-9_]` replaced by `_`, and `_` prefixed when it starts with a digit.
  - The type alias is the stem split on `_`, each part capitalised, joined, plus `Params`: `greetings_2` gives `Greetings2Params`, `nf_greet` gives `NfGreetParams`.
  - `taken` is for names the config declarations add, so the folder param can't collide with them.
  - When the target is a named workflow, `param` and `type` are null and the ADR 0076 `record(...)` call is kept (point 4.17, to settle).
- **`src/palette-add.ts`**:
  - the `include-pipeline` branch uses `pipelineNames` and `pipelineCallCommands`, so it emits `[addInclude, updateParams?, addCall]`;
  - its summary drops "Fill in x on the call." for the command-line wording (4.12);
  - `includeCandidates` with `kind: "pipeline"` returns `[]` when empty.
- **`src/projection/project.ts`** `#callNode`: a modelled pipeline call with exactly one argument that isn't `record(...)` gets one input port with id and label `params` instead of `$1` (point 4.18, to settle). Positional calls of other callees are unchanged.
- **New `src/pipeline-import.ts`**, exported from `src/index.ts`:
  ```ts
  export interface PipelineEntryRequest { readonly paths: readonly string[]; readonly files: readonly ProjectFile[] }
  export type PipelineEntryResult =
    | { readonly kind: "entry"; readonly path: string }
    | { readonly kind: "needs"; readonly path: string };
  export function pipelineEntry(state: Pick<EditState, "parser">, request: PipelineEntryRequest): PipelineEntryResult; // unchanged
  export function manifestMainScript(state: Pick<EditState, "parser">, configText: string): string | null;     // unchanged
  export function pipelineFolder(model: ProjectModel, repoName: string): string;                               // unchanged

  /** The config files the review lists: every `*.config` in `paths`, minus those under a `tests/` folder (4.19). */
  export function reviewedConfigs(paths: readonly string[]): readonly string[];

  export interface PipelineReviewRequest {
    readonly target: WorkflowTarget;
    readonly name: string;                  // repository name
    readonly paths: readonly string[];      // every path the import writes, repository-relative
    readonly files: readonly ProjectFile[]; // the entry script, the root nextflow.config, every reviewed config
  }
  export interface ConfigChoice {
    readonly path: string;                  // repository-relative
    readonly ticked: boolean;               // the default
    readonly warnings: readonly string[];   // 4.13 and 4.16 wording
  }
  export interface ConfigParamRead {
    readonly name: string;
    /** The reviewed configs that read `params.<name>`. */
    readonly configs: readonly string[];
    /** declare: offered as a ticked checkbox; nested: a pipeline param, warn; declared: the caller has it, nothing to do. */
    readonly kind: "declare" | "nested" | "declared";
    /** For `declare`: the row it adds (4.15). */
    readonly row: ParamRow | null;
  }
  export interface PipelineReview {
    readonly entry: string;                 // repository-relative
    readonly folder: string;
    readonly names: PipelineNames;
    readonly params: readonly NestedParam[];
    readonly configs: readonly ConfigChoice[];
    readonly reads: readonly ConfigParamRead[];
  }
  /** Throws EditRefusal like pipelineEntry, and for a legacy caller; changes nothing. */
  export function pipelineReview(state: EditState, request: PipelineReviewRequest): PipelineReview;

  export interface PipelineChoices {
    readonly configs: readonly string[];    // ticked, repository-relative; each must be among the review's configs
    readonly declare: readonly string[];    // param names; each must be a `declare` read of a ticked config
  }
  export interface ImportPipelineRequest {
    readonly target: WorkflowTarget;
    readonly name: string;
    readonly label: string;                 // owner/name, for the summary
    readonly files: readonly ProjectFile[]; // every file, repository-relative
    readonly choices: PipelineChoices;
  }
  export interface ImportPipelinePlan extends PaletteAddPlan {
    readonly folder: string;
    readonly entry: string;
    readonly files: number;
    readonly binary: number;
    readonly configs: readonly string[];    // project paths included
    readonly declared: readonly string[];
  }
  /**
   * Commands: [importFolder, ...pipelineCallCommands (AddInclude, UpdateParams with the folder param and the declared
   * rows, AddCall), createFile nextflow.config when missing and a config is ticked, addIncludeConfig per ticked config
   * in path order]. Recomputes the review and refuses choices it doesn't offer.
   */
  export function importPipelinePlan(state: EditState, request: ImportPipelineRequest): ImportPipelinePlan;
  ```
  The config scan runs per reviewed config, parsed with `createSourceFile`:
  - **`processOnly`**: every top-level statement is a `ConfigBlock` named `process` or a `ConfigAssign` whose path starts with `process`.
  - **Flags**: a `plugins` (`ConfigApplyBlock`), `manifest` or `profiles` block or assignment, and any `ConfigInclude` whose source isn't a plain relative string literal.
  - **Reads**: `params.<name>` property reads anywhere (`isParamsRead` from `params-follow.ts`, exported). Assignments under `params {}` and `params.x =` don't count.
  - **Defaults for declarations**: the root `nextflow.config`'s literal `params.<name> = v` or `params { name = v }`. A string literal gives `String = '<as written>'`, an integer `Integer = n`, a decimal `Float = n`, a boolean `Boolean = b`; `null`, anything else, or no value gives `<name>: String?`.
  - **Selectors**: `withName` patterns that start with a named workflow of the entry script, not preceded by `.*:` or the alias prefix.
- **`src/service/types.ts` and `service.ts`**: these amend ADR 0043's API list. All are `guarded`.
  ```ts
  pipelineEntry(request: PipelineEntryRequest): Promise<PipelineEntryResult | EngineRefusal>;
  pipelineReview(request: PipelineReviewRequest): Promise<({ revision: number } & PipelineReview) | EngineRefusal>;
  importPipelinePlan(request: ImportPipelineRequest): Promise<({ revision: number } & ImportPipelinePlan) | EngineRefusal>;
  ```

### Sources (`packages/sources/src/github/repo.ts`)

`parseRepoInput` accepts a trailing `@<ref>`; unchanged from before.

### Web, worker side (`apps/web/src/workspace/`)

- `decode-downloads.ts` is extracted from `importProject`; unchanged from before.
- New `WorkspaceApi` methods. Each decodes, then calls the engine.
  ```ts
  pipelineEntry(request: { paths: readonly string[]; files: readonly ImportFile[] }): Promise<PipelineEntryResult | EngineRefusal>;
  pipelineReview(request: { target: WorkflowTarget; name: string; paths: readonly string[]; files: readonly ImportFile[] }): Promise<({ revision: number } & PipelineReview) | EngineRefusal>;
  importPipelinePlan(request: { target: WorkflowTarget; name: string; label: string; files: readonly ImportFile[]; choices: PipelineChoices }): Promise<({ revision: number } & ImportPipelinePlan) | EngineRefusal>;
  ```
- `engine/engine-client.ts`: `pipelineEntry` and `pipelineReview` copy their buffers, because the files are reused for the plan. `importPipelinePlan` transfers them.

### Web, page side

- **`apps/web/src/import/pipeline-import.ts`**: the downloads are in three phases.
  ```ts
  export const PIPELINE_IGNORE: string;
  export interface ListedPipeline { readonly review: Review; readonly plan: ImportPlan }
  export function listPipeline(client: GithubClient, req: ReviewRequest, signal?: AbortSignal): Promise<ListedPipeline>;
  export class PipelineImportError extends Error {}
  /** Phase 1: nextflow.config and main.nf (those listed), `check`, a `needs` path once; refused → stop. */
  export function fetchEntry(client: GithubClient, listed: ListedPipeline,
    check: (paths: readonly string[], files: readonly DownloadedFile[]) => Promise<PipelineEntryResult | EngineRefusal>,
    o: DownloadOptions): Promise<{ readonly entry: string; readonly files: readonly DownloadedFile[] } | { readonly refused: string }>;
  /** Phase 2: the reviewed configs not downloaded yet (`reviewedConfigs`). */
  export function fetchConfigs(client: GithubClient, listed: ListedPipeline, have: readonly DownloadedFile[], o: DownloadOptions): Promise<readonly DownloadedFile[]>;
  /** Phase 3, after Include pipeline: everything else. Each file is downloaded once over the three phases. */
  export function fetchRest(client: GithubClient, listed: ListedPipeline, have: readonly DownloadedFile[], o: DownloadOptions): Promise<readonly DownloadedFile[]>;
  ```
- **`apps/web/src/palette/use-github-pipeline.ts`**: the state hook.
  - It holds the repository and ref text.
  - Its state is `idle | checking{slug} | reviewing{listed, files, review, ticked: Set<string>, declare: Set<string>} | downloading{done,total} | failed{ImportErrorView, repo} | refused{message}`.
  - `review()` runs `listPipeline`, `fetchEntry` (with `workspace.pipelineEntry`), `fetchConfigs` and `workspace.pipelineReview`, then sets the default ticks from the review.
  - `toggleConfig(path)` and `toggleDeclare(name)` work on the sets. The declare checkboxes shown are the `declare` reads whose `configs` intersect the ticked configs, ticked by default.
  - `include()` runs `fetchRest`, then `canvasStore.includeGithubPipeline({..., choices})`.
  - `back()` returns to step 1 and keeps the downloads for the same repository and ref.
  - It aborts on unmount or close, and resets on a change of identity.
- **`canvas/canvas-store.ts`**: as before, plus `choices: PipelineChoices`.
  ```ts
  includeGithubPipeline(request: { tab: string; at: Point | null; repo: RepoRef; files: readonly DownloadedFile[]; choices: PipelineChoices }, session?: number): Promise<PaletteAddOutcome>;
  ```
- **`palette/include-picker-store.ts`**: candidates may be empty for a pipeline.
- **`palette/include-dialog.tsx`**, pipeline kind:
  - `Segmented aria-label="Include from"` with This project and GitHub.
  - This project is unchanged: one step, with no config step (4.16).
  - **GitHub step 1**: the Repository and "Branch, tag or commit" fields, the account line and Sign in to GitHub…, a status line, the error note, and a primary button "Review".
  - **GitHub step 2**, "Review", in the same dialog, at size `dialog-lg` if `DESIGN.md` allows:
    1. A summary line: "pipelines/greetings · called GREETINGS · 12 files".
    2. **"Params"**: a compact table of the nested params (name, type, default or "Required"). Under it: "Set them from the command line with --greetings.<name>, in a params file under greetings, or in this project's config." With no params block: "This pipeline takes no params."
    3. **"Config files"** fieldset: one checkbox per reviewed config, labelled with its repository path. Each warning is a muted line under the checkbox, tied to it with `aria-describedby`.
    4. **"Params the config files read"** fieldset, shown only when there is something in it:
       - "Declare outdir in this project's params (String = 'results')" checkboxes;
       - for nested params: the warning "conf/x.config reads params.names from this project, not the pipeline's default."
    5. Footer: Back, Cancel, and the primary Include pipeline.
  - Success closes the dialog, reveals the folder and shows the toast.
- **`palette/use-palette-add.ts`**: no change.

### Oracle and fixtures

- **`tools/oracle/cases/f414-pipeline-repo/`**: r2/b1's `pipelines/greetings` tree.
  - `main.nf`: typed, a params block (`names: String = 'a,b'`, `greeting: String = 'hello'`), `NFCORE_GREETINGS`, an entry workflow with `publish:`, an `output {}` block.
  - `workflows/greet_all/main.nf` and `modules/local/greet/main.nf`, with a stub and `ext.args`.
  - `nextflow.config`: `params { outdir = 'results' }`, `includeConfig 'conf/base.config'`, a manifest.
  - `conf/base.config`: process-only `withName: 'GREET' { cpus = 3 }`. It is pre-ticked.
  - `conf/modules.config`: process-only, pre-ticked:
    ```groovy
    process {
        withName: '.*:GREET' {
            ext.args = 'MATCHED'
            publishDir = [path: { "${params.outdir}/greet" }, mode: 'copy']
        }
    }
    ```
  - `conf/test.config`: `params { names = 'x,y' }`. It is unticked with the test warning.
  - `README.md`.

  It lints and runs on its own: its own `params.outdir` comes from its `nextflow.config`.
- **`tools/oracle/cases/f414-import-pipeline/`**: written by the golden test with the default choices. It is the blank template plus:
  - `pipelines/greetings/**`;
  - in `main.nf`: `include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'`, a params block with `greetings: GreetingsParams` and `outdir: String = 'results'`, and the call `GREETINGS(params.greetings)`;
  - in `nextflow.config`: `includeConfig 'pipelines/greetings/conf/base.config'` and `includeConfig 'pipelines/greetings/conf/modules.config'`.
- **`tools/oracle/cases/f414-cli-params/`**, hand-written from r2/a1_1: the import result with `r = GREETINGS(params.greetings)` and `r.view { s -> "caller got: ${s.trim()}" }`, run with `args: [-stub, --greetings.names, 'x,y']`, output `["hello x", "hello y"]`. It shows the command line reaches the nested pipeline.
- **`tools/oracle/cases/f414-required-nested-param/`**: the nested pipeline has `names: String` with no default and nothing supplies it. Lint ok; `run: {expect: error, output: ["is required but no value was provided"]}`. It records why ADR 0076's null placeholders are gone.
- **`tools/oracle/cases/f314-include-calls/`**: the requirement change.
  - It is regenerated by its golden: `include { params as DefaultsParams ; workflow as DEFAULTS } from './pipelines/defaults/main.nf'`, `defaults: DefaultsParams` in the params block, `DEFAULTS(params.defaults)`.
  - Its `cases.yaml` "about" text is updated. Lint ok and run ok, as before.
  - `f314-palette-adds` doesn't change, because `pipelines/greet` in `f314-palette-start` has no params block; the golden confirms it.
- **`cases.yaml`**: entries for the four f414 cases. Try `lint.clean: true`; drop it only for a recorded warning.

### e2e

- **`e2e/github-mock.ts`**: `pipelineRepo()` from `f414-pipeline-repo` plus `assets/logo.png`, and `legacyPipelineRepo()`.
- **New `e2e/github-pipeline.spec.ts`**: section 2.

### Docs (main session)

ADR 0128 (section 5), the spec changes (section 6), the `features.json` entry (section 7), `progress.md`.

## 2. Tests (write first)

### Sources
- `packages/sources/test/github/repo.test.ts`: "F-414 IO-10: parseRepoInput takes owner/name@ref and github.com/owner/name@ref; a typed ref wins over @ref and /tree/<ref>; a trailing @ is invalid"

### Engine commands
- `packages/engine/test/edit/import-folder.test.ts`: the four tests from before.
- New `packages/engine/test/edit/add-include-config.test.ts`:
  - "F-414 AR-21 AR-23: AddIncludeConfig appends `includeConfig '<source>'` after the last top-level statement and undoes to the exact bytes"
  - "F-414 AR-21: AddIncludeConfig refuses a remote or interpolated source, a missing or non-config target and a target already included, and changes nothing"
- `packages/engine/test/edit/add-include.test.ts`:
  - "F-414 AR-21: AddInclude with paramsAlias writes `include { params as P ; workflow as W }` on one line, and the model binds P to the params block"
  - "F-414 AR-21: AddInclude refuses a paramsAlias without `workflow`, a lower-case paramsAlias, a source with no params block and a bound alias"

### Our support for the include and the param
New `packages/engine/test/edit/pipeline-params.test.ts`:
- "F-414 AR-03: a caller with `include { params as GreetingsParams ; workflow as GREETINGS }` and `greetings: GreetingsParams` has no diagnostics (model, undefined-name lint, pack lints)"
- "F-414 F-305: the params form reads `greetings: GreetingsParams` with no default and UpdateParams writes it back unchanged"
- "F-414 F-323: the include form lists both entries; renaming GreetingsParams in it renames the param's type and refuses a lower-case alias"
- "F-414 UX-23: the params node shows a greetings port wired to the GREETINGS call's params port" (projection)

### `packages/engine/test/pipeline-call.test.ts` (new)
- "F-414 UX-15: pipelineNames gives GREETINGS, greetings and GreetingsParams, and moves all three to _2 together when any is taken by a param, include, process, workflow, function, record or enum"
- "F-414 UX-15: the param stem is lower snake (nf-greet becomes nf_greet, 1kg becomes _1kg) and the type alias PascalCase plus Params (NfGreetParams)"
- "F-414 IO-23 ADR-0076: pipelineCallCommands writes the params include, a `<param>: <Type>` row (creating the params block when missing) and `NAME(params.<param>)`; with no params block it writes `include { workflow as NAME }` and `NAME()` with no row"
- "F-414 ADR-0076: in a named workflow the call keeps the record form and the summary says to include it in the entry workflow" (pending point 4.17)

### `packages/engine/test/service/palette-add.test.ts` (requirement change)
- **Replace** "F-314 UX-12: Include pipeline calls a pipeline with no params as NAME(), and otherwise with a record" with "F-314 F-414 UX-12 ADR-0128: Include pipeline calls a pipeline with no params as NAME(), and otherwise passes params.<name> declared as an included params type". It asserts the full command lists:
  - plain: `[addInclude {name: workflow, alias: PLAIN}, addCall {callee: PLAIN}]` with no `arguments`;
  - greet: `[addInclude {paramsAlias: GreetParams, alias: GREET}, updateParams {params: [..., {origin: null, name: greet, type: GreetParams, value: null}]}, addCall {arguments: params.greet}]`, with summary `--greet.name` and "requires name";
  - defaults: the same shape, with summary `--defaults.name`.

  This is at least as strict as before: exact commands for all three, and the summary checked for both param cases.
- New "F-414 UX-12 ADR-0076: includeCandidates for a pipeline lists nothing instead of refusing when no script qualifies, and still refuses a legacy caller".

### `packages/engine/test/pipeline-import.test.ts`
- Kept: the two `pipelineEntry` tests, the `pipelineFolder` test, the legacy-caller refusal, and the "undo to exact bytes" test (now over the full command list).
- "F-414 IO-23: reviewedConfigs lists every .config except under tests/"
- "F-414 IO-23: pipelineReview pre-ticks conf/ files with only process blocks, and leaves unticked, each with its warning, the root nextflow.config, conf/test*.config and igenomes*, and any file with plugins, manifest, profiles or a remote includeConfig"
- "F-414 IO-23: pipelineReview lists params.<name> reads of each config: declare with type and default from the root nextflow.config literal (String, Integer, Float, Boolean, else String?), nested for a pipeline param, declared when the caller has it"
- "F-414 IO-23: pipelineReview warns about a withName selector that starts with a named workflow of the pipeline, not one with .*: or the alias prefix"
- "F-414 IO-23: pipelineReview returns the folder, the three names and the nested params (required ones marked)"
- "F-414 IO-23 UX-15: importPipelinePlan with the default choices emits importFolder, AddInclude with paramsAlias, UpdateParams with greetings and outdir, AddCall params.greetings, and one AddIncludeConfig per ticked file in path order, creating nextflow.config when missing"
- "F-414 IO-23: importPipelinePlan refuses a config or declaration the review didn't offer"
- "F-414 UX-15: the summary names the repository, folder, file count, the command-line hint, the configs included and the params declared"

### Other engine tests
- `packages/engine/test/edit/oracle-goldens.test.ts`:
  - "F-414 step 7: importing tools/oracle/cases/f414-pipeline-repo into the blank template with the default choices produces tools/oracle/cases/f414-import-pipeline byte for byte"
  - the existing "f314-include-start -> f314-include-calls" golden is unchanged in code; its expected tree is regenerated, a requirement change.
- `packages/engine/test/edit/harness.ts`: generators for `importFolder` and `addIncludeConfig` (an existing `.config` in the start tree, or one the sequence created).

### Web unit tests
- `apps/web/test/pipeline-import.test.ts`:
  - "F-414 IO-23: fetchEntry downloads nextflow.config and main.nf first and the mainScript when asked; fetchConfigs the other reviewed configs; fetchRest the rest; each file once"
  - "F-414 IO-23: a refusal after fetchEntry downloads nothing more"
  - "F-414 IO-12: listPipeline refuses over-limit or empty plans before any download and skips .nf-builder/"
- `apps/web/test/workspace.test.ts`:
  - "F-414 IO-12: pipelineReview and importPipelinePlan decode text, keep binary files as bytes, refuse over-limit and unsafe files"
  - the existing F-401 tests stay green.
- `apps/web/test/canvas-store.test.ts`:
  - "F-414 UX-04 ADR-0056: includeGithubPipeline refuses in read-only, with no project and from a file tab"
  - "F-414 AR-23: the plan's commands apply as one group labelled Include pipeline NAME"
- `apps/web/test/include-dialog.test.tsx`:
  - "F-414 UX-12 QA-11: Include from group, opening on GitHub when nothing is listed"
  - "F-414 IO-10: step 1 has Repository and Branch, tag or commit fields, the account line and Review"
  - "F-414 IO-23 QA-11: step 2 lists the params, the config files as checkboxes with their warnings described by aria-describedby, and the declarations of the ticked configs only; Back returns to step 1"
  - "F-414: a refusal shows as an alert and the dialog stays open"
- `apps/web/test/use-github-pipeline.test.ts` (new): "F-414 IO-23: unticking the only config that reads outdir drops its declaration; ticking it again offers it ticked"

### `e2e/github-pipeline.spec.ts`
Chromium, mocked GitHub, `watchForCspViolations`.
- "F-414 step 1 IO-23 UX-12 UX-15: with example/greetings, Review shows pipelines/greetings, the params names and greeting with defaults and the --greetings hint, conf/base.config and conf/modules.config ticked, conf/test.config and nextflow.config unticked with their warnings, and Declare outdir ticked"
- "F-414 step 2 IO-23: Include pipeline with the defaults writes the repository under pipelines/greetings byte for byte, main.nf and nextflow.config equal f414-import-pipeline, selects GREETINGS and toasts the folder, the configs and the hint"
- "F-414 step 2 IO-23: unticking conf/modules.config writes only the base.config includeConfig and declares no outdir"
- "F-414 step 3 IO-10: two api.github.com requests; raw requests are nextflow.config and main.nf, then the other configs, then the rest, one per written file; nothing unexpected"
- "F-414 step 4 AR-23: one undo removes the folder, include, params rows, call and includeConfig lines; redo restores them" (undo label "Include pipeline GREETINGS")
- "F-414 step 5 IO-23: a legacy repository is refused at step 1 with the static typing reason after reading only nextflow.config and main.nf; nothing is written and Undo stays disabled"
- "F-414 step 6 IO-23 UX-15: including example/greetings again writes pipelines/greetings_2, includes Greetings2Params and GREETINGS_2, and declares greetings_2"
- "F-414 UX-23: the params node shows greetings connected to the GREETINGS node's params port"
- "F-414 IO-10: example/greetings@v1.0 resolves v1.0"
- "F-414 QA-10: axe finds no violations in both steps"
- "F-414 @visual: the Include pipeline dialog's GitHub route, step 1 and Review, light and dark" (CI baselines)

### F-314 e2e
`e2e/palette-items.spec.ts` is unchanged. Its project, `f314-palette-start`, has `pipelines/greet` with no params, so `include { workflow as GREET }` and `f314-palette-adds` still hold. Run it to confirm.

## 3. Tasks

Every task ends with `pnpm check` green.

1. **Docs, main session.** ADR 0128 revised (section 5), the spec (section 6), `features.json` (section 7).
2. **Sources: `@ref`.**
   - Files: `repo.ts` and its test.
   - Proof: `pnpm --filter @nf-builder/sources test`.
3. **`ImportFolder`.**
   - Type, kinds, command, `apply.ts`, label, harness generator, tests.
   - Proof: `pnpm --filter @nf-builder/engine test -- import-folder properties labels`.
4. **`AddIncludeConfig` and `AddInclude.paramsAlias`.**
   - Types, kinds, `add-include-config.ts`, `configInclude` node, the `add-include.ts` change, `includeOf` with several entries, labels, harness generator, tests.
   - Proof: `pnpm --filter @nf-builder/engine test -- add-include add-include-config properties`.
5. **Command-line params on the local route.**
   - Files: `pipeline-call.ts`, the `palette-add.ts` include-pipeline branch, `includeCandidates` returning `[]`, the projection `params` port, `pipeline-params.test.ts`, `pipeline-call.test.ts`, the replaced F-314 unit test.
   - Regenerate `f314-include-calls` through its golden. Add `f414-cli-params` and `f414-required-nested-param`, and update the `f314-include-calls` about text.
   - Proof: `pnpm vitest run packages/engine/test/edit/oracle-goldens.test.ts packages/engine/test/service/palette-add.test.ts`, then `pnpm corpus:lint` and `pnpm test:corpus` (projection touched), then `pnpm oracle` locally with Java 17+, otherwise the CI `oracle` job.
6. **Engine pipeline import.**
   - `pipeline-import.ts` (entry, `reviewedConfigs`, `pipelineReview`, the config scan, `importPipelinePlan` with choices), the exported `isParamsRead`, the service API, tests.
   - Proof: `pnpm --filter @nf-builder/engine test -- pipeline-import`.
7. **Oracle.**
   - The `f414-pipeline-repo` tree, the `cases.yaml` entries, the golden that writes `f414-import-pipeline`.
   - Proof: the golden test, then `pnpm oracle`.
8. **Workspace.** `decodeDownloads`, and `pipelineEntry`, `pipelineReview` and `importPipelinePlan` with transfer.
9. **Page fetch flow.** `pipeline-import.ts` and its test.
10. **Canvas store.** `includeGithubPipeline` with choices, and tests.
11. **Dialog.**
    - Both steps, `use-github-pipeline.ts`, the picker store type, tests.
    - Read `DESIGN.md` first; design lint must pass.
12. **End to end.**
    - The mock repositories and `e2e/github-pipeline.spec.ts`.
    - Proof: `pnpm test:e2e -- --grep F-414` with `PW_CHROMIUM_EXECUTABLE`, plus `pnpm test:e2e -- --grep F-314` to confirm F-314 is unaffected.
13. **Main session.** `passes`, notes, `progress.md`, the PR with `scope-change`.

## 4. Decisions

Points 1 to 3, 5, 6 and 8 to 10 are settled as above.

4. Superseded by 4.13 to 4.16.
7. Superseded by 4.13 to 4.16.

11. **Refusal wording** (unchanged). Each ends "Nothing was changed."
    - Legacy: "owner/name can't be included: an included pipeline must enable static typing (set `nextflow.enable.types = true` in main.nf). Most pipelines on GitHub, nf-core's included, aren't typed yet."
    - No entry workflow: "main.nf in owner/name has no entry workflow, so it isn't a pipeline."
    - No entry script: "owner/name has no main.nf." / "nextflow.config names x.nf as the main script, but owner/name doesn't have it."
    - Legacy caller: the existing message.
    - Limits: "owner/name is over the import limit (N files, M MB)."
12. **Command-line params (settled, both routes).**
    - The include is `include { params as <Type> ; workflow as <NAME> }`, the entry script's params block gets `<param>: <Type>` with no default (created if missing), and the call is `<NAME>(params.<param>)`.
    - A pipeline with no params block gets `include { workflow as <NAME> }` and `<NAME>()`.
    - The three names move to `_2` together.
    - The ADR 0076 null placeholders and "Fill in" are dropped: a missing required value fails at run time with Nextflow's message.
    - Summary: "Set its params with --greetings.<name>, such as --greetings.names." plus " It requires names." when some are required.
    - Single fields wired with `params.x + record(...)` are left for later.
13. **Config list and default ticks (settled).**
    - Every reviewed config is listed (4.19).
    - `conf/` files with only process settings are pre-ticked.
    - Unticked, each with one warning:
      - root `nextflow.config`: "Brings its manifest, params, profiles and plugins, which override this project's.";
      - `conf/test*.config` and `igenomes*`: "Test profiles' params don't reach an included pipeline.";
      - a file with `plugins`: "Declares plugins, which this project would download.";
      - with `manifest`: "Sets a manifest, which replaces this project's.";
      - with `profiles`: "Adds profiles to this project's.";
      - with a remote or dynamic `includeConfig`: "Includes a config nf-builder can't check.".
    - Any other file is unticked with "Sets more than process settings." when it isn't process-only, and no warning when it is.
14. **Writing the includes (settled).** Each ticked file gets `includeConfig 'pipelines/<folder>/<path>'` in the root `nextflow.config`, in path order, in the same group (AR-23).
    - The file is created when missing, as `config:<scope>` adds do.
    - The new `AddIncludeConfig` appends at the end (point 6 to settle).
15. **Params the configs read (settled).**
    - A read not declared in the caller and not a nested param offers "Declare <name> in this project's params", ticked, with the type and default from 4.6's literal rule.
    - Declarations are added in the same `UpdateParams` as the folder param.
    - A nested param that a config reads gets the warning that the config reads this project's value.
    - Once included, the caller's param renames follow into those configs (FI-11), which is right.
16. **Selector warning and the local route (settled).**
    - A ticked or unticked file whose `withName` starts with a named workflow of the pipeline, without `.*:` or the alias prefix, gets: "withName '<pattern>' won't match once included: process names start with GREETINGS:." There is no rewrite in v1.
    - The local route has no config step in v1, for three reasons:
      - its files are already in the project, and are usually written there with no separate `conf/` folder;
      - `nextflow.config` can be edited directly;
      - the step needs a download-free review path, which can follow if asked.
17. **Named-workflow targets (to settle).** I recommend keeping ADR 0076's record form there, with the toast "Include it in the entry workflow to set its params from the command line." The reason: `UpdateParams` writes only to the entry script, and reading `params` from a typed named workflow is unverified on 26.10.7.
18. **The call's port (to settle).** I recommend one `params` port instead of `$1`. Per-param ports go away with the record form.
19. **Configs under `tests/` (to settle).** I recommend leaving them out of the list and the early download. They are still copied.
20. **Schema sync for the record-typed param (to check).** If ADR 0092's schema diagnostics flag `greetings: GreetingsParams` (the golden asserts no diagnostics), stop and ask. Writing an `object` entry is a choice for you.
21. **Selector counts in the config view (follow-up).** `processUses` doesn't follow pipeline calls with the alias prefix.
22. **Summary toast (settled).**
    - "Included pipeline GREETINGS from owner/name in pipelines/greetings (12 files) and added a call to the entry workflow. Set its params with --greetings.<name>, such as --greetings.names."
    - Then " Included 2 config files and declared outdir in this project's params.", or " None of its config files is included." when none is ticked.
23. **Out of scope** (unchanged): legacy pipelines and their named workflows, a repository subfolder, updating an imported folder, the zip route.
24. **Private repositories** (unchanged): they work through `githubClient()`.

## 5. ADR 0128 changes (the draft in `docs/adr/0128-include-pipeline-from-github.md`)

- **Context.** Add the facts in section 0 about params from the command line, about config, and our code's existing support for `params as X`.
- **Decision 3.** Replace with: "Fetch in three phases":
  1. the root `nextflow.config` and the entry script, with the typed check;
  2. the reviewed configs;
  3. after the user confirms, the rest.

  A refusal stops after phase 1.
- **Decision 6.** The group becomes `[ImportFolder, AddInclude (params alias), UpdateParams, AddCall, CreateFile?, AddIncludeConfig…]`. The call is decision 11's, not ADR 0076's record.
- **Decision 8.** Replace with the config step: 4.13 to 4.16.
- **New decision 11.** Command-line params on both routes (4.12), the naming rules, and the named-workflow rule (4.17 once settled).
- **New decision 12.** The commands: `AddIncludeConfig` and `AddInclude.paramsAlias` (AR-21). The engine API: `pipelineReview`, and `importPipelinePlan` taking choices.
- **New decision 13.** The projection's `params` port (4.18, once settled).
- **ADR 0076 points amended:**
  1. "Include and Include pipeline open a dialog": the sentence "Include pipeline calls a pipeline with no params as `NAME()`, otherwise `NAME(record(<each required param>: null))` with the fields named in the toast, or `NAME(record(<first param>: <its literal default>))`" is replaced by decision 11, apart from named-workflow targets if 4.17 is accepted. The `includeCandidates` refusal when empty becomes an empty list.
  2. "New commands … Extended: `AddInclude` (the name `workflow` with an alias …)" gains the params alias.
  3. "`freshName` is widened … a pipeline's upper-cased folder or file name" becomes three names chosen together.
  4. The Consequences line listing oracle cases: `f314-include-calls` now holds the params form.

  The Context fact about `record()` stays true and is kept.
- **Consequences, added:**
  - a nested pipeline's params can be set from the command line, a params file or config, under its param name;
  - included configs read the caller's params, so renames follow (FI-11);
  - selectors written against the nested names can silently miss;
  - `f314-include-calls` changes.
- **Alternatives, added:**
  - keeping ADR 0076's record placeholders: params can't then be set at run time;
  - including the nested root config by default: it replaces the manifest, overrides params and downloads plugins;
  - rewriting selectors automatically: their meaning can't be checked without the call graph;
  - a config step on the local route: the files are already editable in the project.

## 6. Spec text

**IO-23**, replacing the earlier draft:

> Include pipeline's GitHub route (UX-12) takes a repository and ref as in IO-10 and adds a typed pipeline to the open project in two steps.
>
> Review lists the repository with two API calls and reads its root `nextflow.config` and `main.nf`, then the script `manifest.mainScript` names when that's another file. The included script must enable static typing and hold an entry workflow, and the including script must be typed; otherwise the dialog says why, in Nextflow's words, and nothing more is downloaded or written. It then reads every other `*.config` outside a `tests/` folder, and shows the target folder, the pipeline's params, and a checkbox per config file. Files under `conf/` that hold only `process` settings are ticked. The root `nextflow.config`, test and igenomes configs, and files with plugins, manifest, profiles or a remote `includeConfig` are unticked, each with a warning. Params the ticked files read that this project doesn't declare are offered as declarations, with type and default from the pipeline's `nextflow.config`.
>
> Include pipeline downloads the rest, applying IO-12's limits and default ignore list (not editable here) plus `/.nf-builder/`, with binary files kept up to 10 MB. It writes the files under `pipelines/<name>/` (the repository name, with characters other than letters, digits, `_` and `-` replaced by `_`, and `_2`, `_3`, … when taken, ignoring case), includes and calls the pipeline as UX-15 says, adds an `includeConfig` line per ticked file to the root `nextflow.config`, and declares the ticked params: all one undo step.
>
> Nothing records where the folder came from (ADR 0128).

**IO-10**, append:

> Both GitHub routes also take `owner/repo@<ref>`; a ref typed in the ref field wins (ADR 0128).

**IO-12**: change the parenthetical to:

> (they are stored only through the two import routes and an included pipeline, IO-23; ADRs 0089, 0128)

**UX-12**, add after "(ADR 0076)":

> ; Include pipeline's dialog also includes a typed pipeline from a GitHub repository, with a review of its params and config files (IO-23, ADR 0128)

**UX-15**: replace "and, for an included pipeline, its upper-cased folder or file name (`GREET`)" with:

> and, for an included pipeline, its upper-cased folder or file name (`GREET`). A pipeline with params is included with its params type (`include { params as GreetParams ; workflow as GREET }`), declared in the entry script's params block as `greet: GreetParams` and called as `GREET(params.greet)`, so its params are set from the command line as `--greet.<name>`. All three names take `_2`, `_3`, … together when any is taken (ADR 0128).

Add the named-workflow clause if 4.17 is accepted: "In a named workflow the call passes a record as before (ADR 0076)."

**AR-21**:
- after `InsertRegistryModule`, add: "`ImportFolder` (every file of an imported folder at once, text exempt from AR-24 as imported text; F-414, ADR 0128)";
- after `AddConfigBlock`, add "`AddIncludeConfig`";
- extend the `AddInclude` clause: "a pipeline as `workflow as NAME`, optionally with `params as Type`, and a `plugin/<id>` source, ADRs 0076 and 0128".

UX-16 is unchanged.

## 7. `features.json` entry (append after F-413)

```json
{
  "id": "F-414",
  "milestone": "M4",
  "description": "Include a typed pipeline from a GitHub repository: Include pipeline's dialog takes `owner/repo`, reviews its params and config files, writes the repository under `pipelines/<repo>/`, includes it with its params type so its params are set from the command line, adds the chosen `includeConfig` lines, and calls it in the open workflow as one undo step; legacy pipelines are refused.",
  "spec": ["IO-23", "IO-10", "IO-12", "UX-12", "UX-15", "AR-21", "AR-23", "ADR-0128"],
  "depends_on": ["F-401", "F-314"],
  "steps": [
    "In a typed project, Include pipeline's GitHub route with `owner/repo` of a typed pipeline shows a review: the target folder, the pipeline's params with defaults, its config files with `conf/` process-only files ticked and the root nextflow.config and test configs unticked with a warning, and the params the ticked configs read offered as declarations (end to end against a mocked GitHub)",
    "Include pipeline writes every file of the repository, binary files included, under `pipelines/<repo>/` byte for byte, adds `include { params as <Repo>Params ; workflow as <REPO> }`, `<repo>: <Repo>Params` and the ticked declarations to the params block, a call `<REPO>(params.<repo>)` to the open workflow and one `includeConfig` per ticked file to nextflow.config, selects the new node and says so in a toast; unticking a config file leaves its line and declarations out",
    "The import makes two api.github.com requests and one raw request per written file, reading nextflow.config and the entry script first, then the other config files (network log)",
    "One undo removes the folder, the include, the params rows, the call and the includeConfig lines; redo restores them byte for byte",
    "A legacy repository is refused in the dialog with Nextflow's reason after reading at most its nextflow.config and entry script, and nothing is written or added to the undo history",
    "Including the same repository again writes `pipelines/<repo>_2/` and names the call, the params type and the param with `_2`",
    "The project after the import passes `nextflow lint` and `nextflow run -stub`, and a run with `--<repo>.<param>` reaches the included pipeline (oracle cases `f414-import-pipeline`, matched byte for byte, and `f414-cli-params`)"
  ],
  "passes": false,
  "notes": "Added 2026-12-20 (maintainer request: pass a GitHub repo name and import it as a building block, typed only; nested params from the command line set up automatically; an import wizard with checkboxes for which config files to include; scope-change, ADR 0128). Plan: docs/plan/handoff/plan-F-414.md. The command-line params form also replaces ADR 0076's record placeholders on Include pipeline's local route; f314-include-calls changes accordingly. Reuse F-401's client, `planImport` and `importErrorView`; the worker decodes bytes (ADR 0057); refuse in read-only (ADR 0056). Out of scope: legacy pipelines and their named workflows, a repository subfolder, an editable ignore list, a config step on the local route, rewriting selectors, wiring single nested params on the canvas, and recording where the folder came from."
}
```

## 8. Visual baselines and copy

- No existing baseline shows the Include dialog. F-314's palette, canvas and dialog baselines don't change.
- The projection's `params` port label (4.18) appears only on pipeline calls with the new form. No existing baseline has one: `f314-palette-adds` keeps `GREET()`.
- The new `@visual` test covers step 1 and Review in light and dark; its baselines come from CI.
- Copy, British English and sentence case:
  - "Include from", "This project", "GitHub", "Repository", "Branch, tag or commit", "Review", "Back";
  - "Params", "Config files", "Params the config files read", "Declare <name> in this project's params";
  - "Checking owner/name…", "Downloading N of M files…";
  - the warnings in 4.13 and 4.16, the refusals in 4.11, and the summary in 4.22.

## Appendix: verified trees

- `/tmp/claude-0/s/947169652310/scratchpad/r2/b1/`: the caller with the params include and two `includeConfig` lines, and `pipelines/greetings/` with `conf/base.config` and `conf/modules.config`. Lint clean, `run -stub` ok.
- `r2/a1_1/`: params from the command line, `-params-file` and config (`c1.config`: `params { greetings { names = 'cfg1,cfg2' } }`).
- `r2/b3/`: including the nested root `nextflow.config` (manifest replaced).

