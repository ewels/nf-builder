# 0121. Sync is primary in every linked state; an unlinked project shows the account control with the GitHub mark

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

The maintainer reviewed the header after ADR 0120 on 2026-12-16:

- "Connect GitHub" should carry the GitHub icon, not the sync icon; the sync icon on "Not synced" is fine.
- "Not synced" is not the same as not connected: for a project with no repository it read as a link that had fallen behind.
- With GitHub connected, syncing should be the header's primary button. ADR 0120 point 1 made the Sync control primary only while there are changes to push, so an up-to-date linked project had no primary button at all.

## Decision

1. **Sync leads in every linked state** (maintainer, 2026-12-16). For a project linked to GitHub the Sync control is the header's primary button whatever its state: "Sync", "Sync · N changes", "Sync · up to date", "Sync · signed out", "Sync · branch moved" and "Sync · check changes". Export .zip stays a ghost button there. The warning colour of the signed-out, branch-moved and check-changes states is dropped, since it can't be read on the accent background; the label says the state. Supersedes the "while there are changes to push" condition of ADR 0120 point 1.
2. **The GitHub mark on the account control** (maintainer, 2026-12-16). The control shows GitHub's mark (Primer Octicons `mark-github-16`, MIT) whenever it opens the GitHub account dialog, and the sync icon whenever it opens Commit and push. Amends ADR 0120 point 2's "sync icon in every state".
3. **No "Not synced"** (maintainer, 2026-12-16). An open project with no GitHub repository shows the account control as if no project were open: "Connect GitHub", the login, or "Connected via Studio". Its accessible name adds "This project isn't linked to a GitHub repository." before the dialog it opens. Supersedes ADR 0120 point 2's "Not synced".

## Consequences

- An open linked project always has one primary button in the header, and it is the push.
- The account control reads as GitHub at a glance before anything is linked, and "Sync" appears only where there is a repository to sync with.
- The GitHub mark is a filled 16 px path among line icons; it is the one brand mark in the set.
- Header baselines with the account control change and are retaken from CI (ADR 0021).

## Alternatives

- Keep Sync primary only with changes: leaves an up-to-date linked project with no primary action, which the maintainer rejected.
- A primary Sync with a warning-coloured label: fails contrast on the accent background.
- Draw a line-style GitHub glyph: not GitHub's mark, and less recognisable.
