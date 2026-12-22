# 0131. Open every project editor as a full page from a permanent rail

- Status: Accepted (agent)
- Date: 2026-12-22

## Context

On 2026-12-22 the maintainer reported that the project's special editors (parameters, samplesheets, config, metro map, docs site) are hard to find, that some can't be opened until their file exists, and that the metro map is squeezed into the side panel. The agreed design and build plan is issue 132, built as F-719 to F-725. The maintainer chose the rail over a list in the left column and over an overview tab.

Until now those editors were reached in four ways: tabs opened from the Files view (ADRs 0061, 0092, 0110), the details pane, dialogs in the project menu (ADRs 0095, 0107), and the header (ADRs 0123, 0124).

## Decision

1. **A rail with nine items** at the left of an open project: Workflow, Params, Samplesheet, Config, Metro map and Docs site, then at the bottom GitHub, Export and Settings. It is `<nav aria-label="Project">`. The current page has `aria-current="page"`. Accessible names hold the visible label plus the state ("Params, not created yet"; "GitHub, 3 changes to push"). Export opens the Export dialog, so it is never current.
2. **One page at a time.** `shell/page-store.ts` holds the current page, for the session only. The Workflow page is the three-column builder as it was. Switching page keeps its tabs, view modes, selection and canvas position, and moves the focus to the new page. Opening another project returns to Workflow and clears the palette search. The canvas, palette and view-mode shortcuts (Delete, copy and paste, `/`, `F`, `L`, `G`, `S`, `C`) act on the Workflow page only; undo and redo work on every page. A canvas still at the app's own fit is fitted again if it comes back at another size, for example after the window was narrowed on Settings; a position the user chose by panning, zooming or going to a problem is always restored as it was.
3. **One home per file (F-720, F-721).** A file with a page opens there from everywhere and never as a tab. Module files, `meta.yml`, Markdown and other files keep their tabs. A page whose file is missing says so and offers to create it, as one undo step.
4. **A small "+"** marks Params, Metro map and Docs site while their file doesn't exist. Samplesheet never has one, because a pipeline without a samplesheet is complete.
5. **The top bar** holds the project menu, save state, Undo and Redo, Docs and the theme. New project… stays in the project menu, which already had it. Export .zip, View on GitHub, the GitHub control and the version picker leave it. With no primary button in the header, a count on the rail's GitHub item says there is something to push.
6. **Project settings is a page**: the name, the Nextflow version, the linked repository, branch and account, View on GitHub and Delete project….
7. **Widths.** The rail is 80 px wide with labels, and 48 px with icons and tooltips below 1200 px. Below 1024 px (read-only, UX-04) it is absent and the header keeps its read-only content. In a low window the rail scrolls.
8. **The problems panel and status bar** are on every page. Choosing a problem opens the page that shows it.
9. **The welcome page is unchanged**: no rail, and its own header with New project….

It is built in steps. F-719 adds the rail with short interim pages that lead to today's tabs and dialogs; F-720 and F-721 replace those with the editors, and F-722 turns GitHub into a page (ADR of its own).

### What this supersedes

- ADR 0054: the panel sits under the tabs of the centre column. It now sits under the current page.
- ADR 0071, viewport per tab: the exception for a fitted canvas in point 2 above.
- ADRs 0061, 0092 and 0110 (point 5): config files, `nextflow_schema.json` and `assets/metro_map.mmd` open in tabs. From F-720 they open on pages.
- ADR 0106, points 1 and 2: the header's layout for the parts listed in point 5 above.
- ADR 0110, point 7: the map in the details pane goes in F-720.
- ADR 0118, points 6 and 11, and ADR 0120, points 1 and 2 (the control's place, labels and accessible name): with a project open there is no header control. The rail's item always reads "GitHub" with GitHub's mark, and its accessible name and tooltip add the state ("GitHub, up to date", "GitHub, 3 changes to push", "GitHub, not linked"). It no longer names the repository, which Settings shows, or the dialog, which `aria-haspopup` announces. What each state opens is unchanged, and so is the Changes tab.
- ADR 0121, points 1 to 3, and ADR 0122: the primary Sync button, the sync icon and the "Connect GitHub" and "Not linked" labels, for an open project. The welcome page's account control keeps "Connect GitHub", the login and "Connected via Studio".
- ADR 0123, points 2 and 3: View on GitHub and Export in the header. Both are reachable for every project from the rail.
- ADR 0124: Sync as the header's primary button. The rail's count replaces the colour.

## Consequences

- Every editor is one click away and has a place even when its file doesn't exist.
- The builder loses 80 px of width (48 px below 1200 px).
- Most `@visual` baselines change and are taken from CI (ADR 0021).
- End-to-end helpers that used the header go through the rail; what they assert is unchanged.
- Spec: UX-01, UX-02, UX-03, UX-04 and UX-63 amended with F-719; the rest with the feature that changes them.

## Alternatives

- A list of editors in the left column, or an overview tab: the maintainer chose the rail.
- URL routes per page: not in scope; the app has none today.
- Keeping the Workflow page mounted but hidden: React Flow measures a hidden canvas as 0 px wide and would refit it.
- Persisting the page per project: opening a project on its workflow is predictable, and nothing new is stored.
