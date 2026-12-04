# nf-builder screenshots (design handover)

Captured 2026-12-04 from a production build served under `/nf-builder/` (registry fixture snapshot from `tools/registry-snapshot/test/fixtures/expected`), headless Chromium, 1440x900 at 1x unless noted. `-light` = `colorScheme: light`; `-dark` = `colorScheme: dark`.

**Dark mode:** the app has no dark theme. Every `-dark` file is pixel-identical or differs only by a few anti-aliased pixels from its `-light` twin (checked with a pixel diff). Dark shots were taken for 7 states as proof; the rest were skipped.

## Files

- 01-welcome-light.png / -dark.png: welcome screen, no project (Welcome to NF Builder, New project / From template / Import)
- 02-new-project-blank-light.png / -dark.png: New project dialog, Start blank route (name, version, docs and metro-map checkboxes, project list)
- 03-new-project-template-light.png: New project dialog, From a template route (Hello world, Samplesheet to MultiQC)
- 04-new-project-import-default-light.png: Import route, default source (Zip file), no file chosen
- 05-new-project-import-github-light.png: Import route, GitHub repository source with repository filled in
- 06-new-project-import-zip-empty-light.png: Import route, Zip file source, empty
- 07-new-project-import-zip-chosen-light.png: Zip file chosen, "Ready to review" message
- 08-new-project-import-review-light.png: Review step for a zip: import summary, expanded Skipped files, ignore list, Back/Cancel/Create
- 08b-import-report-light.png: Import report dialog after creating from the zip, with toast "Imported ... 2 files"
- 08c-new-project-github-review-light.png: Review step for a GitHub repository (mocked API, ewels/report-demo), over the welcome screen
- 08d-new-project-github-not-found-light.png: GitHub import error state (404: repo wasn't found, Open on GitHub, Change branch or tag)
- 09-project-panel-light.png: project switcher panel open (New project, Rename, Delete, Add docs publishing, Add metro map, Export all projects)
- 10-canvas-blank-light.png / -dark.png: blank-template project: canvas with only the params node (empty canvas state), entry workflow details
- 11-canvas-template-hello-world-light.png / -dark.png: Hello world template canvas overview
- 12-canvas-template-samplesheet-multiqc-light.png: Samplesheet to MultiQC template canvas overview
- 13-canvas-node-selected-details-process-light.png: process node (SAY_HELLO) selected; details pane for a process
- 14-canvas-edge-selected-light.png: edge selected, with its type label ("String · params.greeting")
- 15-context-menu-node-light.png: node context menu (Edit, Code, Copy, Delete, Auto-layout selected)
- 16-context-menu-pane-light.png: empty-canvas context menu (Paste disabled, Auto-layout all, Fit view)
- 17-tooltip-canvas-control-light.png: tooltip on the Zoom in canvas control
- 18-popup-process-configure-light.png / -dark.png: edit popup for a typed process, Configure tab
- 18b-popup-legacy-process-configure-light.png: edit popup for a legacy process (tuple/qualifier inputs), Configure tab mid-edit; details pane shows suggestions
- 19-popup-process-code-light.png: edit popup, Code tab (Monaco, Format, Show whole file)
- 21-details-workflow-summary-light.png: nothing selected: entry workflow summary in the details pane
- 22-details-subworkflow-call-light.png: subworkflow call (ALIGN) selected: workflow details with a suggestion
- 22b-subworkflow-tab-open-light.png: subworkflow opened in its own tab with breadcrumb, take/emit nodes
- 23-files-tree-light.png: Files view (tree) in the left sidebar
- 24-config-form-light.png: nextflow.config tab, Form mode
- 24b-config-split-light.png: nextflow.config tab, Split mode (form + code)
- 25-view-split-light.png: workflow tab, Split view mode (graph + code)
- 26-view-code-light.png: workflow tab, Code view mode
- 27-markdown-preview-light.png: README.md tab, Preview mode
- 28-markdown-split-light.png: README.md tab, Split mode
- 29-schema-params-rows-light.png: nextflow_schema.json builder, params rows (collapsed)
- 29b-schema-params-template-light.png: schema builder for the Samplesheet template (input param linked to samplesheet schema, Open button)
- 29c-schema-param-expanded-light.png: schema builder with one param row expanded (name, type, default, description, help, enum, pattern, format, required/hidden)
- 30-schema-samplesheet-rows-light.png: samplesheet schema (assets/schema_input.json), column rows, "Matches record Sample"
- 31-module-spec-form-light.png: meta.yml form (module spec): name, description, keywords, authors, maintainers, tools
- 32-dialog-update-meta-yml-diff-light.png: Update meta.yml from process dialog with side-by-side YAML diff
- 33a-metro-map-rendering-light.png: metro map loading state in the details pane ("Starting Python", .mmd text shown)
- 33-metro-map-details-light.png: rendered metro map in the details pane (Samplesheet template with metro map)
- 33b-metro-map-mmd-file-light.png: assets/metro_map.mmd open as a code file
- 34-problems-panel-errors-light.png: problems panel with a syntax error and a warning; canvas node "could not be parsed"
- 34b-problems-panel-warnings-light.png: problems panel, warning with a quick-fix button (Replace Channel with channel)
- 34c-problems-panel-suggestions-light.png: problems panel, Suggestions tab
- 34d-problems-panel-metro-out-of-date-light.png: problems panel with "Metro map out of date" and Regenerate…; toast "Added process NEW_PROCESS"
- 35-dialog-regenerate-metro-diff-light.png / -dark.png: Regenerate metro map dialog with diff
- 37-dialog-add-docs-publishing-light.png / -dark.png: Add docs publishing dialog
- 38-dialog-add-metro-map-light.png: Add metro map dialog
- 39-registry-search-empty-light.png: component search with no results (language and registry empty states)
- 40-loading-boot-light.png: app boot with lazy chunks held back: "Loading components…", "No project open"
- 40b-loading-boot-later-light.png: same, 1.5 s later (unchanged)
- 40c-loading-registry-light.png: "Loading registry modules…" while the registry snapshot is held back
- 41-registry-search-results-light.png: component search for "fastqc" with a registry module result
- 41b-registry-module-inserted-details-light.png: registry module inserted (clicking the result inserts it): canvas node plus registry module details (View on the registry, Make local copy), toast
- 42-canvas-error-notice-light.png: canvas with an unparsable process (red "could not be parsed" node), status bar red problem count
- 43-read-only-900-light.png: read-only mode at 900x800 (note banner, no palette or editing controls)
- 43b-read-only-600-light.png: read-only mode at 600x800, full page (canvas and details stacked)
- 44-toast-plugin-added-light.png: toast "Added plugin nf-schema@3.1.0…" with Open configuration; plugin chip strip on canvas
- 44b-toast-stacked-light.png: two stacked toasts (second raised through the app's toast hook)
- 45-dialog-rename-project-light.png: Rename project dialog
- 46-dialog-delete-project-light.png: Delete project confirmation dialog
- 47-export-light.png: Export project dialog (include layout checkbox)

## Not captured

- Dark theme: none exists, so only the 7 proof pairs above were taken.
- A "Loading canvas…" / "Laying out nodes…" placeholder: canvas and layout finish too fast to catch. Holding chunks back on boot showed only "Loading components…" and "No project open" (40, 40b).
- A real GitHub import: the sandbox has no GitHub access for the app, so the GitHub Review and error states use the e2e suite's mocked API (`e2e/github-mock.ts`, `reportRepo`). The fetchngs fixture needs `.cache/corpus`, which isn't fetched.
- Registry module details before inserting: clicking a registry search result inserts the module straight away; 41b shows the result.
- Numbers 20 and 36 are unused (the process details are in 13; the Regenerate dialog is 35).
