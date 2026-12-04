# Plan: F-506, registry module details and read-only registry folders

Written by the planner on 2026-12-04 from `/home/user/wt-F-504` (branch `feat/F-504` at `7415a50`, ADR 0088). I only read files and changed nothing. Paths are relative to the repository root.

Settled 2026-12-04 by the orchestrator: every recommendation in section 6 accepted. Point 1: the upstream link is `https://registry.nextflow.io/modules/<namespace>/<name>@<version>` when the version is known, else `https://registry.nextflow.io/modules/<namespace>/<name>` (302s to the latest); `/` stays literal (verified live 2026-12-04; 200 for a known version, 404 for an unknown one). Navigation needs nothing under ADR 0002 or QA-30. Point 4: the Update action becomes a new feature (appended to features.json in F-506's PR, `scope-change`). ADR 0091.

## 0. Scope

**Steps:** (1) "Select an inserted module: details show version and upstream link"; (2) "Make local copy: module moves to `modules/local/`, include updated, editing allowed".

**In scope:**
- Registry status for each registry folder: installed version (or unknown), whether it was modified locally, whether an update is available, and the upstream link. It shows in the details pane for a selected registry call and in the workflow summary's "Registry modules used" rows (F-206 note, UX-32).
- FI-22 read-only:
  - `ReadOnlyReason` gains `"registry"`, worked out from the current registry folders. It covers file tabs and the code pane.
  - Edit and Code are disabled on registry calls, with a reason.
  - One engine guard refuses any command that writes inside a registry folder.
- A `makeLocalCopy` command: one undo step, include paths rewritten in every including file, then editing is allowed.
- Read-only mode (ADR 0056): Make local copy is not rendered and the canvas store refuses it.

**Out of scope:** an "Update" action that replaces a folder with the latest release (open point 4); plugin update status (ADR 0065); `modules.json` bookkeeping for nf-core pipelines; Make local copy in the Files view menu (open point 7).

## 1. Findings

- **The snapshot holds only the latest release per module.** It has `index.json` (`SnapshotModule.version` = latest) plus `modules/<name>/<version>.json` for the latest and for any pinned requires. Bundle `checksum` is the registry tar.gz SHA-256, not the folder checksum. There are no older releases and no folder checksums, so the cheapest reliable rule is to rebuild the folder checksum a fresh install of the latest bundle would have and compare checksums.
- **The algorithm already exists.** `insert-registry-module.ts` holds `moduleInfo(folder, files)` (private), `bundlePatches` (applies install exclusions and nests requires) and the `.module-info` text `checksum=<hex>\nregistryUrl=…`. `nextflow module list` reports MODIFIED when the current checksum differs from the recorded one (ADR 0088).
- **Registry version strings don't follow `modules.json`.** Versions look like `0.0.0-6d1763b` and are shared by many modules, so they can't be matched against `modules.json` `git_sha`. Pipelines vendored by nf-core tools have no `.module-info` and do include `tests/`.
- **Read-only today:**
  - `files/types.ts` has `ReadOnlyReason = "managed"`, and `files/paths.ts` `readOnlyReason(path)` is path-only.
  - `fileTabFor` and `configTabFor` (`canvas-store.ts` ~565-590) store `readOnly` in the tab.
  - `code-pane.tsx` has a `READ_ONLY_TEXT` map.
  - `protectedPathReason` already refuses rename and move of registry folders ("F-506 adds the full read-only rule").
  - No edit guard exists: `edit/guards.ts` `checkResult` covers AR-24 and LA-13 only, and `applyCommand` exempts vendored creates.
  - ADR 0055 rejected a tags-only guard because canvas tabs could still edit registry files.
- **Moves:** `commands/move-file.ts` rewrites relative and `file:` include sources, keeps a registry reference when it still resolves, and otherwise refuses. Registry folders are refused via `protectedPathReason`.
- **Nested requires:**
  - `modules/local/bam_applybqsr/main.nf` lies under `modules/`, so its `include … from 'nf-core/gatk4/applybqsr'` still resolves to `modules/local/bam_applybqsr/modules/nf-core/gatk4/applybqsr/` (ADR 0034).
  - `registryFolders` still tags that nested folder (the reference starts with `nf-core`, not `local`).
- **Local include form:** templates use `include { FASTQC } from './modules/local/fastqc/main.nf'` (oracle-clean). `relativeSource(caller, newMain)` gives that form.
- **Details code:**
  - Engine: `details/summary.ts` (`registryModuleOf(callee.path, registry)`, `SummaryModule {module, calls}`) and `details/node-view.ts` `kindLabel`.
  - Web: `details/workflow-summary.tsx`, `node-details.tsx` and `details-header.tsx`; `canvas/canvas-actions.ts` `editReason(node)` comes from `popupTarget`.
  - The page gets registry folders from `useProblems(s => s.registry)`.
  - `callee.module` is set only for registry-reference includes; nf-core pipelines include by relative path.
- **Edit harness:**
  - `packages/engine/test/edit/harness.ts` has `EDIT_COMMAND_KINDS` and preludes (`migrateProcess: ["createFile"]`).
  - `insertRegistryModule` is generated from fixture bundles.
  - Once the guard lands, commands that choose files in rnaseq or sarek `modules/nf-core/**` will be refused, which is allowed but changes acceptance statistics.
- **Upstream page URL:** no repo document records the web page URL of a registry module (only `/api/v1/modules/<enc>/<version>` from spike S4) (open point 1).

## 2. Design

### 2.1 Status (engine pure, page fetches)
- **Worker** — `EngineApi.registryModules()` returns one `RegistryModuleInfo {path, module, recorded: string | null, current: string, nestedIn: string | null}` per registry folder:
  - `recorded` is parsed from `.module-info`;
  - `current` is `folderChecksum(path, files)`, memoised per revision;
  - the method is lazy and is pulled only while the details pane shows a registry call or a summary with registry rows.
- **Page** — `registry-status.ts`:
  - **Release lookup:** `index()` gives the latest release. Then `bundle()` and `resolveBundles()` fetch it with its requires, once per `name@version` per session (cached).
  - **Expected checksum:** `installChecksum(tree)` comes from the engine (pure, no pack; the same `bundlePatches` plus `moduleInfo` code the insert uses).
  - **Fetch rule:** fetches happen only for folders with `recorded !== null` or on a details request.
- **State** — `registryStatus(info, latest, expected)`:
  - `version`: `latest.version` when `recorded === expected`, or when `recorded === null && current === expected`; otherwise null ("Unknown version").
  - `modified`: `recorded !== null && current !== recorded` ("Modified locally", as `nextflow module list`).
  - `update`: the latest version when it is known and differs from `version` ("Update available: 0.0.0-xxxx"). It is null when the module isn't in the snapshot, is live-only (`version: null`), or the snapshot is unavailable ("Registry snapshot unavailable"). A folder with no `.module-info` and no match reads "Unknown version (no .module-info)" with no update claim (open point 2).
  - `upstream`: the module's registry page (open point 1), opened with `target=_blank rel="noopener noreferrer"`. A link navigates rather than fetches, so ADR 0002 and QA-30 are unaffected; confirm in the ADR.

### 2.2 Read-only (FI-22)
- **Reason:** `readOnlyReason(path, registry)` returns `"managed" | "registry" | null`. Tabs keep only `managed` statically. `tab-panel.tsx` and `code-pane.tsx` add `registry` at render from the current folders, so Make local copy lifts it at once. Code pane text: "Read-only: registry module nf-core/fastqc. Make a local copy to edit it." followed by a Make local copy button.
- **Edit button:** `editReason(node, registry)` gives "nf-core/fastqc is a registry module, so it is read-only. Make a local copy to edit it." Edit and Code are disabled.
- **Engine guard:** `registryGuard(before, patches, command)` in `edit/guards.ts`, called by `applyCommand`.
  - It refuses with a new `RefusalCode` `"registry-read-only"` (text as above) when any patch path lies inside a registry folder of the model before the command.
  - Exempt: `makeLocalCopy`, and a `deleteFile` whose path is a whole registry folder or contains one.
  - `insertRegistryModule` is unaffected because its folder doesn't exist before the command.
  - Undo and redo are not guarded.
  - `registryFolders` is memoised per model revision (QA-04).

### 2.3 Make local copy
- **Command:** `MakeLocalCopy {kind: "makeLocalCopy"; folder: string}`. Label "Make local copy of <module>".
- **Target folder:** replace the namespace segment with `local`: `<base>/modules/<ns>/<rest>` becomes `<base>/modules/local/<rest>`, and `subworkflows/<ns>/<rest>` becomes `subworkflows/local/<rest>` (open point 3). A clash takes a fresh last segment (`fastqc_2`).
- **Refusals:**
  - not a registry folder;
  - nested inside another registry folder ("Make a local copy of nf-core/bam_applybqsr first.");
  - a target path problem;
  - read-only mode (in the page).
- **Patches:** come from a helper `movePatches(state, from, to, {registry: "copy"})` factored out of `moveFile`:
  - every file moves, except that the top `.module-info` is deleted (open point 5);
  - nested require folders move with their `.module-info` and stay registry folders;
  - outside includes that name the folder by registry reference (`'nf-core/fastqc'`, including aliases) become `relativeSource(caller, <to>/main.nf)`;
  - relative includes are rewritten as `moveFile` already does;
  - references inside the copy to nested requires stay because they still resolve.
- **Page:** `filesStore.makeLocalCopy(folder, at)` reuses F-313's `change` helper (tabs follow, reveal). The live message is "Made a local copy of nf-core/fastqc in modules/local/fastqc." The selection is kept, since node ids are keyed by the caller.

## 3. Files

### 3.1 Create
| Path | Exports |
|---|---|
| `packages/engine/src/registry/checksum.ts` | `folderChecksum(folder: string, files: ReadonlyMap<string, string>): string`; `installFiles(bundle: BundleFiles): ReadonlyMap<string, string>` (relative paths, exclusions, nested requires, `.module-info`s); `installChecksum(bundle: BundleFiles): string`; `parseModuleInfo(text: string): {checksum: string \| null; registryUrl: string \| null}` (moved out of `insert-registry-module.ts`, which then imports them) |
| `packages/engine/src/registry/status.ts` | `interface RegistryModuleInfo`; `type RegistryStatus = {module; path; version: string \| null; latest: string \| null; modified: boolean; update: string \| null; tracked: boolean; upstream: string \| null; snapshot: "ok" \| "missing" \| "live-only" \| "unavailable"}`; `registryModuleInfo(model): RegistryModuleInfo[]`; `registryStatus(info, latest: {version: string \| null} \| null, expected: string \| null): RegistryStatus`; `upstreamUrl(module: string, version?: string): string`; `localCopyFolder(folder: string, tree: ProjectTree): string` |
| `packages/engine/src/edit/commands/make-local-copy.ts` | `makeLocalCopy(state: EditState, command: MakeLocalCopy): TextPatch[]` |
| `apps/web/src/registry/registry-status.ts` | `useRegistryStatus(path: string \| null): RegistryStatus \| "loading" \| null`; session cache `expectedChecksum(name, version)` |
| `apps/web/src/details/registry-details.tsx` | `RegistryDetailsView({status, readOnly, onLocalCopy})` (presentational: version, link, modified, update, button) |
| `tools/oracle/cases/f506-local-copy/`, `f506-local-copy-subworkflow/` | section 4.4 |

### 3.2 Change
- `packages/lang-core/src/edit.ts`: `MakeLocalCopy`, added to `EditCommand` and `EDIT_COMMAND_KINDS`; `RefusalCode` gains `"registry-read-only"`.
- `packages/engine/src/edit/`:
  - `apply.ts`: the case, plus the guard call;
  - `guards.ts`: `registryGuard`;
  - `commands/move-file.ts`: extract `movePatches`; `moveFile`'s behaviour is unchanged;
  - `history/labels.ts`.
- `packages/engine/src/files/`: `types.ts` (`ReadOnlyReason`); `paths.ts` (`readOnlyReason(path, registry = [])`; the `protectedPathReason` comment updated); `tree.ts` passes the registry list.
- `packages/engine/src/details/summary.ts`: `SummaryModule` gains `path: string` (the folder) so the rows can look up status.
- `packages/engine/src/service/{service,types}.ts`, `apps/web/src/engine/{expose.ts,engine-client.ts}`: `registryModules(): Promise<readonly RegistryModuleInfo[]>`.
- `packages/engine/src/index.ts`: new exports.
- `apps/web/src/`:
  - `canvas/canvas-actions.ts` (`editReason(node, registry)`);
  - `details/{node-details,workflow-summary,details-header,details-pane}.tsx`;
  - `code/code-pane.tsx`, `views/tab-panel.tsx`;
  - `files/files-store.ts` (`makeLocalCopy`).
- `e2e/read-only.ts`: `READ_ONLY_ALLOWED` gains the upstream link; Make local copy is not rendered.
- Docs:
  - spec FI-22 (target rule, include rewrite, `.module-info`, nested requires, guard), UX-32 (states, the Edit reason on registry calls), UX-31 (summary row status);
  - ADR 0091 `Accepted (agent)` plus its row in `docs/adr/README.md`, amending 0055 (read-only registry files), 0043 (`registryModules`) and 0075 (registry moves only through Make local copy).

## 4. Tests (write first)

### 4.1 Engine (`pnpm --filter @nf-builder/engine test`)
- `test/registry/checksum.test.ts`:
  - "F-506 ADR-0088: installChecksum(fastqc bundle) equals the checksum in `f504-insert-fastqc`'s .module-info".
  - "F-506: the bam_applybqsr tree equals its case's three .module-info checksums".
  - "F-506: folderChecksum ignores .module-info at any depth".
- `test/registry/status.test.ts`:
  - "F-506 UX-32: recorded = expected gives version = latest, no update".
  - "F-506 UX-32: recorded ≠ expected gives unknown version and update = latest".
  - "F-506 FI-22: an edited file gives modified".
  - "F-506: no .module-info with no match gives untracked, no update; a matching current gives latest".
  - "F-506: missing, live-only and unavailable snapshot states".
  - "F-506 UX-32: upstreamUrl encodes the name".
- `test/edit/make-local-copy.test.ts`:
  - "F-506 step 2 FI-22: fastqc moves to modules/local/fastqc byte for byte without .module-info; `include { FASTQC } from 'nf-core/fastqc'` becomes `'./modules/local/fastqc/main.nf'`".
  - "F-506: both alias includes are rewritten".
  - "F-506 ADR-0034: bam_applybqsr's nested requires keep resolving and stay registry folders".
  - "F-506: relative includes from nf-core-style callers (`../../modules/nf-core/x/main`) are rewritten".
  - "F-506: a clash with samplesheet-multiqc's modules/local/fastqc gives fastqc_2".
  - "F-506: refused for a non-registry folder and for a nested require".
  - "F-506 AR-23: one undo restores every path and byte".
- `test/edit/registry-guard.test.ts`:
  - "F-506 FI-22: replaceFileText, updateDeclaration, renameDeclaration, createFile and insertRegistryModule targeting a file inside modules/nf-core/fastqc are refused with registry-read-only and nothing changes".
  - "F-506: deleting the whole folder is allowed; deleting one file inside is refused".
  - "F-506: after makeLocalCopy the same edit is accepted".
  - "F-506: undo is not guarded".
- `test/edit/oracle-goldens.test.ts` (extend): "f504-insert-fastqc -> f506-local-copy" and "f504-insert-subworkflow -> f506-local-copy-subworkflow".
- `test/edit/harness.ts`:
  - `makeLocalCopy` chooser: pick one of `registryFolders`; on trees with none, return null; prelude `["insertRegistryModule"]`;
  - other choosers prefer non-registry files so acceptance stays comparable; no assertion is weakened.
- `test/files/paths.test.ts`, `test/details/summary.test.ts`, `test/history/labels.test.ts`, `test/service/*.test.ts` (extend): "F-506 FI-22 readOnlyReason registry", "F-506 UX-31 summary rows carry the folder", label, and "registryModules at the current revision".

### 4.2 Web (`pnpm --filter @nf-builder/web test`)
- `registry-status.test.ts`: "F-506 UX-32: fetches the latest bundle once per name@version; no fetch for untracked folders in the summary".
- `registry-details.test.tsx`:
  - "F-506 step 1 UX-32: version, upstream link (new tab, noopener), Modified locally, Update available";
  - "F-506 F-703: no Make local copy button in read-only".
- `canvas-actions.test.ts`: "F-506 FI-22: Edit and Code are disabled on a registry call with the reason".
- `code-pane.test.tsx`: "F-506 FI-22: a registry file is read-only with the reason and the button".
- `files-store.test.ts`:
  - "F-506 step 2: makeLocalCopy sends one command, tabs follow, message";
  - "F-506 F-703: refused in read-only with no engine call".

### 4.3 Sources: no change (`bundle`, `resolveBundles` and `index` exist).

### 4.4 Oracle (`pnpm oracle`, CI `oracle`)
- `f506-local-copy`: `f504-insert-fastqc` after Make local copy. `lint: {expect: ok}`; `run: {expect: error}` with the same tuple-arity output as F-504.
- `f506-local-copy-subworkflow`: `lint: {expect: ok}`, `run: {expect: ok}`. This case proves in real Nextflow that the nested `nf-core/...` includes resolve under `modules/local/`.
- Both join `biome.json`'s ignore list as `f504-*` did.

### 4.5 End-to-end (`pnpm test:e2e -- --grep F-506`), `e2e/registry-details.spec.ts`
- **"F-506 step 1 UX-32: select an inserted module: details show version and upstream link"**
  - Hello world, insert nf-core/fastqc, select FASTQC@1.
  - Details read "Version 0.0.0-6d1763b" with no "Update available".
  - The link `href` equals `upstreamUrl("nf-core/fastqc")` and has `target=_blank`.
  - The summary row shows the same version.
  - After editing via raw `writeFiles` (test hook), it reads "Modified locally".
- **"F-506 FI-22: registry files open read-only"**
  - Open `modules/nf-core/fastqc/main.nf`: Monaco is read-only and the reason is shown.
  - Edit is disabled with the reason.
  - A palette drop into a registry subworkflow tab is refused with the message.
- **"F-506 step 2 FI-22: Make local copy: module moves to modules/local/, include updated, editing allowed"**
  - Click Make local copy. The project files equal `f506-local-copy`, except the layout sidecar.
  - No `modules/nf-core/fastqc/` remains.
  - Edit is enabled; one Configure edit is accepted.
  - One Undo after the edit, then one more, restores the `f504-insert-fastqc` files.
- **"F-506 F-703"** (read-only width): the details show version and link, Make local copy is absent, and `READ_ONLY_ALLOWED` passes.
- **"F-506 QA-30"**: no CSP violations.

## 5. Tasks

Branch `feat/F-506` from `main` after F-504 merges. `pnpm format` and `pnpm check` before every commit. Settle section 6 first.

1. **Checksum module.** Extract `checksum.ts` from the insert, add `installChecksum` and `parseModuleInfo`, tests in 4.1 (checksum). Done: `pnpm --filter @nf-builder/engine test` (the F-504 goldens are unchanged), `pnpm check`.
2. **Status and service.** `status.ts`, `registryModules`, expose and client wiring, summary `path`. Done: engine and web tests, `pnpm check`.
3. **Guard and read-only reason.** `RefusalCode`, `registryGuard`, `readOnlyReason(path, registry)`, harness chooser bias. Done: `pnpm --filter @nf-builder/engine test` (properties included), `pnpm check`.
4. **Make local copy.** `movePatches` extraction, `makeLocalCopy`, label, harness kind and prelude, oracle cases through the golden chain, `cases.yaml`, biome ignore. Done: engine tests, `pnpm oracle` locally or the CI `oracle` job, `pnpm test:corpus` (the harness touches corpus trees).
5. **UI.** `registry-status.ts`, `registry-details.tsx`, details, summary, Edit reason, code pane and tab panel, `filesStore.makeLocalCopy`, web tests. Done: `pnpm --filter @nf-builder/web test`, `pnpm test:e2e -- --grep "F-206|F-210|F-313|F-504|F-703"`.
6. **End-to-end.** `e2e/registry-details.spec.ts` and `READ_ONLY_ALLOWED`. Done: `pnpm test:e2e -- --grep F-506`, `pnpm smoke` under 60 s, `pnpm build && pnpm check:budget && pnpm check:hosts`. Any `@visual` re-approvals (details and summary baselines) come from CI.
7. **Records.** ADR 0091, spec rows, `features.json` notes and `passes`, `progress.md`. Done: `pnpm check`.

## 6. Open points (none decided here)

1. **Upstream link format.** **Recommend:** ask the researcher for the registry's module page URL (probably `https://registry.nextflow.io/modules/<name>`, unverified) and record it in ADR 0091. Alternative: `https://nf-co.re/modules/<rest>` for `nf-core/` only.
2. **Version rule.** **Recommend** the checksum rule in 2.1: exact for folders this app installed, "Unknown version" otherwise, with no update claim when untracked. Alternative: add an `installChecksum` field per module to the snapshot index (cheaper at runtime, but an additive snapshot format change: decide and record). A newer-than-snapshot folder reads as "update available"; accept that, since the snapshot is rebuilt weekly.
3. **Target folder for subworkflows** (`subworkflows/nf-core/x`). **Recommend** `subworkflows/local/x`, and `modules/local/<rest>` for anything under `modules/`. The step's wording names only `modules/local/`.
4. **"Update" action.** **Recommend** out of scope: show status only, and add a follow-up feature (`scope-change`): replace the folder with the latest bundle, refused when modified. Plugins could reuse the status UI (F-505 note).
5. **`.module-info` in the copy.** **Recommend** deleting the top one and keeping nested ones (still registry folders). Alternative: keep it (stale, and reads as MODIFIED after the first edit).
6. **Raw adds into registry folders** (Add files dialog, ADR 0055). **Recommend** skipping them with a new conflict reason `registry` in `planAdd`, a small change. Alternative: leave raw writes unguarded and document it.
7. **Where Make local copy appears.** **Recommend** the details pane and the code pane header. Alternative: also the Files view menu (F-313's `file-actions.ts`).
8. **Registry subworkflow canvas tabs.** **Recommend** engine refusals plus the read-only line in the code pane; no per-tab read-only canvas mode in v0.1.

**AGENTS.md decide-and-record items:**
- **Spec:** FI-22, UX-31, UX-32 change.
- **ADRs amended:** 0043, 0055, 0075.
- **Lang-core type change:** the new `RefusalCode` is a worker message, not a stored format.
- **Snapshot format:** only if point 2's alternative is chosen.
- **None:** new runtime dependencies, package boundaries, workflows, `open-questions.md`.

## 7. Evidence
- F-506, F-504, F-206 and F-505 entries: `docs/plan/features.json`.
- `docs/spec/ux.md` UX-32; `docs/spec/files.md` FI-22; `docs/spec/data-and-io.md` IO-32.
- ADRs 0055, 0056, 0063, 0088 (0058 and 0065 via the notes).
- Engine: `packages/engine/src/edit/{apply,guards}.ts`, `edit/commands/{insert-registry-module,move-file}.ts`, `files/{paths,types,registry}.ts`, `details/{summary,node-view}.ts`.
- Web: `apps/web/src/canvas/{canvas-store,canvas-actions}.ts`, `code/code-pane.tsx`, `files/files-store.ts`.
- Snapshot: `packages/lang-core/src/registry-snapshot.ts`.
- Oracle and harness: `tools/oracle/cases/f504-*`, `packages/engine/test/edit/harness.ts`.
