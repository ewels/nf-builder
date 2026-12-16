# 0113. Commit and push project changes to GitHub with a pasted token and the REST git data API

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

The maintainer asked for two-way GitHub sync: import already exists (F-401, ADR 0057), and people want to push their edits back as a deliberate commit, while every edit keeps autosaving to the browser (IO-01). They answered four questions on 2026-12-16 (recorded in `docs/plan/open-questions.md`, Q18 to Q21):

- sign-in outside Seqera Studios is a pasted token, not OAuth: the app is static on GitHub Pages (ADR 0040), GitHub's OAuth web flow needs a server to exchange the code with a client secret, and the device flow's endpoints on github.com send no CORS headers, so a real "Sign in with GitHub" would need a hosted proxy and a superseded ADR 0002;
- in Seqera Studios the token comes from the container (ADR 0114);
- a push goes to the imported branch when it fast-forwards, otherwise to a new branch with a link to open a pull request; no merging in the browser (refined on review: the user always chooses and names the target, never an automatic fallback, point 5);
- leaving the page also warns while a GitHub-linked project has unpushed changes.

Token sign-in is also what F-402 (private import) needs, which ADR 0030 deferred to M8.

Import does not bring every file of the repository: the ignore list, the 1 MB text limit and the 10 MB binary limit skip files (IO-12). A push that rebuilt the whole tree from the project's files would delete those files from the repository.

## Decision

1. **F-402 comes back into scope** (milestone M9, GitHub sync), with the push features F-408 to F-411 and the Studio image F-412. This supersedes ADR 0030's first bullet for F-402 only; M8 stays deferred.
2. **Token.** A "GitHub account" dialog takes a fine-grained personal access token (Contents: read and write on the repositories wanted; Workflows too to push `.github/workflows/`). It is checked once with `GET /user` and the login shown. It is held in memory unless "Remember on this device" is ticked, in which case it is kept in a new IndexedDB `settings` store (IO-15). It is never written to exports, backups, the layout sidecar, URLs, console output or error messages (QA-33). Sign out forgets it. The import dialog's token field (F-402) uses the same token.
3. **Client.** The existing `@nf-builder/sources/github` client gains an optional token, a configurable API base URL (ADR 0114) and the write calls. Push uses only `api.github.com`, already on the ADR 0002 allow-list; no new runtime dependency, no git library. Like import, it runs on the main thread (the `web-worker-no-github-client` rule stays).
4. **Baseline.** For each GitHub-linked project the app stores the commit it last matched (`source.sha`, updated after each push) and, per file taken from GitHub, the git blob SHA-1 and mode at that commit: a new IndexedDB store `baselines`, keyed `[projectId, path]`, holding `{projectId, path, sha, mode}` (schema v3; this changes the stored format). Import writes it from the tree listing. The change list compares each project file's blob SHA-1 (`sha1("blob <len>\0" + bytes)`, computed in the worker over the stored bytes) with the baseline: added (not in the baseline), modified, deleted (in the baseline, not in the project). Remote files that were never imported are not in the baseline, so they are never deleted. The layout sidecar `.nf-builder/` is an ordinary file and is pushed. Backups carry each project's baseline (an optional `baseline` array in the backup manifest; older backups restore with none). A GitHub project without a baseline (imported before this ADR) builds one from the tree at `source.sha`, restricted to the paths it has, and says that deletions of files it never had are not tracked.
5. **Push.** One "Commit and push" action, no local commit history:
   1. `GET` the branch head. The dialog's "Push to" choice offers the imported branch and "New branch" with an editable name, prefilled with the first free `nf-builder/<yyyy-mm-dd>-<n>`. If the head equals `source.sha`, the branch is selected; otherwise the branch option is disabled with an error saying why (moved, deleted, or a tag or commit import) and New branch is selected. The user can choose New branch at any time. Nothing is pushed until they click Commit and push. The name must be a valid git ref name and not the imported branch.
   2. Create a blob for each added or modified file (UTF-8 text as stored, binaries base64).
   3. Create a tree with `base_tree` = the tree of `source.sha`: an entry per changed file, with the baseline mode (`100644` for new files), and `sha: null` for each deleted file.
   4. Create a commit with that tree, parent `source.sha`, the user's message.
   5. Fast-forward the branch (`PATCH .../git/refs/heads/<branch>`, `force: false`), or create the named branch (`POST .../git/refs`). Nothing falls back: a fast-forward that fails (the branch moved while pushing) stops with an error and the dialog returns with New branch selected; a name that already exists stops with an error asking for another name.
   6. Store the new commit as `source.sha` (and `source.ref` as the branch pushed to) and the new baseline, in one transaction.
   A project imported at a tag or commit, not a branch, can only push to a new branch.
6. **UI.** A GitHub control in the header shows the project's state: not linked, signed out, up to date, "N changes", or the branch has moved. It opens the Commit and push dialog: the changed files grouped as added, modified and deleted (each opens a side-by-side diff in Monaco), a commit message prefilled from the changes, the repository and target branch, progress, then a link to the commit or, on a new branch, to GitHub's compare page to open a pull request. The welcome page's project list shows each project's change count. In Studios the account dialog says "Using this Studio's GitHub token" and has no field.
7. **Leaving the page.** ADR 0112 point 2 is amended: the `beforeunload` prompt is also registered while the open project is GitHub-linked and has unpushed changes. Nothing is lost by leaving (the work is in the browser), but the maintainer asked for the reminder.
8. **Errors.** 401 says the token is invalid or expired; 403 or 404 on a write says the token lacks access or Contents: write; a 422 on a tree with `.github/workflows/` says Workflows permission is needed; network errors keep the dialog open to retry. Nothing local changes unless step 6 is reached.

IO-01, IO-04, IO-13 and IO-15 are amended; IO-16 to IO-19 and UX-63 are added.

## Consequences

- People can round-trip a pipeline through GitHub without a backend or account with us.
- Pasting a token is less friendly than OAuth; the dialog links to GitHub's fine-grained token page with the permissions to tick.
- Projects created blank, from a template or from a zip cannot push yet; linking them to a repository is F-413 (later).
- A real push test needs a private test repository and a token secret only the maintainer can provide (issue labelled `maintainer`); until then end-to-end tests mock GitHub with Playwright routes, and unit tests run the push against a fake GitHub.

## Alternatives

- OAuth through a hosted token-exchange proxy (for example a Cloudflare Worker): a backend, an account and a secret to run; rejected by the maintainer for now.
- A git implementation in the browser (isomorphic-git): a large dependency, and it needs a CORS proxy for the git protocol.
- Pushing the whole tree without `base_tree`: deletes files the import skipped.
- Local commits before a push: more state and UI for little gain in a single-user browser tool.
- Merging remote changes in the browser: needs a three-way merge and conflict UI; a new branch and a pull request use GitHub's.
