# 0123. The header drops Import, and a linked project shows View on GitHub instead of Export .zip

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

Reviewing the header on 2026-12-16, the maintainer asked for two changes:

- For a project linked to GitHub, remove the Export .zip button entirely and show a "View on GitHub" button in its place. ADR 0120 point 1 had only turned it into a ghost button.
- Drop the header's Import button. Importing is a route of the New project dialog (UX-60), and the welcome page has an Import card. ADR 0071 had kept a header Import that opened the dialog on that route.

## Decision

1. **No Import in the header** (maintainer, 2026-12-16). Neither the project header nor the slim header with no project open has an Import button. Importing starts from New project… (its Import route) or the welcome page's Import card. The New project dialog stays the one way to start a project. Supersedes ADR 0071's header Import.
2. **View on GitHub for a linked project** (maintainer, 2026-12-16). For a project linked to GitHub the header has no Export .zip. In its place a ghost link button, "View on GitHub" with the external-link icon, opens the repository on github.com at the branch the project tracks (`/tree/<branch>`, or the repository's front page for the default branch) in a new tab. Unlinked projects keep the primary Export .zip. Supersedes ADR 0120 point 1's ghost Export .zip.
3. **Export project… in the project switcher.** So that a linked project can still be exported, the project switcher's menu gains "Export project…", before "Export all projects…", opening the Export dialog (UX-62) for every project, disabled when export is.

## Consequences

- The header has one fewer button for every project, and a linked project's header leads with Sync and the repository.
- Export of a linked project is one menu away instead of one click.
- End-to-end helpers that imported through the header open New project… instead.
- Almost every header baseline changes and is retaken from CI (ADR 0021). F-713 step 2 and F-714 step 1 are reworded for the header without Import.

## Alternatives

- Keep a ghost Export .zip beside View on GitHub: the maintainer asked for it to go.
- Keep Import in the header: a second entry to the same dialog route, which the maintainer found redundant.
