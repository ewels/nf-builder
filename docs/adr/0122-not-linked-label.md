# 0122. An unlinked project says "Not linked" when GitHub is connected

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

ADR 0121 point 3 replaced "Not synced" with the account control for an open project with no GitHub repository, so a signed-in user saw their login there. Reviewing the header on 2026-12-16, the maintainer asked for "Not linked" instead of the username in that state: the login says who is signed in, not what the open project is.

## Decision

For an open project with no GitHub repository, the header's GitHub control reads "Not linked" when an account is signed in or a Studio provides the token. Signed out, it keeps "Connect GitHub". It keeps GitHub's mark and opens the GitHub account dialog (ADR 0121 point 2). Its accessible name starts with the visible text: "Not linked: this project isn't linked to a GitHub repository. GitHub account (signed in as <login>). Opens the GitHub account dialog." Supersedes ADR 0121 point 3 for the signed-in and Studio cases.

## Consequences

- The control names the open project's state once GitHub is connected, and the login stays in the account dialog.
- "Not linked" and the Sync states never appear together, since they depend on whether the project has a repository.

## Alternatives

- Keep the login: says nothing about the project, which the maintainer rejected.
- "Not synced": reads as a link that has fallen behind (ADR 0121).
