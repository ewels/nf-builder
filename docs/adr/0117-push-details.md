# 0117. Push details: layout changes don't count, executable new scripts, serial blob writes

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

Planning F-408 to F-411 against ADR 0113 found points it leaves open or gets wrong. A researcher checked the GitHub REST documentation (2026-12-16):

- `GET /repos/{o}/{r}/git/commits/{sha}` returns `tree.sha`; `POST /git/trees` takes `base_tree`, and an entry with `sha: null` deletes the path, an error if the path does not exist ([trees](https://docs.github.com/en/rest/git/trees), [commits](https://docs.github.com/en/rest/git/commits)).
- Secondary rate limits: at most 80 content-generating requests a minute and 500 an hour; the best-practice page asks for serial writes and honouring `retry-after` ([rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), [best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api)).
- Fine-grained tokens need the Workflows permission for `POST /git/refs` and `PATCH /git/refs/{ref}` when workflow files change; blobs, trees and commits need Contents only ([permissions](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)). The exact status and message are not documented (404 or 422 with "workflow" in the message, by community reports).
- `PATCH` ref with `force: false` and `POST` refs answer 422 for a non-fast-forward, an existing ref or a protected branch; the messages are not documented ([refs](https://docs.github.com/en/rest/git/refs)).
- The REST API allows CORS from any origin, with `Authorization` and `Content-Type` and the methods `GET, POST, PATCH, PUT, DELETE` ([CORS](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests)).

Opening a project writes `.nf-builder/layout.json`, so every imported project would show a change and the leave prompt at once.

## Decision

1. **Layout changes don't count.** `.nf-builder/layout.json` is pushed with other changes, but a change to it alone is not counted in the header, the welcome page or the leave warning, and doesn't enable Commit and push on its own. Amends ADR 0113 point 4.
2. **Modes.** A new file gets `100755` under `bin/` and `resources/usr/bin/` (the export rule, ADR 0062) and `100644` elsewhere; changed files keep their baseline mode. Amends ADR 0113 point 5.3.
3. **Base tree** from `GET git/commits/{source.sha}`. Deletions are sent only for paths in the baseline.
4. **Blob writes are serial.** One request at a time, honouring `retry-after` once; a push needing more than 400 write requests is refused with a message to push in smaller steps or use git. If a returned blob SHA differs from the local one, the push stops before the tree is created.
5. **Errors by status.** 401: the token is not accepted. When `.github/workflows/` is touched, a 403, 404 or 422 on the ref update says the token needs the Workflows permission. Otherwise 403 or 404 on a write says the token lacks Contents: write on the repository. Any 422 on the fast-forward stops the push and offers a new branch, without pushing again: the branch is checked again, and the message says it changed on GitHub when its head moved, or that GitHub refused a direct commit (it may be protected) when it didn't; a 422 creating a branch that exists asks for another name; any other 422 shows GitHub's message. Writes are not retried automatically; Retry runs the whole push again.
6. **When state is known.** Change counts are computed in the worker (SHA-1 over stored bytes, cached per path and dropped when a file changes; a hand-written SHA-1 where `crypto.subtle` is missing, ADR 0044). "Branch moved" is known only after a head check, made when the dialog opens and on "Check the branch again"; nothing polls. A legacy project without a baseline builds one when the dialog opens; until then the header says "Check changes".
7. **Push scope and copy.** Push is for the open project only. Suggested branch names use the local date. The compare link for a tag or commit import uses the repository's default branch as base. Welcome page rows add "· N changes" or "· no changes". A signed-out user can open the dialog, which offers sign-in instead of Commit and push. A local file at a remote path that was never imported overwrites it.
8. **Recording a push.** If GitHub accepted the push but storing the new baseline fails, the dialog still shows the links with a warning; the next push can't fast-forward (its parent no longer matches), so the dialog offers a new branch.
9. **Backups** keep manifest version 1 and add an optional per-project `baseline`. A restore keeps every baseline entry except those of files it skipped under IO-12, so a local deletion not yet pushed survives; when a skip list was cut short at its cap, only entries for restored files are kept (a deletion may be forgotten, never invented).
10. **Live tests** for push wait for the maintainer's test repository and token (opt-in `F409_LIVE=1`), as for F-402.
11. **One header control.** With no project open, or a project not linked to GitHub, the header shows the account button (reading "Not linked" for an open unlinked project), which opens the GitHub account dialog. For a linked project it shows the project's status (Signed out, Check changes, Branch moved, N changes, Up to date) and opens Commit and push, whose "GitHub account…" button opens the account dialog. Amends ADR 0116 point 5.

12. **Like GitHub's commit dialog** (maintainer, 2026-12-16). The dialog has a single-line "Commit message" and an optional "Extended description" (prefilled from the default message's subject and body; the commit message is the subject, a blank line and the description when there is one), then "Commit directly to the `<branch>` branch" and "Create a new branch for this commit and start a pull request" with its "Branch name". A project's first push from nf-builder defaults to a new branch; once nf-builder has pushed it, later pushes default to the branch it last pushed to (the project's `source.ref`) while that can be fast-forwarded, so each commit doesn't make a new branch. The stored GitHub source gains an optional `pushed: true`, set by a recorded push and kept in backups; records without it read as never pushed. This changes a stored and exported format.

13. **Pushing leads in a linked project** (maintainer, 2026-12-16). For a project linked to GitHub, Export .zip is a ghost button beside New project… and Import, not the header's primary button. The GitHub control is the primary button while there are changes to push ("N changes"), and a ghost button otherwise. Unlinked projects keep the primary Export .zip (UX-01). Amends UX-01 for linked projects.
14. **Sync wording and the Changes tab** (maintainer, 2026-12-16). "GitHub" alone read like a link to nf-builder's own source, so the header's GitHub control carries a sync icon in every state and its text names the action: "Connect GitHub" with no project open and nobody signed in, the login when signed in, "Connected via Studio" in a Studio (whose token has no login), "Not synced" for an open project not linked to GitHub, and for a linked project "Sync" while its changes are read, then "Sync · N changes" ("Sync · 1 change"), "Sync · up to date", "Sync · signed out", "Sync · branch moved" or "Sync · check changes". The accessible name contains the visible text, "·" included, names a linked project's repository and ends with the dialog the control opens (WCAG 2.5.3); in a Studio it reads "Connected via Studio: GitHub account (using this Studio's token). Opens the GitHub account dialog." Diffs leave the Commit and push dialog, since they can be large: each changed path there closes the dialog, keeping the commit message, description, target and branch name for when it opens again, and opens a closable "Changes" tab in the centre (session only, closed with the project; read-only it shows a note) that lists the changes grouped as in the dialog, shows the selected file's read-only side-by-side diff (baseline blobs still fetched once per repository and SHA for the session) and has a Commit and push… button, enabled even with no changes. The tab follows the open project's change list: a file that is no longer changed gives way to the first one still changed, and with none it says "No changes to push". After a push the dialog shows a success note, Close on the left, and View commit and, for a new branch, Start a pull request as link buttons opening a new tab; focus moves to the primary one. Amends point 11's labels, ADR 0116 point 5's control and UX-63.

## Consequences

- An imported project shows no changes until the user edits pipeline files.
- Large pushes are slow (serial writes) but stay inside GitHub's limits.

## Alternatives

- Count layout changes: every project shows a change after opening.
- Inline file contents in the tree request: fewer requests, but no check of blob SHAs and an undocumented size limit.
- Parallel blob writes: faster, but GitHub asks for serial writes.
