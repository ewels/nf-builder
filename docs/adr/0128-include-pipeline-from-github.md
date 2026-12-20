# 0128. Include a typed pipeline from a GitHub repository in the open project as one undo step

- Status: Accepted (agent)
- Date: 2026-12-20

## Context

The maintainer asked to pass a GitHub repository name and use that pipeline as a building block in the open project. Include pipeline (ADR 0076) only lists scripts already in the project, and GitHub import (F-401, ADR 0057) only creates new projects.

Facts checked on the pinned 26.10.7 release (scratch trees; the oracle cases below repeat the typed one):
- `include { workflow as NAME } from '…'` works only when both the including script and the included one set `nextflow.enable.types = true`. Every other combination is a compile error for `lint` and `run`: "An included pipeline must enable static typing -- set `nextflow.enable.types = true` in '<path>'" and "Including a pipeline requires `nextflow.enable.types = true` in the including script". Setting the flag on a legacy pipeline fails too ("Legacy parameter is not allowed with nextflow.enable.types = true").
- The included pipeline gets only the call's `record(...)` plus its own params defaults; the caller's command-line and config params don't reach it. A missing required param is a lint error.
- `include { params as GreetingsParams ; workflow as GREETINGS }` with `greetings: GreetingsParams` (no default) in the caller's params block and the call `GREETINGS(params.greetings)` lints and stub-runs; `--greetings.<name>`, a params file and `params { greetings { … } }` in config all reach the nested pipeline, the command line winning, and its own defaults apply when nothing is given. A missing required value fails at run time at the call. A pipeline with no params block can't be included with `params as X`. The type alias must start with an upper-case letter. Our parser, model, printer, `UpdateInclude` and lints already accept the form.
- Its `nextflow.config` is not applied. The caller can `includeConfig` its config files from its own `nextflow.config`: process selectors then apply, matched against the full name with the alias prefix (`GREETINGS:NFCORE_GREETINGS:GREET_ALL:GREET`), so `GREET`, `.*:GREET` and `GREETINGS:.*` match but `NFCORE_GREETINGS:GREET_ALL:GREET` silently doesn't. Config closures read the caller's params: `params.outdir` undeclared in the caller publishes to `null/` and `--outdir` is rejected. The root `nextflow.config` replaces the caller's manifest, overrides its params defaults, merges its profiles and downloads its plugins. `projectDir` is the caller's root; `moduleDir` is the included script's folder.
- An nf-core-style layout (an entry script that includes `./workflows/x`, a named workflow, a params block and an output block) lints and stub-runs when included.

Most pipelines on GitHub, nf-core's included, are legacy today. The maintainer chose to support typed pipelines only, then asked for the nested params to be settable from the command line, set up automatically, and for an import wizard with checkboxes for which config files to include.

## Decision

1. **Entry point.** Include pipeline's dialog gains an "Include from" choice, This project or GitHub; there is no new palette item. It opens on GitHub when no script in the project qualifies, so `includeCandidates` with `kind: "pipeline"` returns an empty list instead of refusing (amends ADR 0076); a legacy caller is still refused.
2. **Repository and ref.** The GitHub route takes what IO-10 takes, plus `owner/repo@<ref>`, which the shared `parseRepoInput` now accepts for both GitHub routes; a ref typed in the ref field wins. Private repositories work as in F-402 and ADR 0117.
3. **Fetch in three phases.** The page lists the repository with F-401's two API calls and applies IO-12's limits and default ignore list, plus `/.nf-builder/`; the list isn't editable here. A breach refuses before any download. (1) It downloads the root `nextflow.config` and `main.nf`; the worker reads `manifest.mainScript` and, when that names another file, the page downloads it and asks again. The entry script must be typed with an entry workflow, and the including script must be typed; otherwise the dialog says why, in Nextflow's words, and nothing more is downloaded or written. (2) It downloads every other `*.config` outside a `tests/` folder, and the worker's `pipelineReview` returns the review. (3) When the user confirms, it downloads the remaining files, each once.
4. **Binary files are kept**, up to 10 MB each, for this route only (amends ADR 0089's "adds to an open project keep skipping binary files").
5. **Folder.** `pipelines/<name>/`, the repository name with its case kept and characters other than letters, digits, `_` and `-` replaced by `_`; `_2`, `_3`, … when any path under it is taken, compared ignoring case so exports to case-insensitive file systems don't collide. A second import of the same repository is not refused.
6. **One undo step.** A new command `ImportFolder {folder, files}` creates every file at once (text or bytes); its text is exempt from AR-24 and LA-13, as imported and vendored text is (ADR 0004). The worker's `importPipelinePlan` takes the user's review choices and returns `[ImportFolder, AddInclude (with the params alias), UpdateParams, AddCall, CreateFile (nextflow.config, when missing), AddIncludeConfig …]`, which the page applies as one group (AR-23), as the registry insert does.
7. **Decoding** stays in the worker (ADR 0057): new `WorkspaceApi.pipelineEntry` and `importPipelinePlan` decode with the extracted `decodeDownloads`, then call the engine's `pipelineEntry` and `importPipelinePlan` (amends the ADR 0043 and ADR 0057 API lists).
8. **Config step.** The review lists every reviewed config. `conf/` files holding only `process` settings are ticked. The root `nextflow.config`, `conf/test*.config` and `igenomes*`, and files with `plugins`, `manifest`, `profiles` or a remote or dynamic `includeConfig` are unticked, each with a one-line warning; other files are unticked with "Sets more than process settings.". Each ticked file adds `includeConfig 'pipelines/<folder>/<path>'` at the end of the root `nextflow.config` (created when missing), in path order, through a new `AddIncludeConfig` command. Params the ticked files read that the caller doesn't declare and that aren't nested params are offered as ticked declarations, typed and defaulted from the pipeline's root `nextflow.config` literal when there is one, else `String?`; a nested param a config reads gets a warning that the config reads this project's value. A `withName` that starts with one of the pipeline's named workflows without `.*:` or the alias prefix gets a warning that it won't match once included; nothing is rewritten. If the project has a `nextflow_schema.json` and schema sync (ADR 0092) would flag the new record-typed param, the import adds a `type: object` entry for it. The local route has no config step: its files are already in the project and editable.
9. **No provenance.** Nothing records where the folder came from; the project's own `source` is unchanged. In a linked project the files show as added changes (IO-16).
10. **Dialog behaviour.** The GitHub route has two steps, Review and Include pipeline. Progress shows in a status line; listing failures and refusals stay in the dialog, which stays open; closing aborts the downloads and writes nothing. Success closes the dialog, reveals the folder and shows the summary toast. Read-only refuses (ADR 0056).
11. **Params from the command line, on both Include pipeline routes** (amends ADR 0076). A pipeline with a params block is included as `include { params as <Type> ; workflow as <NAME> }`, the entry script's params block (created when missing) gets `<param>: <Type>` with no default, and the call is `<NAME>(params.<param>)`; a pipeline with no params block is included as `workflow as <NAME>` and called `<NAME>()`. `<NAME>` is the upper-cased folder or file name, `<param>` its lower snake case (prefixed when it starts with a digit), `<Type>` its PascalCase plus `Params`; all three take `_2`, `_3`, … together when any is taken. ADR 0076's `null` placeholders and its "Fill in" toast are dropped: a missing required value fails at run time with Nextflow's message. In a named workflow, which can't declare params, the call keeps ADR 0076's record form and the toast says to include it in the entry workflow to set its params from the command line. `AddInclude` gains an optional params alias. The call node has one input port named `params`.
12. **Engine API** (amends ADR 0043 and ADR 0057's lists): `pipelineEntry`, `pipelineReview` and `importPipelinePlan` (with the choices), each behind a `WorkspaceApi` method that decodes first.

## Consequences

- A typed pipeline on GitHub becomes a node in one step, its params are set as `--<param>.<name>`, from a params file or from config, and one undo removes the folder, the include, the params rows, the call and the `includeConfig` lines together.
- Included configs read the caller's params, so the caller's param renames follow into them (FI-11). Selectors written against the nested names can silently miss; the review warns about the ones it can see. The config view's match counts don't follow pipeline calls yet (follow-up).
- ADR 0076's oracle case `f314-include-calls` and its golden now hold the params form.
- A large import is one large undo step and can push older steps out of the history budget (ADR 0051).
- Legacy repositories, most of GitHub today, are refused; including one of their named workflows stays possible by hand through Include after a zip drop (ADR 0055).
- `${projectDir}` paths in the copied pipeline point at the caller.
- No new dependency, package boundary or stored format: bytes were already stored (ADR 0089), and the new commands are in-memory edits.
- Checked by unit tests in `packages/sources/test/github/`, `packages/engine/test/edit/import-folder.test.ts`, `packages/engine/test/pipeline-import.test.ts`, `apps/web/test/`, `e2e/github-pipeline.spec.ts`, and oracle cases `f414-pipeline-repo`, `f414-import-pipeline` (written by the golden test byte for byte) and `f414-cli-params`.

## Alternatives

- A separate palette item: duplicates Include pipeline's caller checks and naming.
- Legacy pipelines through one of their named workflows: reads the caller's params and needs the repository's config and plugins; the maintainer chose typed only.
- Raw `writeFiles` as the Files view's adds do: not undoable and clears the history (ADR 0051).
- One `CreateFile` per file: one revision per file, and AR-24 would refuse imported files that don't parse.
- Decoding in the engine: needs `decodeText` and IO-12's limits moved out of `@nf-builder/sources`.
- Keeping ADR 0076's record placeholders: the params can't then be set at run time.
- Including the pipeline's root `nextflow.config` by default: it replaces the manifest, overrides params and downloads plugins.
- Rewriting selectors automatically: their meaning can't be checked without the call graph.
- A config step on the local route: the files are already editable in the project.
- Recording provenance in `.module-info` or the project's meta: a stored format change with no reader until updating an imported folder exists.
- Refusing a taken folder: a second copy is a reasonable thing to want, and `_2` matches palette naming.
