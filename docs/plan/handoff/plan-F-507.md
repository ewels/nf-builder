# F-507 plan: update a registry module

I read the feature, UX-32, IO-32, ADRs 0088 and 0091, the F-504 and F-506 code (insert command, plan, checksum, status, guard, `makeLocalCopy`, details pane, registry status, files store, `insertFromRegistry`), their unit tests, the oracle goldens and `e2e/registry-details.spec.ts`. Worktree: `/home/user/wt-F-507`.

## Facts that shape the plan

- **`bundlePatches` does not exist.** The feature note asks to reuse it. The code that is really there is `collectBundle` + `addModuleInfos` (inlined in `insertRegistryModule`) and `installFiles` / `installChecksum` in `/home/user/wt-F-507/packages/engine/src/registry/checksum.ts`. The plan pulls these out into one helper.
- **The e2e snapshot holds one release per module:** `/home/user/wt-F-507/tools/registry-snapshot/test/fixtures/expected/registry/modules/nf-core/fastqc/0.0.0-6d1763b.json`. A real older release exists. I checked the live registry on 2026-12-04:
  - `GET /api/v1/modules/nf-core%2Ffastqc/releases` lists `0.0.0-ce17375` (tar `sha256:563ee31ecdc2df9925ef8386aa320a197886cc3742eb7100a5b809901ae33b5f`) just before `0.0.0-6d1763b`.
  - I downloaded and diffed both tarballs. The only differences are:
    - 6d1763b's `main.nf` starts with 3 extra lines (two `//` licence comment lines and a blank line);
    - `meta.yml` line 106 reads `version: "0.0.0-ce17375"` instead of `version: "0.0.0-6d1763b"`.
  - `tests/` and `.conda-lock/` are identical, and the ports are identical.
  - So the older bundle can be the 6d1763b fixture with those two text changes. And updating it gives exactly the existing oracle case `f504-insert-fastqc`.
- **The e2e needs no extra snapshot.** The start state is written straight into the project with `openStoredFixture(page, name, dir)` (`e2e/history.ts`), from a new oracle case `f507-older-fastqc`. The update then fetches the real latest bundle from the fixture snapshot.
- **The existing status already covers most of this.** `registryStatus` gives `update` for tracked, top-level folders that aren't the latest (it is non-null even when the folder is modified), and `update: null` for untracked or nested folders. A folder's checksum covers its nested requires, so an edited require shows the top folder as modified.
- **The engine guard has no exemption for update yet.** `registryGuard` exempts only `makeLocalCopy` deletes and `deleteFile`. `applyCommand`'s `vendored` set lists only create patches of insert and copy.
- **Replacing files needs no new patch kind.** `applyPatches` allows one patch per path; `create` over an existing file throws; `edit` on a binary throws. So files in both releases become `edit`s (via `diffText`), removed files become `delete`s and new files become `create`s.

## 1. Files

**`/home/user/wt-F-507/packages/lang-core/src/edit.ts`** (change)
```ts
/** Replace an unmodified, tracked registry folder with a fresh install of `bundle` (F-507, UX-32, IO-32, ADR 0094). */
export interface UpdateRegistryModule {
  readonly kind: "updateRegistryModule";
  /** The registry folder, such as `modules/nf-core/fastqc`. */
  readonly folder: string;
  /** The release to install, pinned requires resolved (the page fetches it from the snapshot). */
  readonly bundle: BundleFiles;
}
```
Add it to the `EditCommand` union and to `EDIT_COMMAND_KINDS`.

**`/home/user/wt-F-507/packages/engine/src/registry/checksum.ts`** (change)
- `export function installFilesAt(bundle: BundleFiles, folder: string): Map<string, string>` is `collectBundle` + `addModuleInfos`.
- `installFiles(bundle)` becomes `installFilesAt(bundle, "")`.
- `insertRegistryModule` uses `installFilesAt`. This is the "bundlePatches" reuse.

**`/home/user/wt-F-507/packages/engine/src/edit/commands/insert-registry-module.ts`** (change)
- Extract `export function definedNames(path: string, text: string, parser: SourceParser): Set<string> | null` from the inline loop (null when the text doesn't parse as a script).

**`/home/user/wt-F-507/packages/engine/src/edit/commands/update-registry-module.ts`** (new)
```ts
/** The folder and the files a fresh install writes there, or throws the refusal the command would give. */
export function updateTarget(state: EditState, command: UpdateRegistryModule):
  { folder: RegistryFolder; files: Map<string, string> };
export function updateRegistryModule(state: EditState, command: UpdateRegistryModule): TextPatch[];
```
Refusals are code `invalid`; every message ends "Nothing was changed.":
1. Not a registry folder.
2. Nested in another registry folder: "<module> is part of <outer>; it is updated with it."
3. No `.module-info` (untracked).
4. Current ≠ recorded (modified locally).
5. `bundle.name !== folder.module`.
6. `installChecksum(bundle) === recorded`: "already at <version>".
7. The folder holds a binary file at a path the new release writes as text.
8. A name some file outside the folder includes from `<folder>/main.nf` is no longer defined by the new `main.nf` (see open point 2).

Patches: an `edit` (via `diffText`) for each path in both, a `delete` for each path only in the old folder (nested require folders included), a `create` for each new path. Files outside the folder are never touched, so no include changes.

**`/home/user/wt-F-507/packages/engine/src/edit/guards.ts`** (change)
- `registryGuard` exempts every patch under `${command.folder}/` when `command.kind === "updateRegistryModule"`. Other registry folders stay protected.

**`/home/user/wt-F-507/packages/engine/src/edit/apply.ts`** (change)
- Dispatch `updateRegistryModule`.
- For this kind, the `vendored` set holds every create and edit path, so these files are exempt from AR-24 and LA-13.

**`/home/user/wt-F-507/packages/engine/src/history/labels.ts`** (change)
- Label: `Update module <bundle.name> to <bundle.version>`.

**`/home/user/wt-F-507/packages/engine/src/registry/status.ts`** (change)
- `RegistryStatus` gains `readonly updateBlock: string | null`: why no Update is offered although the folder isn't known to be the latest. Set when:
  - tracked and modified and the latest is known: "Modified locally: Update would discard the changes. Make a local copy to keep them.";
  - untracked and the latest is known but not matched: "No .module-info, so local changes can't be ruled out: Update isn't offered.";
  - otherwise null. A nested folder keeps `nestedIn`.
- Add `export const canUpdate = (s: RegistryStatus): boolean => s.update !== null && s.updateBlock === null;`

**`/home/user/wt-F-507/packages/engine/src/index.ts`** (change)
- Export `canUpdate`, plus `installFilesAt` if the web side needs it.

**`/home/user/wt-F-507/apps/web/src/registry/registry-status.ts`** (change)
- The per-`name@version` cache holds `{ files: BundleFiles; checksum: string } | null` instead of only the checksum.
- Add `release(name: string, version: string): Promise<{ files: BundleFiles; checksum: string } | null>` to `RegistryStatuses`, and export the shared instance's `release`.

**`/home/user/wt-F-507/apps/web/src/files/files-store.ts`** (change)
- `updateRegistryModule(folder: string, bundle: BundleFiles, at: CreateAt): Promise<string | null>` goes through `change()`, with toast `Updated <module> to <version>.` and Undo.

**`/home/user/wt-F-507/apps/web/src/registry/registry-update.ts`** (new)
```ts
export async function updateRegistryFolder(status: RegistryStatus): Promise<void>
```
- Refuses in read-only.
- Fetches `release(status.module, status.latest)`.
- On a failed fetch, toasts "Couldn't update <module>: the registry snapshot has no bundle for <version>. Nothing was changed."
- Otherwise calls `filesStore.updateRegistryModule`.

**`/home/user/wt-F-507/apps/web/src/details/registry-details.tsx`** (change)
- New prop `onUpdate?: () => void`.
- Renders `<button data-action="update-registry-module">Update to <latest></button>` when `canUpdate(ready) && !readOnly && onUpdate`.
- When `ready.updateBlock` is set, renders it as a `.details-note` (shown in read-only too); no button.

**`/home/user/wt-F-507/apps/web/src/details/details-pane.tsx`** (change)
- Pass `onUpdate` for the callee's folder when it is top-level (`nestedIn === null`).

**Fixtures and config**
- `/home/user/wt-F-507/packages/engine/test/edit/fixtures/registry-older/nf-core/fastqc/0.0.0-ce17375.json` (new): snapshot format 1, `checksum` as above, files as described.
- `/home/user/wt-F-507/packages/engine/test/edit/registry-bundles.ts` (change): `olderBundleOf("nf-core/fastqc"): BundleFiles`.
- `/home/user/wt-F-507/tools/oracle/cases/f507-older-fastqc/` (new, generated by the golden test) and its `cases.yaml` entry: `lint: {expect: ok}`, `run: {expect: error, output: ["Input tuple does not match tuple declaration"]}`, as `f504-insert-fastqc`.
- `/home/user/wt-F-507/biome.json` (change): ignore `tools/oracle/cases/f507-*/modules/nf-core` and `f507-*/nextflow_schema.json`.

**Docs**
- `/home/user/wt-F-507/docs/adr/0094-update-registry-module.md`, listed in `docs/adr/README.md`.
- Spec UX-32: Update, plus the reasons it isn't offered.
- Spec IO-32: Update replaces an unmodified folder with a fresh install, requires included, nothing outside the folder touched.
- `features.json` (`passes`, `notes`) and `progress.md`.

## 2. Tests (written first)

**`/home/user/wt-F-507/packages/engine/test/edit/update-registry-module.test.ts`** (new). It inserts `olderBundleOf` with `insertRegistryModule`, then:
- "F-507 step 1 IO-32: Update replaces an older nf-core/fastqc with 0.0.0-6d1763b: the files equal a fresh insert of the latest byte for byte, `.module-info` included, and main.nf is untouched". It compares against a second state that inserted `bundleOf`.
- "F-507 step 1: one command, one inverse: applying the inverse restores the older folder byte for byte".
- "F-507 step 2 UX-32: a folder modified locally is refused (raw `writeFiles` edit of main.nf), the message says Modified locally and nothing changes".
- "F-507 IO-32: an edited nested require makes the parent modified, so Update is refused".
- "F-507: an untracked folder (no `.module-info`) is refused".
- "F-507: a nested require folder (nf-core/samtools/merge under bam_applybqsr) is refused: updated with its parent".
- "F-507: a folder already at the bundle's release is refused".
- "F-507: a bundle for another module is refused".
- "F-507 IO-32: requires that change between releases". Use a synthetic older `nf-core/bam_applybqsr` whose requires are `samtools/merge` with an extra file, plus a dropped require. After update, the dropped nested folder is deleted, the changed one is rewritten, and every nested `.module-info` equals a fresh insert's.
- "F-507: a release whose main.nf no longer defines an included name is refused, naming the name and the includer". Synthetic: the bundle's `main.nf` defines `FASTQC_NEW`.
- "F-507: a port change in the new release is applied; the caller gets diagnostics, not a refusal". Synthetic: an extra input; assert ok, and `errorsOf` is non-empty or the same as before.

**`/home/user/wt-F-507/packages/engine/test/edit/registry-guard.test.ts`** (add)
- "F-507 FI-22: updateRegistryModule writes only inside its own folder; a patch into another registry folder is still refused". Drive `registryGuard` with a hand-made patch list.

**`/home/user/wt-F-507/packages/engine/test/registry/status.test.ts`** (add)
- "F-507 UX-32: modified + newer latest → update set, updateBlock says Modified locally, canUpdate false".
- "F-507: untracked and not the latest → updateBlock says no .module-info".
- "F-507: tracked, unmodified, older → canUpdate true".
- "F-507: nested → no update, no updateBlock".

**`/home/user/wt-F-507/packages/engine/test/registry/checksum.test.ts`** (add)
- "F-507: installFilesAt(b, folder) equals installFiles(b) re-rooted at folder".

**`/home/user/wt-F-507/packages/engine/test/edit/registry-bundles.test.ts`** (new, provenance)
- "F-507: the 0.0.0-ce17375 fixture differs from 0.0.0-6d1763b only in main.nf's 3-line licence header and meta.yml's version line" (records where the fixture came from).

**`/home/user/wt-F-507/packages/engine/test/history/labels.test.ts`** (add)
- "F-507: updateRegistryModule is labelled Update module nf-core/fastqc to 0.0.0-6d1763b".

**`/home/user/wt-F-507/packages/engine/test/edit/oracle-goldens.test.ts`** (add entries; add F-507 and IO-32 to the shared test name)
- `"template-hello-world -> f507-older-fastqc"`: `insertFastqc` with `olderBundleOf`, `addFastqcCall`, `connectGreeting`.
- `"f507-older-fastqc -> f504-insert-fastqc"`: one `updateRegistryModule` step with `bundleOf("nf-core/fastqc")`. The existing case is the expected result.

**`/home/user/wt-F-507/apps/web/test/registry-details.test.tsx`** (add)
- "F-507 step 1 UX-32: Update to <latest> is rendered when canUpdate, calls onUpdate, absent in read-only".
- "F-507 step 2 UX-32: modified → no Update button, the updateBlock note is shown".
- Update the `status()` helper with `updateBlock: null`.

**`/home/user/wt-F-507/apps/web/test/registry-status.test.ts`** (add)
- "F-507: release(name, version) returns the resolved bundle and the same checksum the status used, fetched once".

**`/home/user/wt-F-507/apps/web/test/files-store.test.ts`** (add)
- "F-507: updateRegistryModule applies one command, toasts Updated … with Undo, and toasts the refusal message on failure".

**`/home/user/wt-F-507/e2e/registry-update.spec.ts`** (new, Chromium only, like F-506)
- "F-507 step 1 UX-32 IO-32: a folder holding an older release: Update replaces it with the latest in one undo step, and the details show the new version":
  - `openStoredFixture(page, "Registry update", <cases>/f507-older-fastqc)`, then select `main.nf#/FASTQC@1`;
  - the version shows "Unknown version" and the note "Update available: 0.0.0-6d1763b";
  - click "Update to 0.0.0-6d1763b"; `projectFiles` polls equal to `caseFiles("f504-insert-fastqc")`; `undoCount` is +1;
  - `.details-registry-version` reads "Version 0.0.0-6d1763b", with no Update button;
  - one Undo makes `projectFiles` equal `caseFiles("f507-older-fastqc")`;
  - no CSP violation and no console error (`watchForCspViolations`).
- "F-507 step 2 UX-32: a folder modified locally offers no Update and says why":
  - same start, then a raw `writeFiles` edit of `modules/nf-core/fastqc/main.nf`;
  - the details show "Modified locally" and the updateBlock note, and the Update button count is 0;
  - `applyOutcome(page, {kind: "updateRegistryModule", folder, bundle})` (bundle read in Node from the snapshot fixture) is `ok: false` with the modified message, and the files are unchanged.
- "F-507 F-703: in read-only the Update button is absent": resize to NARROW, then the `READ_ONLY_ALLOWED` check as in F-506.

**Oracle**
- New case `f507-older-fastqc` (lint ok, stub run fails with the recorded tuple-arity error). The update result is the existing `f504-insert-fastqc` case.
- Optional local check: in a scratch dir, `pnpm nextflow -- module install nf-core/fastqc` for the old release, then `module list`, and compare its `.module-info` checksum with the golden's.

## 3. Tasks (one builder run each)

1. **Older fixture and checksum refactor.** Add the ce17375 JSON, `olderBundleOf`, the provenance test, `installFilesAt` with its test, and `definedNames`. Insert switches to `installFilesAt` with no behaviour change.
   Proof: `pnpm --filter @nf-builder/engine test -- checksum registry-bundles insert-registry-module` then `pnpm check`.
2. **Command type, engine command, guard, apply, label.** Write the tests in `update-registry-module.test.ts`, `registry-guard.test.ts` and `labels.test.ts` first, then the code.
   Proof: `pnpm --filter @nf-builder/engine test -- update-registry-module registry-guard labels apply` then `pnpm check`.
3. **Status.** `updateBlock` and `canUpdate`, with the status tests. Fix the `RegistryStatus` literals in the web tests.
   Proof: `pnpm --filter @nf-builder/engine test -- status` then `pnpm check`.
4. **Goldens and oracle case.** Add both golden entries, generate `f507-older-fastqc` with `pnpm --filter @nf-builder/engine test -- oracle-goldens -u`, check that the second golden matches `f504-insert-fastqc` with no change, then add the `cases.yaml` entry and the `biome.json` ignore.
   Proof: `pnpm --filter @nf-builder/engine test -- oracle-goldens` (without `-u`), `pnpm check`, and `pnpm oracle` locally if Java is present (CI job `oracle` otherwise).
5. **Web.** The `release` cache, `filesStore.updateRegistryModule`, `registry-update.ts`, the details view and pane wiring, with their unit tests.
   Proof: `pnpm --filter web test -- registry-details registry-status files-store` (use the real package name from `apps/web/package.json`) then `pnpm check`.
6. **e2e.** `e2e/registry-update.spec.ts`.
   Proof: `PW_CHROMIUM_EXECUTABLE=… pnpm test:e2e -- --grep F-507` and `pnpm test:e2e -- --grep F-506` (no regression).
7. **Docs.** ADR 0094 (Accepted (agent)), the README row, the UX-32 and IO-32 text, `features.json` `passes: true` plus a "Verified" note, and `progress.md` Decisions.
   Proof: `pnpm check` (ADR lint and `features.json` validation).

## 4. Open points (each has a recommendation)

1. **"Offers no Update and says why": hidden or disabled?** Recommend **not rendered**, with the reason as a note. The step wording says "offers no Update", and the UX-32 spec text should say so. Make local copy is disabled-with-reason, so this differs from it; record the difference in ADR 0094.
2. **A new release no longer defines a name the project includes.** Recommend **refusing** it, naming the include and the file. The include would break in files the command doesn't touch, and the AR-24 guard only checks files the command changes, so nothing else would catch it.
3. **Port changes that break existing connections.** Recommend **diagnostics only**, no refusal and no extra message. The update is what the user asked for; lint and tuple-arity report the effects; it matches `nextflow module install`.
4. **Untracked folders.** The feature says refuse. Recommend the engine refuses and the UI shows the "no .module-info" note. This only shows when the snapshot release is known and doesn't match, so there is no claim beyond ADR 0091.
5. **Nested requires.** Recommend they are updated only with their outermost registry folder. The command refuses a nested folder, matching ADR 0091's copy rule and the existing `update: null`.
6. **Where Update appears.** Recommend the details pane only. Not on summary rows or the Code pane's read-only banner; adding it to the banner is a later option.
7. **Binary files.** A release with binary files is already refused by `collectBundle`. An old folder with a binary file at a path the new release writes as text is refused, since there is no delete+create on one path. Recommend accepting both as v0.1 limits.
8. **Plugins** (F-505 note): out of scope; no change.
9. **"Ask first" items, decide and record in ADR 0094:**
   - an edit-command union change (the engine API surface, as ADR 0091 amended ADR 0043);
   - a new oracle case;
   - the `biome.json` ignore;
   - a new committed test fixture derived from a real registry release (checksum and source URL recorded in ADR 0094).

   There is no new dependency, no package-boundary change, no change to a stored or exported format (`.module-info` is written as on insert), no workflow change and no `features.json` scope change.
10. **Possible extra, out of scope:** `meta.yml` carries `version:` in these releases, which could name an "Unknown version" folder. Not asked for; leave it unless you want a follow-up note.

No upstream bugs found, so numbers 45–47 are unused.

## 5. Decisions (main session, 2026-12-04)

- Open-point recommendations 1–9 are all accepted.
- Point 10 is not done; it becomes a follow-up note only.
- The decisions are recorded in ADR 0094.
