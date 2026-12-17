# 0125. Create a GitHub repository from the New project dialog, and ask for the permissions syncing needs

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

ADR 0114 links a project to GitHub only through Import. A pipeline started blank or from a template has no way to sync until the user creates a repository by hand, imports it and copies the work across. On 2026-12-16 the maintainer asked for "an option to create a new github repo on github when starting a new pipeline project from scratch, so can then sync to that".

The same day the maintainer noted that the account dialog asked for "Contents: read" although syncing writes, and said to "assume always syncing github workflows": new projects publish docs through `.github/workflows/` by default (ADR 0095), and GitHub refuses a ref update that touches that folder without the Workflows permission. Fine-grained tokens have a "Repository creation" permission (GitHub changelog, October 2026), and the maintainer checked that `repository_creation=write` on GitHub's new-token URL prefills it.

Research (2026-12-16): `POST /user/repos` and `POST /orgs/{org}/repos` are CORS-enabled and return `full_name`, `default_branch` and `owner.login`; the git data API refuses an empty repository (409), so `auto_init: true` gives the first push a commit to build on; `GET /user/orgs` returns an empty list for fine-grained tokens; the Studio proxy (ADR 0115) passes POST but not PUT.

## Decision

1. **Option.** Start blank and From a template offer "Create a GitHub repository", unticked by default. Ticked, it shows Owner (the signed-in login by default; in a Studio, the login from `GET /user`), Repository name (derived from the project name, kept in step until edited) and Private (ticked). Signed out, the option is disabled and offers "Sign in to GitHub…". Import and Restore backup don't show it.
2. **Order.** Create project creates the repository first, with `POST /user/repos` when Owner is the signed-in login (case-insensitive) and `POST /orgs/{owner}/repos` otherwise, sending `{name, private, auto_init: true}` and never `hash_algorithm`. If GitHub refuses, the dialog stays open with the message on the repository fields and nothing is stored. On success the app reads the default branch head (retrying briefly while GitHub finishes the starting commit) and its tree, then creates the project in one worker transaction with `source = {kind: "github", repo: full_name, ref: null, sha: head}` and a baseline of the starting tree's entries the project shares. If reading fails, the dialog keeps the created repository and Create project tries again without creating it twice. The project is then open and Commit and push opens; the push stays a deliberate action.
3. **First push on top of GitHub's README.** The first push uses the existing `pushChanges` on the starting commit; a template's README.md replaces GitHub's. The Contents API is not used (one file per request, and the Studio proxy refuses PUT).
4. **Push default (amends ADR 0118 point 12).** For a project created with a repository in this browser session, Commit and push selects "Commit directly to the default branch" (when it can fast-forward) with the subject "Create <project> with nf-builder" until the first push. This is held in memory only; after a reload it follows ADR 0118 point 12. No stored format changes.
5. **Errors (amends ADR 0114 point 8 and ADR 0118 point 5).** A new write call, `create-repo`. A 422 whose message says the name already exists is `repo-exists` (shown on Repository name); a 403 or 404 is `repo-create-refused` (shown on Owner: the token lacks Repository creation, the organisation forbids it, or the token can't see the organisation); any other 422 shows GitHub's words with the token removed. Messages come from a fixed table and say that nothing was created (QA-33). The client keeps GitHub's `errors[].message` texts, with the token removed, so the name check can read them.
6. **Token (amends ADR 0114 point 2 and ADR 0117's dialog copy).** The account dialog asks for a fine-grained token with Contents, Workflows and Repository creation: Read and write, and says Repository creation is needed only to create repositories. Its link opens GitHub's new-token page prefilled with `name=nf-builder`, a description, `contents=write`, `workflows=write` and `repository_creation=write`. The dialog never mentions Administration. `studio/README.md` says the same for the Studio secret.
7. **No new host, dependency or format.** `api.github.com` is already allowed, the token page is a link that is never fetched, and the Studio proxy already passes POST.
8. **Out of scope.** Linking an existing repository to a project, and creating a repository on the Import (zip) route. ADR 0114's Consequences named both "F-413 (later)"; F-413 now covers creation for Start blank and From a template only, and the rest waits for a later feature.

## Consequences

- A pipeline can go from Start blank to a commit on GitHub without leaving the app.
- If the user closes the dialog after GitHub created the repository but before the project is stored, the repository stays on GitHub unlinked; with no "link existing repository" yet, they import it instead.
- Whether a token limited to selected repositories can push to a repository it just created is unconfirmed; if not, the first push fails with the existing Contents message. The maintainer's live check (#121) settles it.
- Spec: UX-60, IO-13 and IO-15 gain a sentence each; IO-22 is new.

## Alternatives

- Create the project, then link it: two transactions, and a failure leaves an unlinked project.
- `auto_init: false`: the repository is empty and the git data API refuses it.
- Contents API PUT for the first commit: one request per file, and the Studio proxy refuses PUT.
- Store `pushed: true` at creation to get the direct default: says something was pushed that wasn't, and changes a stored field's meaning.
- An organisation picker: fine-grained tokens can't list organisations.
- Ask for Administration instead of Repository creation: far wider than needed.
