# 0120. Lead with Sync in a linked project and show diffs in a Changes tab

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

The maintainer reviewed screenshots of the GitHub sync UI (F-409 to F-411, ADRs 0114 and 0118) and asked for changes on 2026-12-16:

- Export .zip should no longer be the header's primary button when the project uses git.
- The header control's "GitHub" read like a link to nf-builder's own source code, not the user's pipeline; it should say something like "Sync".
- The Commit and push dialog's "GitHub account…" and "Check the branch again" buttons looked broken (ghost buttons with no border).
- Diffs shouldn't sit in the modal, since they can be large: a separate view.
- After a push, "Pushed to …" should be a success state, with the two text links as proper footer buttons, Start a pull request primary and Close on the left.

These change ADR 0118 point 11 (the control's labels), ADR 0117 point 5 (the account control) and UX-01 (the primary Export .zip), so they are recorded here rather than in those ADRs.

## Decision

1. **Pushing leads in a linked project** (maintainer, 2026-12-16). For a project linked to GitHub, Export .zip is a ghost button beside New project… and Import, not the header's primary button. The GitHub control is the primary button while there are changes to push ("N changes"), and a ghost button otherwise. Unlinked projects keep the primary Export .zip (UX-01). Amends UX-01 for linked projects.
2. **Sync wording and the Changes tab** (maintainer, 2026-12-16). "GitHub" alone read like a link to nf-builder's own source, so the header's GitHub control carries a sync icon in every state and its text names the action: "Connect GitHub" with no project open and nobody signed in, the login when signed in, "Connected via Studio" in a Studio (whose token has no login), "Not synced" for an open project not linked to GitHub, and for a linked project "Sync" while its changes are read, then "Sync · N changes" ("Sync · 1 change"), "Sync · up to date", "Sync · signed out", "Sync · branch moved" or "Sync · check changes". The accessible name contains the visible text, "·" included, names a linked project's repository and ends with the dialog the control opens (WCAG 2.5.3); in a Studio it reads "Connected via Studio: GitHub account (using this Studio's token). Opens the GitHub account dialog." Diffs leave the Commit and push dialog, since they can be large: each changed path there closes the dialog, keeping the commit message, description, target and branch name for when it opens again, and opens a closable "Changes" tab in the centre (session only, closed with the project; read-only it shows a note) that lists the changes grouped as in the dialog, shows the selected file's read-only side-by-side diff (baseline blobs still fetched once per repository and SHA for the session) and has a Commit and push… button, enabled even with no changes. The tab follows the open project's change list: a file that is no longer changed gives way to the first one still changed, and with none it says "No changes to push". After a push the dialog shows a success note, Close on the left, and View commit and, for a new branch, Start a pull request as link buttons opening a new tab; focus moves to the primary one. Amends ADR 0118 point 11's labels, ADR 0117 point 5's control and UX-63.
3. The account and re-check buttons in Commit and push are small secondary buttons on the repository row.

## Consequences

- Pushing is the obvious next step in a linked project; Export .zip stays one click away.
- Large diffs get the centre column's width and height, and reviewing several files doesn't reopen the dialog each time.
- The header control is wider ("Sync · 2 changes" and an icon); the 1024 px header must still fit (F-708 overflow check).
- The header baselines change with the control's text and are retaken from CI (ADR 0021).

## Alternatives

- Keep "GitHub" with a status suffix: still reads as a link to a repository.
- A full-screen diff dialog: covers the project and is another modal to dismiss.
- Keep diffs inline but collapsed: still grows the dialog without limit for large files.
