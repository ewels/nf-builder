# 0108. Build the welcome page and the empty, loading and error states to the Welcome and States artboards

- Status: Accepted (agent)
- Date: 2026-12-06

## Context

F-714 builds the welcome page and the app's states to the `Welcome` and `States` artboards (ADR 0103).

The artboards conflict with the spec and existing decisions in several places:
- UX-20 and ADR 0068 keep the default workflow's tab open, so a normal project has no "last tab" to close.
- `ProjectMeta` carries no file count.
- With a workflow open, the details pane shows UX-31's summary, not "Nothing selected".
- The artboards' copy for the registry and import errors assumes things the app doesn't do, such as importing private repositories.

The plan is `docs/plan/handoff/plan-F-714.md`.

## Decision

1. **Welcome.** With no project open, the centre shows the welcome page:
   - a hero (an h2 at 28/36, because the header's "nf-builder" is the page's h1);
   - start cards titled "New project", "From template" and "Import", as on the artboard (the feature step says Start blank, From a template and Import; they open those routes);
   - a Projects card listing each project with its file count and when it was last opened;
   - under them, the storage line.
   With no projects stored, the Projects card is left out and the hero is centred alone, so F-319 still holds. Restore stays reachable through Import. Below 1120 px the layout is one column. Rows are tinted on hover and focus-within only, not the artboard's fixed first row, which would look selected. The start cards are a div with a stretched title button, so their accessible name matches their text.
2. **Close project.** The switcher has a "Close project" item after "New project…", disabled when no project is open.
   - The default workflow's tab becomes closable when it is the only open tab, and closing it closes the project and shows the welcome. This supersedes ADR 0068's line that the default tab never closes; UX-20 is amended.
   - A reload still reopens the most recently opened project. No new stored key is added.
3. **File count.** The worker counts each project's keys in the `files` store, leaving out `.nf-builder/`. This is a new worker API method, with no change to the stored format and no schema bump.
4. **Storage line.**
   - Decimal units, from `navigator.storage.estimate()`.
   - Shown only on the welcome, and left out when the estimate is missing or rejected.
   - Refreshed when the welcome mounts, after Close project, and after a delete or restore.
   - IO-03's banner (ADR 0106) shows on the welcome too.
5. **Empty workflow.** A workflow is empty when it has no call, chain, factory or code node (`isEmptyWorkflow` in the engine).
   - The blank project's params node stays.
   - `emptyViewport` puts the graph at the top left at zoom 1 for the first fit and for Fit view while the workflow is empty, so the node doesn't sit under the centred state.
   - In read-only mode the state shows its title only.
6. **Nothing selected.** UX-31 is unchanged. The state shows while a project opens and in a project with no workflow tab, which is what the test and baseline use.
7. **Registry.**
   - With no query, it reads "Type to search N modules and M plugins." followed by the snapshot sentence (UX-14 amended).
   - With no results, it shows a state titled "No modules or plugins match “<query>”", because the search covers plugins too. This differs from the artboard's "No modules match".
   - The palette's own "No components match" status stays.
8. **Booting.**
   - The palette shows "Loading components…".
   - The centre shows "Starting…" before start-up settles, then "Opening <name>…" with a progress bar while a project opens.
   - Before start-up settles, the builder shell is shown, not the welcome, so a reload that reopens a project doesn't flash the welcome.
   - There are no skeletons (ADR 0102).
9. **Import errors.** The note has an icon and a title for each kind of error, for example "Repository not found", "Branch, tag or commit not found", "Couldn't reach GitHub", "GitHub is limiting requests" and "Import failed".
   - The message bodies stay as they are. The artboard's "doesn't exist, or it is private" would promise private imports.
   - "Change repository" is offered for not-found.
   - `role="alert"` sits on the message, so the announcement is the message as before; screen readers don't announce the title.
10. **Status bar.** With no project open, it shows the storage form, not problem counts (UX-03 amended).

UX-01, UX-03, UX-14, UX-20, UX-60, UX-61, IO-03 and IO-04 are amended to match. There is no new dependency, no workflow edit and no change to package boundaries.

## Consequences

- About 48 end-to-end specs open their project with `openBlankProject` or wait with `appStarted`, because the app now starts on the welcome when nothing is stored. Their assertions are unchanged.
- `clickNewProject` opens the dialog from the switcher when one exists, else from the header, so the focus-return tests keep their targets.
- The welcome-with-projects baseline seeds three projects; the one reopened at start-up reads "Opened just now", and the file counts are the fixtures' own, not the artboard's.
- Differences from the artboard, to look for when testing: the h2 title, no fixed tint on the first row, the "modules or plugins" no-results wording, the import error message bodies, and the empty workflow's params node at the top left.

## Alternatives

- A `fileCount` field on `ProjectMeta`: changes the stored format for a display value.
- A persisted "stay on the welcome" flag after Close project: a new stored key for little gain.
- Hiding the params node in an empty workflow so the pane matches the artboard exactly: changes the canvas and the node counts.
