# 0133. Manage any number of samplesheet schemas from one page

- Status: Accepted (agent)
- Date: 2026-12-23

## Context

ADR 0096 knows one samplesheet schema: the first a parameter names, or `assets/schema_input.json`. A pipeline can have none, or several under any name. `updateSchema` can't write the `schema` key that links a parameter to its file, and ADR 0096 deferred making a schema from a record. The maintainer asked for one page that covers all of it (issue 132).

## Decision

1. **The Samplesheet page lists two groups**: files that a parameter names with a `schema` key, then files that no parameter names. Unlinked files are JSON files of `type: array` with `items`, except in `.nf-builder/`, registry modules and included pipelines. A name that isn't a file in the project shows as missing or as outside the project.
2. **Three commands, one undo step each.** `CreateSamplesheet` writes a new file, blank or with the columns of the parameter's record, and links it. `LinkSamplesheet` names an existing `.json` file, or moves the link from another parameter. `UnlinkSamplesheet` removes the key and keeps the file. No command overwrites a file. Each changes only the `schema` key of an existing entry.
3. **A parameter that names another file is never repointed silently.** The engine refuses, and the page offers it disabled with the file it uses.
4. **With no `nextflow_schema.json`**, creating or linking makes one with every parameter of the script, as Create schema does (ADR 0132). A new string entry also gets `format: file-path`, which nf-schema asks for beside `schema`.
5. **Any parameter whose type can name a file can be chosen**: a path, a string, a channel, or a collection of anything but numbers and flags. Columns come from a record's fields by ADR 0096's rules; a type it doesn't compare becomes a plain string. No `meta` key is written.
6. **`samplesheets()`** is a new engine query, which gives the page both groups, the parameters and the record each file matches.
7. **Unlinked schemas are checked too**: `schemaKind` and `schemaView` accept them, so they open on the page, and their problems show in the panel.
8. **When `nextflow_schema.json` can't be read** the links aren't known, so every file lists as not linked and stays editable. Creating, linking and unlinking are refused until it is fixed.
9. **The file being shown stays** when an edit makes it something else than a samplesheet schema, with a line that says so, instead of the page jumping to another file. A file of a registry module or an included pipeline stays after it is unlinked, and can be linked again from there, but isn't listed.
10. **A `schema` value that isn't text** has a row like a name outside the project, so that it can be unlinked.

This amends ADR 0096 (one conventional path, routing, and what it deferred), ADR 0109 point 1 (the switch between parameters and rows), ADR 0132 point 8, and the command and query lists of ADR 0043.

## Consequences

- An unlinked draft-07 file gives a warning it didn't give before, so that the page's badge and the problems panel agree. None of the pinned pipelines has an unlinked schema.
- Linking an existing entry leaves its `format` alone, even when nf-schema wants `file-path`.
- Renaming a linked file in Files doesn't update the key; the page then shows it as missing.
- Oracle case `f721-samplesheets` has two linked schemas and one unlinked.

## Alternatives

- A `schema` field in the parameter form: every parameter edit would carry it, and creating a file would be a second step.
- Move a taken parameter's link without asking: it would drop a check nobody chose to drop.
- Show only linked files: a schema made by hand would look lost.
