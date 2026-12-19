# Project file editors

Each file type has an editor. Editors that offer a form also offer the raw text (Form, Split or Code), and both go through edit commands, so undo and autosave behave the same everywhere.

## `nextflow.config`

| ID | Requirement |
|---|---|
| FI-01 | Parsed with the pack's config grammar. Each top-level scope is a collapsible card. Scopes and options come from the catalogue (`config.json`) and the plugin specs of the plugins declared in the root `nextflow.config` (ADR 0065). A config file opens in its own tab with Form, Split and Code; the form is read-only while the file has parse problems (ADR 0061). |
| FI-02 | First-class forms for `manifest`, `params`, `process` (defaults, `resourceLimits`, `withLabel` and `withName` selectors), `profiles`, `plugins`, `docker`, `singularity`, `apptainer`, `conda`, `wave`, `executor`. Other scopes get a generic key/value form typed from the catalogue. Memory and duration values are written as `8.GB` and `2.h`, strings single-quoted; a value the form can't model is shown as read-only code with "Edit in code" (ADR 0061). A scope card shows when the file has the scope or the user has just added it, and lists only the options the file sets, each with Remove, plus "Add option…"; the pack's pinned options are listed first in Add option under "Suggested", and a card with nothing set says "No options set" (ADR 0071). |
| FI-03 | "Add scope" lists every scope in the catalogue with its description. Unknown scopes and options in existing files are kept, never removed, and flagged as warnings with Nextflow's run-time wording ("Unrecognized config option …"), which `nextflow lint` 26.10 doesn't report. Plugin scopes count as unknown until their plugin's spec is loaded (ADRs 0061, 0065). Descriptions in the Add scope and Add option lists render inline code and `https` links, never HTML from the catalogue (ADR 0071). |
| FI-04 | Selecting an option shows its description, type and docs link in the right pane. The description is rendered as safe Markdown (no HTML, `https` links only), and the docs link always points under `https://docs.seqera.io/nextflow/` (ADR 0061). A plugin option's docs link is its plugin's project page when that is an `https` URL, else there is none (ADR 0065). |
| FI-05 | `includeConfig` lines are kept, and the included files open from a link in their own config tab. A dynamic or URL source is shown as external, with no link (ADR 0061). |
| FI-06 | Selectors show which processes they match (for example "used by 1 process"), counted over the processes the entry workflow invokes, matched as Nextflow does: regular expression on the whole name, `!` negates, `withName` against the declared, alias and fully qualified names, `withLabel` against any label (ADR 0061). |

## `nextflow_schema.json`

| ID | Requirement |
|---|---|
| FI-10 | Schema builder: groups of parameters, each with type, default, description, help text, enum, pattern, format, required and hidden. Drag to reorder and regroup, or move by keyboard. Built here: nf-schema-builder has no licence (see the [prior-art notes](../research/2026-11-21-prior-art.md)). Only the changed entries are rewritten; unknown keys are kept (ADR 0092). Parameters show as rows with fixed columns under group cards, each with a More menu (move, move to a group, remove) and an expanded form with one row per field; the panel bar shows the file's status, such as "Valid 2020-12" (ADR 0109). |
| FI-11 | Kept in step with the `params` block: adding or changing a parameter in one offers the matching change in the other. Mismatches are diagnostics with quick fixes. Sync covers the entry script's typed `params` block; a param rename also renames its schema entry and its reads in configs (ADR 0092). |
| FI-12 | Validated with Ajv against the JSON Schema draft the nf-schema plugin expects: 2020-12, with a validator precompiled at build time (no eval, QA-30); a draft-07 schema warns (ADR 0092). |
| FI-13 | Samplesheet schemas (`assets/schema_input.json` or the path the schema references) open in the same builder in "row" mode. Where a record type matches a samplesheet schema, mismatches between them are diagnostics. A record matches through a params-block `Channel<R>` param whose schema entry names the samplesheet schema; missing, extra, mistyped and differently required columns are diagnostics with fixes (ADR 0096). Columns show as a table with Format, Meta (nf-schema `meta`, read-only) and Required; a Parameters / Samplesheet rows control opens the other schema file (ADR 0109). |

## Module `meta.yml`

| ID | Requirement |
|---|---|
| FI-20 | Form for name, description, keywords, authors, maintainers, tools, inputs and outputs, following the registry module spec schema. A file named `meta.yml` opens in Form, Split and Code; the form is read-only while the YAML has errors and in registry folders. YAML errors, input and output count mismatches with `main.nf` and placeholder types or descriptions are reported in `ModuleValidator`'s wording (ADR 0093). The form shows a "Review update" notice only when the process's inputs or outputs differ from the file; Update from process stays in the Inputs head (ADR 0110). |
| FI-21 | "Update from process" regenerates inputs and outputs from the module's `main.nf`, as `nextflow module spec` does. The result is a diff to confirm. Only `input`, `output` and `topics` are rewritten; every other byte is kept, and old descriptions are matched by name before position (ADR 0093). |
| FI-22 | Registry module folders open read-only, with a "Make local copy" action. Editing upstream modules in place is not allowed: it breaks updates. The engine refuses any command that writes inside a registry folder ("<module> is a registry module, so it is read-only. Make a local copy to edit it."), except deleting the whole folder, Make local copy and Update (which replaces only its own folder, ADR 0094); file tabs and the Code pane show the reason. Make local copy moves the folder to `modules/local/<name>/` (`subworkflows/local/<name>/` for a registry subworkflow; a clash takes a fresh name), drops its top `.module-info`, keeps nested requires (still registry folders) and rewrites every include of it to a relative path, as one undo step; a nested require is copied only through its parent, and a module another registry folder includes only after that folder; files added into a registry folder are skipped (ADR 0091). |

## Documentation publishing

| ID | Requirement |
|---|---|
| FI-40 | When "Publish docs" is on, a new project includes `docs/usage.md` and `docs/output.md` stubs and `.github/workflows/docs.yml`. |
| FI-41 | `docs.yml` runs on pushes and on manual dispatch; its build job runs only on the default branch (`github.ref_name == github.event.repository.default_branch`). Permissions are `contents: read`, plus `pages: write` and `id-token: write` on the deploy job (ADR 0095). Steps: check out; set up Java 17 and uv; download the language server jar pinned by the pack; run `uvx nf-docs@<pinned> generate . --format html --output _site --language-server <jar>`; upload the Pages artifact; deploy. |
| FI-42 | The generated README tells the user the one-time step: Settings → Pages → Source: GitHub Actions. |
| FI-43 | Imported projects get an "Add docs publishing" action. Nothing is added to them automatically. The action is in the project menu for any open project (not in read-only); it writes only missing files, appends the README section only when the Settings → Pages line is absent, creates `README.md` when there is none, and is one undo step (ADR 0095). |
| FI-44 | The pinned versions (nf-docs, language server, actions) come from the language pack's defaults and update with the pack. |

## Metro map

| ID | Requirement |
|---|---|
| FI-50 | When "Generate metro map" is on, the app writes `assets/metro_map.mmd` in nf-metro format (ADR 0013). The title comes from `manifest.name`; Add metro map's Title field starts from it and, when changed, is written to `manifest.name` in the same step (ADR 0107). Stations are the process, workflow, agent and unresolved calls in the entry workflow. A call to a named subworkflow becomes a section (Mermaid `subgraph`) of its own calls, one level deep. Edges carry line IDs (ADR 0097). |
| FI-51 | Lines are assigned automatically: `main` along the longest path from a pipeline input to an output, then one line per remaining branch that reaches a different terminal station. Each line is the longest path to its terminal; an edge no line covers takes the lines through its target, else its source. Colours come from a fixed palette of eight that clear 3:1 contrast on both nf-metro backgrounds (ADR 0097). |
| FI-52 | The file starts with a comment marking it as generated, plus a SHA-256 of the text after that line (ADR 0097). While the hash matches, the app regenerates the file after each edit that changes the entry workflow's projection. Once it differs (hand-edited), the app stops, shows "metro map out of date" in the problems panel, and offers "Regenerate", which shows a diff before overwriting. |
| FI-53 | The app sets `manifest.diagram = 'docs/images/metro_map.svg'` in `nextflow.config`. |
| FI-54 | **If spike S5 succeeds:** the SVG is rendered in the browser with nf-metro under Pyodide (in a worker, lazy-loaded) and written to `docs/images/metro_map.svg`. **Otherwise:** the project gets `.github/workflows/metro-map.yml`, which renders the SVG with the pinned nf-metro whenever the `.mmd` changes and commits it. Either way, the README embeds the SVG, unless "Show it in the README" was turned off when the map was added (ADR 0107). S5 succeeded: Pyodide and the wheels are pinned and served from the app's own origin, the SVG is re-rendered when it is stale, and a project without a map loads none of it (ADR 0097). |
| FI-55 | The details pane, with nothing selected on the entry workflow, shows the rendered map (or the `.mmd` text if no SVG exists yet). The `.mmd` is edited in the Code mode of its tab. `assets/metro_map.mmd` opens in its own tab with Preview, Split and Code, opening in Preview unless the user last chose Split or Code (ADR 0127): the stored SVG with zoom and download, an out-of-date banner with Regenerate…, and a drawing state (ADR 0110). |

## Other files

| ID | Requirement |
|---|---|
| FI-30 | `README.md` and other Markdown (`.md`, `.markdown`) open in Preview, or in Split or Code when the user last chose it (ADR 0127), with Split and Code. The preview renders GitHub-flavoured Markdown, raw HTML included, and is sanitised: no scripts, styles, frames, forms or event handlers; external links open in a new tab with `noopener`; links to project files open them; only `data:` images and the project's own `.svg` files (read from the project and shown through a revoked `blob:` URL) are shown and others appear as their alt text, so the preview makes no requests (ADR 0059). |
| FI-31 | `.nf` files with no workflow (function libraries, record definitions) open in Monaco, with an outline of their declarations in the details pane. Each declaration is listed with its kind, name and line; selecting one shows it in the code (ADR 0059). A record, a function (unless another of the same name is declared) and an include also have an Edit button that opens the edit popup at their Configure form (not in read-only; ADR 0085). |
| FI-32 | Everything else that is text opens in Monaco, highlighted by extension; unknown extensions, HTML and SVG open as plain text and are never rendered (ADR 0059). Projects hold binary files from the import routes (IO-12, ADR 0089): the Files view lists them with a "Binary" label and their size, and they can be moved, renamed and deleted, but opening one shows a notice ("<name> is a binary file. nf-builder keeps it and exports it unchanged but can't open it.") instead of an editor. |
