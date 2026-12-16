# 0116. One GitHub account per browser: schema v3, a remembered token and login, and blobs whenever signed in

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

F-402 builds the token half of ADR 0113. Planning it found decisions ADR 0113 leaves open:

- spike S4 (`docs/research/2026-11-22-spike-s4-cors.md`) saw `raw.githubusercontent.com` refuse a preflight that asks for `Authorization` (403), while `api.github.com` allows it, so a token cannot be sent to the raw host from the page (ADR 0009 already says private repositories use the blobs API);
- F-408 needs a `baselines` store, so the database moves to version 3 either way;
- where the token is entered, and whether a remembered token is checked again at start.

## Decision

1. **Schema v3** creates two stores in one step: `settings` (keyPath `key`, records `{key, value}`) and `baselines` (keyPath `[projectId, path]`, empty until F-408). v2 records are valid v3 records; nothing is copied. Backups read only `projects` and `files` (and, from F-408, `baselines`), never `settings`. This amends ADR 0045's "There is no settings store yet".
2. **Remembered account.** "Remember on this device" stores `github.account` = `{token, login}` in `settings`. At start the app reads it and shows the login without calling GitHub; an expired token shows up as "GitHub didn't accept the token" on first use, which offers sign-in again. Without remember the token lives only in a closure inside the main-thread account store, never in React or store state.
3. **Blobs whenever signed in.** With a token every file is read from `GET /repos/{owner}/{repo}/git/blobs/{sha}` (`Accept: application/vnd.github.raw+json`), public repositories included; signed out, contents come from raw as before. ADR 0057's "two API calls" holds for signed-out imports only. A tree entry's blob SHA travels on the planned file.
4. **The client** (`@nf-builder/sources/github`) takes `token`, `bases` (API and raw origins, relative in a Studio), `proxied` and `credentials` options (file contents come from blobs whenever a token is held or the requests are proxied, else from raw), a `user()` call, and an `unauthorized` error kind for 401. No error message, field or stack holds the token (QA-33).
5. **Where the token is entered.** One "GitHub account" dialog, opened from a GitHub control in the header (for a project linked to GitHub, through Commit and push, ADR 0117 point 11; after the last divider, before the version picker; before Theme on the welcome header; hidden in read-only). The import dialog has no token field: it shows "Public repositories only. Sign in to import a private one." with "Sign in to GitHub…", or "Signed in to GitHub as <login>.", and a changed sign-in drops a listed review. Classic and fine-grained tokens are both accepted; the copy recommends a fine-grained token and links to GitHub's token page. This reads ADR 0113 point 2's "the import dialog's token field" as the shared account.
6. **Edge behaviours.** Signing out in one tab does not sign out others until they reload; Remember is chosen at sign-in; a 401 keeps the sign-in and offers to sign in again.
7. **Live test.** F-402 step 1 passes on a mocked GitHub; an opt-in live test (`F402_LIVE=1`) waits for a private test repository and token from the maintainer (Blockers, issue labelled `maintainer`).

IO-10 is amended.

## Consequences

- Signed-in imports cost one API request per file, within the 5,000 an hour a token gives; sarek has about 1,500 files.
- An expired remembered token is found on first use, not at start.
- The F-401 "not found" copy changes: private repositories can now be imported.

## Alternatives

- Check the remembered token at start: a request on every load, and none of it works offline.
- Ask for `GET /repos/{o}/{n}` to choose raw for public repositories: one more request and two paths when signed in.
- A token field in the import dialog as well: two places to manage one secret.
- Schema v3 for settings and v4 for baselines: two upgrade prompts for open tabs.
