# 0091. Show registry module status from `.module-info`, guard registry folders in the engine, and copy them locally as one command

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-506 (UX-32, FI-22) asks for a registry module's version, upstream link and update status, read-only registry folders and Make local copy. ADR 0055 made registry folders display-only tags and rejected a tag-only guard because canvas tabs could still edit them; ADR 0063 and ADR 0088 extended registry folders to subworkflows; ADR 0088 writes `.module-info` (Nextflow's directory checksum) on insert. The snapshot (ADR 0058) holds only each module's latest release and its pinned requires, and its bundle checksum is the registry tar.gz's, not a folder checksum. Registry versions (`0.0.0-6d1763b`) don't match nf-core's `modules.json`. Plan: `docs/plan/handoff/plan-F-506.md` (deleted on merge).

## Decision

- **Status.** `EngineApi.registryModules()` (amends ADR 0043) returns each registry folder with its recorded `.module-info` checksum and its current folder checksum. The page fetches the snapshot's latest bundle once per `name@version` and asks the engine for the checksum a fresh install would have (`installChecksum`, the insert's own code). Version = latest when the recorded checksum (or, without `.module-info`, the current one) equals that; otherwise "Unknown version", and no update claim for an untracked folder. "Modified locally" when current ≠ recorded, as `nextflow module list`. "Update available" when the latest is known and differs. Snapshot missing, live-only or unavailable states say so. Shown in the details pane and on the workflow summary's registry rows.
- **Upstream link:** `https://registry.nextflow.io/modules/<namespace>/<name>@<version>`, or without `@<version>` when unknown (it redirects to the latest); verified live on 2026-12-04. A link navigates, so ADR 0002 and QA-30 are unaffected; opened in a new tab with `noopener noreferrer`.
- **Read-only (FI-22).** `ReadOnlyReason` gains `"registry"`, worked out at render from the current folders, so tabs unlock as soon as a copy is made. Edit and Code are disabled on registry calls with the reason. One engine guard refuses any command whose patches write inside a registry folder that existed before it (refusal code `registry-read-only`); exempt are `makeLocalCopy`, deleting a whole registry folder, and `insertRegistryModule` creating a new one; undo and redo aren't guarded. `applyCommand` takes `{registryReadOnly: false}` for the corpus writer tests that run every writer over nf-core module text. Adds into a registry folder are skipped in the Add files plan (a `registry` conflict). The raw engine APIs `writeFiles` and `applyPatches`, used by imports, autosave and tests, are not guarded.
- **Make local copy** is one command, `makeLocalCopy {folder}` (AR-21), offered in the details pane and the Code pane: `modules/<ns>/<rest>` → `modules/local/<rest>`, `subworkflows/<ns>/<rest>` → `subworkflows/local/<rest>`, a fresh last segment on a clash; the top `.module-info` is dropped, nested requires keep theirs and stay registry folders (their includes still resolve, ADR 0034); every include naming the folder by registry reference or relative path is rewritten to a relative path. Refused for a nested require (copy its parent first), for a module another registry folder includes, such as a registry subworkflow including it by relative path ("<module> is used by registry module <X>; make a local copy of <X> first.", since rewriting that include would edit a registry folder), and in read-only mode (ADR 0056). The engine reports availability, so the button is disabled with the reason. Amends ADR 0075: registry folders move only through Make local copy.
- **Update** (replacing a folder with the latest release) is a new feature, F-507 (`scope-change`).

## Consequences

- Folders this app installed get an exact version; folders vendored by other tools show "Unknown version" until reinstalled. A folder newer than the weekly snapshot reads as "update available".
- Edits inside registry folders now fail in the engine whatever the UI shows; double-clicking a registry call still opens the popup, but its edits are refused.
- Checked by `e2e/registry-details.spec.ts` (F-506), oracle cases `f506-local-copy` and `f506-local-copy-subworkflow`, and engine and web unit tests.

## Alternatives

- An install checksum per module in the snapshot index: cheaper at runtime, but a snapshot format change.
- Matching `meta.yml` or `modules.json`: registry versions don't map to them.
- A tag-only read-only rule: ADR 0055 rejected it.
- Keeping the top `.module-info` in a local copy: stale, and reads as MODIFIED after the first edit.
- An Update action now: not a step of F-506; split to F-507.
