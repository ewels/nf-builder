# 0137. Create a GitHub repository for an open project from the GitHub page

- Status: Accepted (agent)
- Date: 2026-12-23

## Context

A repository could be created only with a new project (ADR 0125). For a project already open, the GitHub page offered Export (ADR 0134). The maintainer asked for the same form on that page (issue 132).

## Decision

1. **The GitHub page of a project that isn't linked has the form**: Owner, Repository name and Private, with New project's fields, defaults and messages. A zip import has it too. A project linked to GitHub never has it, even when its repository is gone.
2. **Order:** save the project, create the repository, read its starting commit, then store the source and the baseline in one transaction. If the save fails, or another tab has linked or deleted the project, GitHub isn't asked. The refusal changes nothing in this tab, which may hold old files: it asks for a reload.
3. **Never a second repository.** If the project can't be linked after GitHub created the repository, the app keeps it for the session, and "Link this project" goes on from there. "Use another repository" forgets it; it stays on GitHub.
4. **The whole starting tree is the baseline**, not only the files the project shares. A project without a README could otherwise have no baseline, and couldn't push. So GitHub's README shows as modified, or as deleted when the project has none, and the first push replaces or removes it. New projects keep ADR 0125's rule.
5. **Nothing is pushed until the user commits.** The first push defaults to the default branch, as for a new project.
6. **Creation goes on after the page or the project is left**, one attempt per project. A toast says how it ended. Closing the tab asks first while it runs, and while a repository isn't linked yet.
7. **Linking isn't an edit:** no undo step and no new modified time.

This amends ADR 0125 points 1, 2, 4 and 8, and supersedes ADR 0134 point 7.

## Consequences

- No new host, dependency or stored format.
- A repository that was created but not linked can't be linked after a reload, as linking an existing repository isn't offered.
- If the connection drops after GitHub created the repository, the app says nothing was created, and a retry says the name exists. New project has the same flaw.
- A token limited to selected repositories may not be able to read the repository it created. This needs a live check (issue 121).

## Alternatives

- Keep GitHub's README when the project has none: needs a stored form for an empty baseline.
- Stop when the page is left: leaves repositories that nothing links to.
- Store the repository that isn't linked yet: a new stored format for a rare case.
