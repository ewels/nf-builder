# 0094. Update an unmodified registry folder to the snapshot's latest release as one command

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-507 (UX-32, IO-32) was split from F-506 (ADR 0091): the details pane already says "Update available" when a tracked folder's `.module-info` differs from a fresh install of the snapshot's latest release, but offers no way to install it. The snapshot (ADR 0058) holds only the latest release of each module, so the update target is always that release. Insert (ADR 0088) already computes the files a fresh install writes and their `.module-info`. Plan: `docs/plan/handoff/plan-F-507.md` (deleted on merge).

## Decision

- **Command.** `updateRegistryModule {folder, bundle}` (AR-21, amends ADR 0043's command list and ADR 0091's guard exemptions and details pane) replaces the folder's files with a fresh install of `bundle` at the same path: the same files and `.module-info` as an insert (`installFilesAt`, shared with insert), pinned requires vendored again under the folder's `modules/`, files only in the old release deleted (nested require folders included). Files outside the folder are never touched, so includes and calls stay as written. One undo step. Label "Update module <name> to <version>".
- **Refusals** (code `invalid`, each ending "Nothing was changed."): not a registry folder; a nested require ("updated with" its outermost folder, as ADR 0091's copy rule); no `.module-info` (untracked: local changes can't be ruled out); modified locally (current checksum ≠ recorded; an edited nested require counts, as the checksum covers it); a bundle for another module; already at that release; a binary file at a path the new release writes as text; a new `main.nf` that no longer defines a name another file includes from it (that include would break in a file the command doesn't touch, which the AR-24 guard can't see).
- **Port changes** between releases are applied; the caller's connections are reported by the usual diagnostics, not refused, as `nextflow module install` does.
- **Engine guard.** The registry guard (ADR 0091) exempts patches under the update's own folder; other registry folders stay protected. The update's created and edited files are vendored text, exempt from AR-24 and LA-13 like an insert's.
- **UI.** The details pane renders "Update to <version>" only when the folder is tracked, top-level, unmodified and not the latest, and never in read-only mode (ADR 0056). When an update exists but is blocked, there is no button and a note says why: "Modified locally: Update would discard the changes. Make a local copy to keep them." or, for an untracked folder whose content isn't the latest, that it has no `.module-info`. This differs from Make local copy, which is disabled with its reason: the step asks that a modified folder "offers no Update". Update is offered in the details pane only, not on summary rows or the Code pane banner.
- **Fixture.** The e2e and unit tests use an older nf-core/fastqc release, `0.0.0-ce17375` (registry tar `sha256:563ee31ecdc2df9925ef8386aa320a197886cc3742eb7100a5b809901ae33b5f`, listed by `https://registry.nextflow.io/api/v1/modules/nf-core%2Ffastqc/releases` on 2026-12-04). It differs from the snapshot fixture's `0.0.0-6d1763b` only in `main.nf`'s three-line licence header and `meta.yml`'s `version:` line; a provenance test records that. Oracle case `f507-older-fastqc` holds it; updating it gives `f504-insert-fastqc` byte for byte.

## Consequences

- An unmodified folder installed by this app can follow the snapshot with one click and one undo. Modified or untracked folders must go through Make local copy or Code, so local work is never discarded silently.
- Binary-file bundles stay refused (ADR 0088), and a binary file in the old folder at a path the new release writes as text is refused too; both are v0.1 limits.
- Registry versions (`0.0.0-<sha>`) can't be ordered, so a folder newer than the weekly snapshot (ADR 0091) is offered "Update to" the snapshot's older release. Accepted for v0.1: the snapshot is the only release source, and the update is one undo step.
- Plugins (F-505) are unchanged.
- Checked by `e2e/registry-update.spec.ts` (F-507), engine unit tests, the property harness (with an insert prelude) and the oracle case.

## Alternatives

- A disabled Update button with the reason: the step says a modified folder offers no Update.
- Updating a modified folder with a three-way merge: no base release is available in the snapshot.
- Rewriting includes when a name disappears: edits files the user owns for a registry change; refusing is clearer.
- Updating nested requires on their own: their parent pins them, so they move with it.
