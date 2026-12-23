# 0132. Route each page file to its page, with its own view mode and a page for a missing file

- Status: Accepted (agent)
- Date: 2026-12-22

## Context

ADR 0131 gives every project editor a full page. F-720 moves the parameter schema, the config files, the metro map and docs publishing onto theirs. Until now these editors read the active tab of the canvas store, and the metro map and docs publishing could only be added from dialogs in the project menu.

## Decision

1. **One routing rule** in `openFile` and `openPath`, so every way to open a file follows it: the root `nextflow_schema.json` opens Params, `assets/metro_map.mmd` Metro map, every config file Config (the root file, `conf/`, those of included pipelines and registry modules), and a samplesheet schema Samplesheet. Everything else opens in a tab on Workflow, `nf-test.config` and a subfolder's `nextflow_schema.json` included.
2. **A page never touches the tabs**, so Workflow comes back as it was. The one exception is a file tab whose file now has a page (renamed to a page's path, or left open from before): it closes when the page takes the file. The tab kinds `config` and `schema` and the metro file editor are gone.
3. **View modes are kept per file**, for the session, as they were per tab. ADR 0127 still holds: a file's first showing uses the mode last chosen, and a mode the app sets isn't remembered. G, S and C work on pages. The metro map's first mode reads "Map".
4. **A problem opens its page in Split at the place**, or in Code when that was the mode last chosen; Describe opens the form at the field.
5. **A missing file has a page** that says what the file is for, what it starts with, and one button that creates it as one undo step. When the file appears or goes, by create, undo or delete, the page changes in place. With no `nextflow.config`, Config offers an empty one.
6. **Config lists its files** when there are two or more, the root file first; a registry module's config is listed only while open. The details column with the option help shows on Config and Workflow only.
7. **Docs site** lists the four files once they exist, with links, and the one-time GitHub Pages step. With some missing it adds only those.
8. **Samplesheet** shows the one file found through the parameters, or says that having none is fine. When `nextflow_schema.json` can't be read it shows `assets/schema_input.json`, or says so if that doesn't exist. F-721 adds the rest.
9. **Parameters without a default are `required`** in a schema nf-builder creates and in the entry its fix adds, unless the type is optional or `Boolean`. `Boolean` is the exception: Nextflow 26.10.7 starts without one and uses `false`, while every other type stops with "Parameter `x` is required but no value was provided" (checked with Integer, Float, String, Path, List, Set, Map, Duration and MemoryUnit). The page lists them as required before the file is made.
10. **Below 1024 px** there are no pages. Opening a page file says that it needs a wider window, and widening shows it. This loses the read-only view of the metro map.
11. **Removed**: the map in the details pane, Add metro map… and Add docs publishing… in the project menu with their dialogs, and the Configuration button in Files. Each has its place on a page.

### What this supersedes

- ADR 0061 (config tabs), ADRs 0092 and 0096 (schema tabs and their routing).
- ADR 0071 (the Configuration button), ADR 0095 (the project menu's action), ADR 0097 (the map in the details pane), ADR 0107 points 9 and 10 (the two dialogs; the "already exists" error of Add metro map can't occur on a page that shows only without a map), ADR 0126 point 2 (their two items in the project switcher).
- ADR 0131 point 2, for the view-mode keys only: G, S and C act on pages too.
- ADR 0109 points 1, 8 and 12 (the Parameters / Samplesheet rows switch, where the badge sits, the schema details). With the details go the Groups, Parameters and Used by counts, and a samplesheet's column and required counts: the page's first line counts parameters and groups, and the Samplesheets page names the record and parameter that use its file.
- ADR 0110 points 4 to 7 and 10 (the Configuration button, the metro tab, its banner button and details).
- ADR 0127 is extended to page files.

## Consequences

- The metro map has the whole width beside the rail.
- Adding a config scope from the palette leaves Workflow for Config, as it left the canvas tab before.
- Undoing Add metro map leaves the SVG, which is written outside the history (ADR 0097); the page and the "+" still follow the `.mmd`.
- The dialogs' baselines give way to page baselines, from CI (ADR 0021).
- Spec: UX-01, UX-04, UX-16, UX-20, UX-27, UX-31, UX-70, FI-01, FI-05, FI-10, FI-13, FI-42, FI-43, FI-50 and FI-55 amended.

## Alternatives

- Keep the tabs and let the rail open them: two homes for one file, which the maintainer ruled out.
- A page tab strip for several config files: a second strip beside the Workflow page's.
- Start a new `nextflow.config` with a `manifest`: the form offers it, and an empty file promises nothing.
