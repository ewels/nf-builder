# Architecture decision records

Process: [0001](0001-record-decisions-as-adrs.md). Template: [template.md](template.md). Until the first code is merged, ADRs are rewritten in place; after that, superseded.

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-decisions-as-adrs.md) | Record decisions as ADRs | Accepted |
| [0002](0002-browser-only-app.md) | Browser-only static app, projects stored in IndexedDB | Accepted |
| [0003](0003-stack-and-repo-layout.md) | TypeScript and React in a pnpm monorepo with tool-enforced boundaries | Accepted |
| [0004](0004-files-are-the-source-of-truth.md) | Files are the source of truth, and code is never lost | Accepted |
| [0005](0005-use-nextflows-own-sources.md) | Use Nextflow's own grammar, definitions and formatter | Accepted |
| [0006](0006-language-packs-per-version.md) | One language pack per Nextflow version; 26.10 only at launch | Accepted |
| [0007](0007-typed-by-default.md) | Typed by default; legacy code accepted and editable | Accepted |
| [0008](0008-canvas-model.md) | Canvas model: fixed node kinds, chain nodes, layout in a sidecar | Accepted |
| [0009](0009-registry-and-github-access.md) | Read the registry and GitHub straight from the browser, with a snapshot fallback | Accepted |
| [0010](0010-language-server-spike.md) | Try the official language server in the browser; never depend on it | Superseded by 0026 |
| [0011](0011-testing-with-real-pipelines-and-nextflow.md) | Test against real pipelines, with real Nextflow and nf-docs as oracles | Accepted |
| [0012](0012-agent-workflow.md) | Agents work one feature per session against a fixed feature list | Accepted |
| [0013](0013-nf-docs-integration.md) | Write docs in nf-docs format, generate an nf-metro map, publish to GitHub Pages | Accepted |
| [0014](0014-security-headers.md) | Serve a strict, one-line security header set from netlify.toml | Superseded by 0040 |
| [0015](0015-ci-checks.md) | Run every check on each pull request in one CI workflow | Accepted (agent) |
| [0016](0016-scope-guard-and-smoke.md) | Guard features.json scope in CI and keep a one-minute smoke run | Accepted (agent) |
| [0017](0017-corpus-fetch.md) | Fetch the corpus by commit SHA with git and cache it in Actions | Accepted (agent) |
| [0018](0018-parallel-features-and-local-nextflow.md) | Allow parallel features and local Nextflow runs | Accepted |
| [0019](0019-nextflow-oracle.md) | Run the Nextflow oracle from the pinned release, locally and in CI | Accepted (agent) |
| [0020](0020-parser-and-catalogue-generation.md) | Generate the parser with antlr-ng and the catalogue from the language server jar | Accepted (agent) |
| [0021](0021-app-shell-layout.md) | Hand-roll the resizable shell and keep its layout in localStorage | Accepted (agent) |
| [0022](0022-s3-spike-local.md) | Run spike S3 locally, with its own header set and no CI job | Accepted (agent) |
| [0023](0023-s4-probe.md) | Probe cross-origin access from the deployed site with a Playwright-driven page | Accepted (agent) |
| [0024](0024-spike-s5-self-hosted-pyodide.md) | Run spike S5 as a local test page with pinned, self-hosted Pyodide | Accepted (agent) |
| [0025](0025-palette-overlay.md) | Keep the palette overlay in YAML, generate JSON for the pack | Accepted (agent) |
| [0026](0026-no-language-server-in-v0-1.md) | Keep the CheerpJ language server out of v0.1 | Accepted (agent) |
| [0027](0027-ast-conventions.md) | Share AST conventions across scripts and configs, and attach comments as nf-lang does | Accepted (agent) |
| [0028](0028-palette-data-path.md) | Load the palette from the pack and the catalogue lazily | Accepted (agent) |
| [0029](0029-relax-qa-03.md) | Let opening a large project take longer, as long as the app stays responsive | Accepted |
| [0030](0030-trim-v0-1-scope-and-gates.md) | Defer private GitHub import and report the timing budgets instead of gating them | Accepted |
| [0031](0031-docs-only-changes-to-main.md) | Push docs-only changes straight to main | Accepted |
| [0032](0032-printer-known-differences.md) | Print as `nextflow lint -format` does, except where its output is broken | Accepted (agent) |
| [0033](0033-declaration-fallback-and-source-file.md) | Fall back per declaration, print untouched code from its source, and load the parser lazily | Accepted (agent) |
| [0034](0034-include-resolution-and-incremental-model.md) | Resolve includes as nf-lang 26.10 does, and re-model a changed file and its direct dependants | Accepted (agent) |
| [0035](0035-registry-snapshot.md) | Build the registry snapshot in a scheduled workflow and publish it through a snapshot branch | Superseded by 0041 |
| [0036](0036-projection-node-keys-and-types.md) | Project typed workflows into plain-data graphs with name-based node keys and Channel/Value types | Accepted (agent) |
| [0037](0037-code-nodes-and-free-variables.md) | Wire code nodes to the variables they read and write | Accepted (agent) |
| [0038](0038-legacy-projection.md) | Project legacy dataflow forms, including aliases and dataflow conditionals | Accepted (agent) |
| [0039](0039-edit-commands.md) | Apply edits as text patches with inverses, reprinting whole declarations, behind AR-24 and LA-13 guards | Accepted (agent) |
| [0040](0040-github-pages-hosting.md) | Host on GitHub Pages, with the security policy in meta elements | Accepted |
| [0041](0041-registry-snapshot-deploy.md) | Deploy the registry snapshot with the site from Actions | Accepted (agent) |
| [0042](0042-diagnostics.md) | Diagnose with pack lint rules that match nextflow lint, with advice and text-edit quick fixes | Accepted (agent) |
| [0043](0043-engine-worker.md) | Run the engine in a module worker behind Comlink, and benchmark it in Chromium | Accepted (agent) |
| [0044](0044-embeddable-in-frames.md) | Let the app load and work inside frames | Accepted |
| [0045](0045-projects-in-indexeddb.md) | Store projects in IndexedDB from the engine worker, without a library | Accepted (agent) |
| [0046](0046-canvas-rendering.md) | Render projections with React Flow 13 in a lazily loaded canvas, with view logic in the engine and an interim layered layout | Accepted (agent) |
| [0047](0047-project-templates.md) | Ship project templates as pack-owned file trees, bundled as a lazy JSON chunk and checked by the oracle | Accepted (agent) |
| [0048](0048-code-view-monaco.md) | Edit code in a lazily loaded Monaco with Shiki highlighting, allowing inline styles in the policy | Accepted (agent) |
| [0049](0049-details-pane.md) | Show node details from the projection on the main thread, with declarations and diagnostics from the worker | Accepted (agent) |
| [0050](0050-registry-client.md) | Read the registry from the snapshot, with a live client gated off until the registry allows cross-origin reads | Accepted (agent) |
| [0051](0051-undo-and-redo.md) | Keep undo and redo history in the engine worker, one step per command | Accepted (agent) |
| [0052](0052-layout-sidecar.md) | Store node positions in a layout sidecar owned by the engine, and place new nodes with ELK in its own worker | Accepted (agent) |
| [0053](0053-zip-import.md) | Import zips in the engine worker with fflate, one shared set of limits, ignore rules and text checks | Accepted (agent) |
| [0054](0054-problems-panel.md) | List problems in a panel pulled per revision, apply quick fixes through the engine, and open files in code-only tabs | Accepted (agent) |
| [0055](0055-files-view.md) | List project files in the worker and draw the tree on the main thread, create files and folders with a CreateFile command, and add files through the import stage | Accepted (agent) |
| [0056](0056-read-only-below-1024.md) | Make the app read-only below 1024 px with a width media query, canvas and details only, and refusals in the page's stores | Accepted (agent) |
| [0057](0057-github-import.md) | Import public GitHub repositories from the document: two API calls, raw downloads, shared filters and a recorded source | Accepted (agent) |
| [0058](0058-registry-palette.md) | List registry modules by namespace in scroll-loaded windows, share the palette search, and read ports from the snapshot on demand | Accepted (agent) |
| [0059](0059-markdown-and-text-files.md) | Preview Markdown with marked and DOMPurify in a lazy chunk, open other project files in Monaco by extension, and keep binary files out of v0.1 projects | Accepted (agent) |
| [0060](0060-palette-adds.md) | Add palette items as grouped commands with fresh names, positions set before the first draw, and the viewport kept | Accepted (agent) |
| [0061](0061-config-editor.md) | Edit nextflow.config through forms with statement-level commands, a ported config printer, Nextflow's run-time option check and its selector matching | Accepted (agent) |
| [0062](0062-zip-export.md) | Export a project as a zip under one folder, with the layout optional and bin/ executable | Accepted (agent) |
| [0063](0063-legacy-import-summary.md) | Show the modelled share and suggestion count in the workflow summary, and group registry module files in the problems panel | Accepted (agent) |
| [0064](0064-connect-ports.md) | Connect ports by drag with a worker dry run of targets, draw mismatches red from diagnostics, disconnect with Delete, and check tuple arity in the pack | Accepted (agent) |
| [0065](0065-registry-plugins.md) | Add plugins from the palette with F-601's command, read plugin specs from the snapshot in the document, and merge their scopes in the worker | Accepted (agent) |
| [0066](0066-edit-popup.md) | Edit typed processes in a popup form read in the worker, applied by UpdateDeclaration, with renames moving the module folder | Accepted (agent) |
| [0067](0067-clipboard.md) | Select several nodes, delete them as one command, and copy and paste call nodes through a clipboard in the engine worker | Accepted (agent) |
| [0068](0068-workflow-tabs.md) | Open workflow definitions in tabs with a navigation breadcrumb, and add takes and emits without editing call sites | Accepted (agent) |
| [0069](0069-popup-code-tab.md) | Edit a declaration's code in the popup with a declaration-only model, ReplaceDeclaration, and the code as the truth once edited | Accepted (agent) |
| [0070](0070-factory-inputs-and-closure-reads.md) | Give channel factories inputs for the graph values their arguments read, and wire closure reads of `params` | Accepted (agent) |
| [0071](0071-mvp-feedback.md) | Apply the MVP feedback with value modes, set-only config options, a search-only registry, toasts, tooltips, a context menu and a welcome screen | Accepted (agent) |
| [0072](0072-doc-comments.md) | Edit doc comments as per-row descriptions, rewrite them in tag style, keep tags in step on renames, and check them against nf-docs | Accepted (agent) |
| [0073](0073-hover-help.md) | Resolve hover help in the engine worker and register one hover provider for every Nextflow editor | Accepted (agent) |
| [0074](0074-copy-statements.md) | Copy factory, chain and code nodes as whole statements, and paste them with renamed variables, resolved names and one AddStatements command | Accepted (agent) |
| [0075](0075-files-rename-move-delete.md) | Rename, move and delete files and folders from the Files view as edit commands | Accepted (agent) |
| [0076](0076-palette-items.md) | Add every palette item from one worker plan, ask for an include's source in a dialog, and write the first output with a placeholder channel | Accepted (agent) |
| [0077](0077-drop-to-add-port.md) | Add an input or take by dropping an output on a node, planned in the worker as existing commands | Accepted (agent) |
| [0078](0078-workflow-configure.md) | Configure workflows in the edit popup, remove and rename takes and emits with their call sites, and address every form | Accepted (agent) |
| [0079](0079-describe-action.md) | Give documentation suggestions a Describe action that opens the field, kept apart from quick fixes | Accepted (agent) |
| [0080](0080-operator-chains.md) | Insert an operator into an edge as one command, keep the selected edge in the store, and expand chains in place | Accepted (agent) |
| [0081](0081-legacy-process-configure.md) | Configure legacy processes with qualifier lines that stay legacy, and move Migrate to typed to its own feature | Accepted (agent) |
| [0082](0082-draft-lints.md) | Check the Code tab's draft in a what-if copy of the project in the worker | Accepted (agent) |
| [0083](0083-undefined-name-lint.md) | Report a name that is read but not defined as a pack lint, ported from nf-lang's name resolution | Accepted (agent) |
| [0084](0084-params-outputs-chains-factories-configure.md) | Configure the params block, the output block, operator chains and channel factories, generalise the Code tab to every kind, and split records, functions and includes into F-323 | Accepted (agent) |
| [0085](0085-record-function-include-configure.md) | Configure records, functions and includes, add `UpdateInclude`, and open them from the file details Declarations list | Accepted (agent) |
| [0086](0086-migrate-to-typed.md) | Migrate a legacy process to typed as one command, with a narrow availability rule | Accepted (agent) |
| [0087](0087-backup-all-projects.md) | Back up every project to one zip with a versioned manifest, and restore it through Import as new projects | Accepted (agent) |
| [0088](0088-insert-registry-module.md) | Insert a registry module as Nextflow installs it, with `.module-info`, and treat registry subworkflows as registry folders | Accepted (agent) |
| [0089](0089-binary-files-in-projects.md) | Store binary files as bytes in IndexedDB schema v2 and keep them unparsed in the engine | Accepted (agent) |
| [0090](0090-shard-slow-ci-jobs.md) | Shard the slow CI jobs across runners without dropping any check | Accepted (agent) |
| [0091](0091-registry-details-read-only.md) | Show registry module status from `.module-info`, guard registry folders in the engine, and copy them locally as one command | Accepted (agent) |
| [0092](0092-schema-builder.md) | Build `nextflow_schema.json` in a form, validate it with a precompiled Ajv 2020-12 validator, and keep it in step with the params block | Accepted (agent) |
| [0093](0093-meta-yml-editor.md) | Edit `meta.yml` in a form and regenerate its inputs and outputs from `main.nf` in the engine | Accepted (agent) |
| [0094](0094-update-registry-module.md) | Update an unmodified registry folder to the snapshot's latest release as one command | Accepted (agent) |
| [0095](0095-docs-publishing.md) | Ship docs publishing as a pinned pack tree, add it to any project as one command, and test the workflow in CI | Accepted (agent) |
| [0096](0096-samplesheet-schema.md) | Edit samplesheet schemas in row mode and check them against the record a Channel param reads | Accepted (agent) |
| [0097](0097-metro-map.md) | Generate the metro map from the entry workflow and render it in the browser with self-hosted Pyodide | Accepted (agent) |
| [0098](0098-design-system.md) | Adopt the design pass tokens, light and dark themes, self-hosted fonts and shared controls | Accepted (agent) |
| [0099](0099-axe-devdependency.md) | Check accessibility in end-to-end tests with @axe-core/playwright | Accepted (agent) |
| [0100](0100-shared-controls.md) | Keep tab semantics for the sidebar switch and scope the shared controls | Accepted (agent) |
| [0101](0101-canvas-anatomy.md) | Colour nodes by kind in a header strip and shape handles by channel kind | Accepted (agent) |
| [0102](0102-forms-dialogs-overlays.md) | Restyle forms, dialogs and overlays with classes, not new components | Accepted (agent) |
| [0103](0103-redesign-follow-up.md) | Build the screens to the artboards: popup and dialog parts, node size, attribution and read-only Export | Accepted (agent) |
| [0104](0104-performance-budget-gates.md) | Gate QA-01, QA-03 and QA-06 in CI and report the rest in one budget report | Accepted (agent) |
| [0105](0105-keyboard-connect-and-axe.md) | Connect from the keyboard with a Connect… dialog, and run axe on every main screen | Accepted (agent) |
| [0106](0106-builder-shell-decisions.md) | Build the builder shell, canvas and details to the Builder artboards, and record the points the artboards leave open | Accepted (agent) |
| [0107](0107-dialog-bodies-and-new-project.md) | Build the dialog bodies and New project to the artboards, with Restore backup as a fourth route | Accepted (agent) |
| [0108](0108-welcome-and-states.md) | Build the welcome page and the empty, loading and error states to the Welcome and States artboards | Accepted (agent) |
| [0109](0109-schema-and-config-forms.md) | Build the schema builder, samplesheet schema and config form to the Forms artboards | Accepted (agent) |
| [0110](0110-meta-yml-files-and-metro-view.md) | Build the meta.yml form, Files view and metro map to the MetaYml and FilesMetro artboards | Accepted (agent) |
| [0111](0111-problems-code-views-and-read-only.md) | Build the problems panel, code views and read-only view to the Problems, CodeViews and ReadOnly artboards | Accepted (agent) |
| [0112](0112-welcome-on-every-load-and-unload-warning.md) | Show the welcome page on every load and warn before leaving unsaved work | Accepted (agent) |
| [0113](0113-design-md-and-style-guide.md) | Keep the design reference in DESIGN.md and a generated style guide | Accepted (agent) |
| [0114](0114-push-to-github.md) | Commit and push project changes to GitHub with a pasted token and the REST git data API | Accepted (agent) |
| [0115](0115-seqera-studios-image.md) | Ship a Seqera Studios image that serves the app and proxies GitHub with the Studio's token | Accepted (agent) |
| [0116](0116-studio-image-details.md) | Studio image details: build in CI, a default runtime file, and the Studio mode only with a token | Accepted (agent) |
| [0117](0117-github-account-token.md) | One GitHub account per browser: schema v3, a remembered token and login, and blobs whenever signed in | Accepted (agent) |
| [0118](0118-push-details.md) | Push details: layout changes don't count, executable new scripts, serial blob writes | Accepted (agent) |
| [0119](0119-design-pass-fit-floor-and-record-outputs.md) | Record the maintainer's design pass: a 0.5 fit floor and record outputs in the record editor | Accepted (agent) |
| [0120](0120-sync-wording-and-changes-tab.md) | Lead with Sync in a linked project and show diffs in a Changes tab | Accepted (agent) |
| [0121](0121-sync-primary-and-github-mark.md) | Sync is primary in every linked state; an unlinked project shows the account control with the GitHub mark | Accepted (agent) |
| [0122](0122-not-linked-label.md) | An unlinked project says "Not linked" when GitHub is connected | Accepted (agent) |
| [0123](0123-header-without-import-and-view-on-github.md) | The header drops Import, and a linked project shows View on GitHub instead of Export .zip | Accepted (agent) |
| [0124](0124-sync-primary-only-with-changes.md) | Sync is primary only with changes to push | Accepted (agent) |
| [0125](0125-create-github-repository.md) | Create a GitHub repository from the New project dialog, and ask for the permissions syncing needs | Accepted (agent) |
| [0126](0126-welcome-delete-and-switcher-groups.md) | Delete projects from the welcome page with a one-click confirmation, and group the project switcher by scope | Accepted (agent) |
| [0127](0127-new-tabs-open-in-the-last-chosen-mode.md) | New tabs open in the view mode last chosen | Accepted (agent) |
| [0128](0128-include-pipeline-from-github.md) | Include a typed pipeline from a GitHub repository in the open project as one undo step | Accepted (agent) |
| [0129](0129-documentation-site.md) | Serve a documentation site at the root of GitHub Pages, and the app under app/ | Accepted (agent) |
| [0130](0130-search-in-the-files-view.md) | Search the Files view by text or glob, in a flat list | Accepted (agent) |
| [0131](0131-editor-rail-and-pages.md) | Open every project editor as a full page from a permanent rail | Accepted (agent) |
| [0132](0132-editor-pages.md) | Route each page file to its page, with its own view mode and a page for a missing file | Accepted (agent) |
| [0133](0133-samplesheets-page.md) | Manage any number of samplesheet schemas from one page | Accepted (agent) |
| [0134](0134-github-page.md) | Make GitHub a page, and keep its draft and push outside it | Accepted (agent) |
| [0135](0135-metro-map-settings.md) | Keep metro map settings in the map file and carry them over by last station | Superseded by 0142 |
| [0136](0136-imported-metro-maps.md) | Draw imported metro maps in memory and never write them | Accepted (agent) |
| [0137](0137-repository-for-an-open-project.md) | Create a GitHub repository for an open project from the GitHub page | Accepted (agent) |
| [0138](0138-narrow-canvas-controls.md) | Drop the minimap where the canvas is too narrow for it | Accepted (agent) |
| [0139](0139-tooltip-placement.md) | Keep tooltips inside the window and close them when the pointer leaves | Accepted (agent) |
| [0140](0140-documentation-preview-editor.md) | Edit the documentation in a preview of the site | Accepted (agent) |
| [0141](0141-elk-port-positions.md) | Give ELK the real position of every port | Accepted (agent) |
| [0142](0142-metro-map-editor.md) | Edit the metro map in nf-metro's own editor and list what differs from the workflow | Accepted (agent) |
