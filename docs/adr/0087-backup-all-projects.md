# 0087. Back up every project to one zip with a versioned manifest, and restore it through Import as new projects

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

IO-04 asks for "Export all projects" as one backup zip, and for Import to accept it back. ADR 0045 makes the backup the way to move projects to another origin; ADR 0057 adds `ProjectMeta.source`, which a backup must carry; ADR 0062 gives the single-project export (`zipProject`, `exportFileName`, one folder per project) that a backup should reuse; ADR 0053 sets the import limits and refusal codes; ADR 0071 already made the header's Import open the New project dialog on its Import route. Plan: `docs/plan/handoff/plan-F-406.md` (deleted on merge; settled in the handoff README).

## Decision

- **Format v1.** A backup zip holds `nf-builder-backup.json` (format version, export time, one entry per project: id, name, pack version, source, timestamps, folder) and one folder per project laid out as ADR 0062's single export, layout sidecar included. Readers refuse a newer major format version and ignore unknown fields. This is a new exported format.
- **Export all** is an item in the project switcher (works with no project open; amends ADR 0045's switcher list). It flushes the open project first and refuses with the save error if that fails. The file is `nf-builder-backup-YYYY-MM-DD.zip` (local date). The dialog warns when the backup is over IO-12's whole-zip limits (20,000 entries, 200 MB) and notes that files skipped at import are missing. Hidden in read-only mode (ADR 0056).
- **Restore** goes through the Import route's zip picker, which recognises a backup by its manifest; there is no separate button. Every project is added as a new project with a new id (duplicates allowed, ADR 0045), keeping `createdAt`, `updatedAt` and `openedAt`; a report lists what was restored and skipped. IO-12's limits and text check apply unchanged (QA-32's bounds stay); files over 1 MB are skipped and listed.
- `ProjectSource` moves into `@nf-builder/sources` (`backup/format.ts`) and `apps/web` re-exports it, so the backup and the database share one type. No dependency-cruiser rule changes.
- A backup dropped on the canvas still adds its files to the open project (F-210); unchanged in v0.1.

## Consequences

- Projects can move between origins and browsers. A workspace over the IO-12 limits produces a backup that can't be restored whole; the dialog says so.
- Binary files (F-407) need the backup to carry bytes; whichever of F-406 and F-407 lands second adds it.
- Checked by `e2e/backup.spec.ts` (F-406) and the sources and web unit tests.

## Alternatives

- A dedicated "Restore backup" picker: a second import path for one case.
- Export all in the Export dialog: needs an open project.
- Undated file name (as ADR 0062): repeated backups overwrite each other in Downloads.
- Overwrite or skip projects by id on restore: destructive or surprising across origins.
- Raised whole-backup limits: weakens QA-32's zip-bomb bounds.
