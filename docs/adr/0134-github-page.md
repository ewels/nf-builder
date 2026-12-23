# 0134. Make GitHub a page, and keep its draft and push outside it

- Status: Accepted (agent)
- Date: 2026-12-23

## Context

Committing was a dialog and reading the changes a tab, so a file's diff and the commit form were never on screen together (ADRs 0118 and 0120). ADR 0131 gives GitHub an item on the rail. The maintainer asked for one page with the changes, the diff and the commit (issue 132). A page can be left while a push is running, which a dialog could prevent.

## Decision

1. **The rail's GitHub item opens the page in every state.** It lists the changes by added, modified and deleted, with the commit form under them and the chosen file's diff beside them. The first change opens by default.
2. **The diff is read-only and side by side at every width.** Monaco would turn it inline at 900 px or less, which is most windows.
3. **The draft, the branch check and a running push live in a store**, one session per project, in memory. They survive leaving the page, switching project and narrowing the window. A reload clears them.
4. **A push goes on after the page is left**, and closing the tab during it asks first. When it ends elsewhere, a toast says how. Edits made meanwhile stay as changes. A second push can't start until it ends.
5. **The page checks the branch when it opens and after a push.** The result stays until it is closed, or the next check or push.
6. **With nothing to push the commit fields are hidden.** The status, a branch problem and Sign in stay.
7. **A project that isn't linked** says so, and offers Export and the GitHub account.
8. **Wording follows the maintainer's screens**: "Commit directly to `main`", "Create a new branch", "Commit and push 3 files".
9. The labels of the old header control go. The rail works out its own state from the same facts.
10. **Each side of every diff has a name**, "…, before" and "…, after", set after Monaco mounts, as Monaco clears the ones it is given.

The rules for what is pushed, how, and what is refused don't change.

This supersedes ADR 0118 points 6, 7 and 11 and the labels in its point 12; ADR 0120 points 2 and 3; ADR 0121 points 2 and 3 and ADR 0122 for an open project; and where ADR 0125 points 2 and 4 open Commit and push, the page now opens.

## Consequences

- The Commit and push dialog and the Changes tab are gone.
- Signed out, the rail shows no count (ADR 0131), and the page still lists the changes.
- Undo on this page goes to the page where the change was made, as it does everywhere.
- At 1024 px each side of the diff is about 330 px wide, so long lines scroll.
- Each visit reads the branch from GitHub, as each opening of the dialog did.

## Alternatives

- Keep the dialog and add a diff to it: too narrow for two sides.
- Stop a push when the page is left: a commit could exist with no branch pointing to it, and the user wouldn't know.
- Save the draft with the project: a stored format for text that lives a few minutes.
