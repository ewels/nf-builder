# 0124. Sync is primary only with changes to push

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

ADR 0121 point 1 made the Sync control the header's primary button in every state of a linked project. Reviewing it on 2026-12-16, the maintainer asked for "Sync · up to date" to be a secondary (white) button, or disabled, since there is nothing to push: the green primary state should mean there are changes.

## Decision

For a project linked to GitHub, the Sync control is the header's primary button only while it has changes to push ("Sync · N changes"). In every other state ("Sync", "Sync · up to date", "Sync · signed out", "Sync · branch moved", "Sync · check changes") it is a secondary button. It is never disabled: it opens Commit and push, which is also how a linked project reaches the GitHub account dialog (ADR 0118 point 11) and checks the branch again. The header still has no Export .zip for a linked project (ADR 0123). The label alone carries the state: the warning colour ADR 0121 point 1 dropped does not come back. This reverses ADR 0121's rejected alternative "Sync primary only with changes" at the maintainer's request after seeing the result. Supersedes ADR 0121 point 1's "primary in every state".

## Consequences

- The primary colour in a linked project's header means there is something to push.
- An up-to-date linked project has no primary button in the header; View on GitHub and Sync are its two GitHub actions.
- No header baseline shows a linked project, so none changes.

## Alternatives

- Disable Sync when up to date: hides the way to the account dialog and the branch check, and a disabled button can't say why.
- Keep it primary in every state: green then means nothing, which the maintainer rejected.
