# Data, import and export

## Storage

| ID | Requirement |
|---|---|
| IO-01 | Projects persist in IndexedDB (ADR 0002, ADR 0045: schema v1, written from the engine worker). Autosave runs 500 ms after each applied command. The header shows saved, saving or failed. While a save is pending, in flight or failed, or an editor holds a draft that does not parse, leaving or reloading the page asks first (ADR 0112). The leave prompt also shows while the open project is GitHub-linked and has unpushed changes (ADR 0114). |
| IO-02 | Layout lives in `.nf-builder/layout.json` inside the project (ADR 0008). Format v1 is written only by the engine; positions follow nodes across edits and undo (ADR 0052). |
| IO-03 | The app requests persistent storage on first save and warns at 80% of quota. Where persistence is refused (for example in an embedded frame) it says so quietly (ADR 0045). Both appear in a banner under the header that offers Back up all projects and can be hidden for the life of the page (ADR 0106). The banner shows on the welcome page too, where the storage line gives the usage and quota the browser reports (ADR 0108). |
| IO-04 | "Export all projects" (project switcher) downloads one zip of every project as a backup, `nf-builder-backup-YYYY-MM-DD.zip`: a versioned manifest and one folder per project with its files, layout and source. New project's Restore backup route accepts that zip back, with a "Backup file" picker, and restores every project as a new project (new ids, timestamps kept); a zip that isn't a backup is refused with a pointer to Import, and the Import route's zip picker still recognises a backup by its manifest and moves the dialog to Restore backup (ADR 0107); IO-12 limits apply unchanged and Export all warns when a backup exceeds them (ADR 0087). Backups are restored from the welcome page through Import's Restore backup route (ADR 0108). Backups carry each GitHub-linked project's baseline (IO-16) as an optional manifest field; older backups restore without one (ADR 0114). |

## Import

| ID | Requirement |
|---|---|
| IO-10 | GitHub import takes `owner/repo` or a github.com repository URL (with `.git`, a trailing slash, `www.` or `/tree/<ref>`), an optional branch, tag or commit (default branch if empty) and an optional token. It follows ADR 0009: two API calls, contents from raw, blobs API for private repos. Only github.com is accepted, and a whole repository is imported. Signed-in imports (the shared GitHub account's token, IO-15) read every file through the blobs API, public repositories too; signed-out imports are as before (ADR 0117). |
| IO-11 | Zip import unzips in the engine worker and strips a single top-level folder: one level, when every safe entry outside `__MACOSX/` lies under one folder and at least one file exists, decided before the ignore list (ADR 0053). |
| IO-12 | Both routes apply the size limit (1 MB per text file) and the default ignore list, editable before confirming; unsupported ignore lines block Create. Binary files (a NUL in the first 8,000 bytes, or not UTF-8) are stored as bytes, up to 10 MB each (10,000,000 bytes); binary files over 10 MB and text files over 1 MB are skipped and listed (ADR 0089). Limits guard against zip bombs: at most 20,000 entries (folders included), 200 MB uncompressed (recorded sizes) and a 200 MB zip. 1 MB is 1,000,000 bytes, shown in SI units (ADR 0053). For a GitHub import the file and size limits apply to the files selected after filtering, binaries are downloaded within the 10 MB binary limit (ADR 0089), and a truncated tree listing aborts the import (ADR 0057). Files added to an open project (UX-16) take the same limits: at most 20,000 files and 200 MB at a time, 1 MB per text file, binary files skipped (they are stored only through the two import routes, ADR 0089); loose files have no ignore list (ADR 0055). |
| IO-13 | The project records its source (repo and commit SHA, or zip name and hash) on the project record as `source`. GitHub imports record `{kind: "github", repo, ref, sha}` (ADR 0057); zip imports record `{kind: "zip", name, sha256}`, with `sha256` absent in insecure contexts. GitHub imports also store the baseline (IO-16); a push updates `sha` and `ref` (IO-18, ADR 0114). A project created with a new GitHub repository records `{kind: "github", repo, ref: null, sha}` at the repository's starting commit, with the baseline of the files it shares with it (ADR 0125). |
| IO-14 | Import never fails because of code the app can't model (ADR 0004). Only I/O errors and limit breaches abort an import. |
| IO-15 | Tokens are held in memory unless the user ticks "Remember on this device". The token is a fine-grained personal access token entered in the GitHub account dialog and shared by import and push; remembered tokens live in the IndexedDB `settings` store; in Seqera Studios the server holds the token and the page never sees it (ADRs 0114, 0115). The token needs Contents and Workflows: Read and write on the repositories the user syncs, and Repository creation: Read and write to create repositories from nf-builder; the account dialog's link opens GitHub's new-token page with those three permissions filled in (ADR 0125). |

## GitHub push

| ID | Requirement |
|---|---|
| IO-16 | A GitHub-linked project keeps a baseline: the commit it last matched (`source.sha`) and, per file taken from GitHub, the blob SHA-1 and mode at that commit. Its changes are the files added, modified or deleted against the baseline; remote files never imported are not changes (ADR 0114). |
| IO-17 | "Commit and push" writes one commit with the user's message, parented on `source.sha` and built on its tree, through the GitHub REST git data API. The commit message is a subject line and an optional extended description. The user chooses the target: the linked branch, which is fast-forwarded and is offered only while its head is still `source.sha`, or a new branch they name (prefilled `nf-builder/<yyyy-mm-dd>-<n>`), which is created and linked to GitHub's compare page to open a pull request. A project's first push defaults to a new branch, later ones to the branch it last pushed to (ADR 0118 point 12), except that a project created with a new repository in this browser session defaults to its default branch, when it can be fast-forwarded, until its first push (ADR 0125). A tag or commit import can only push to a new branch. A fast-forward that fails or a name that exists stops with an error; nothing falls back to another target, and it never force-pushes (ADR 0114). |
| IO-18 | After a push the project's `source.sha`, `source.ref` and baseline describe the pushed commit, written in one transaction; a failed push changes nothing locally. |
| IO-19 | In Seqera Studios the app is served by the Studio image, which proxies GitHub on the same origin with the container's `GITHUB_TOKEN`; the app finds it through `nf-builder-runtime.json` on its own origin and otherwise behaves as on GitHub Pages (ADR 0115). |
| IO-22 | Creating a repository (UX-60) calls `POST /user/repos` or `POST /orgs/{owner}/repos` with `auto_init: true` before anything is stored locally; a refusal stores nothing, and nothing falls back to another owner or name (ADR 0125). |

## Export

| ID | Requirement |
|---|---|
| IO-20 | Export writes a zip of all project files, with the layout sidecar optional. Files the user did not change are equivalent to what was imported (see glossary). Entries sit under one folder named after the project; files under the root `bin/` and under `resources/usr/bin/` are executable; names are UTF-8; every file is the stored text or, for a binary file, the stored bytes, byte for byte (ADRs 0062, 0089). |
| IO-21 | Exported projects pass `nextflow lint` with no errors when the imported project did (CI oracle, ADR 0011). For v0.1 this is checked on a CI-linted oracle pair exported after an edit; linting edited corpus exports is a follow-up (ADR 0062). |

## Registry

| ID | Requirement |
|---|---|
| IO-30 | One `RegistryClient` with live and snapshot implementations and automatic fallback to the snapshot (ADR 0009). The app reads live only once the registry allows cross-origin reads; until then the snapshot is its only source (ADR 0050). Plugin specs are read from the snapshot only, for declared plugins (ADR 0065). |
| IO-31 | The snapshot is built daily by a GitHub Action and served with the site: a module index (with `meta.yml` inputs and outputs, process or workflow, and legacy or typed), per-module bundles, a plugin index and plugin specs. The module index is split into `index.json` and `ports.json` (ADR 0035). |
| IO-32 | Inserting a module copies its bundle to `modules/<namespace>/<name>/` and adds `include { NAME } from '<namespace>/<name>'`. A module already present is reused, never duplicated or overwritten. As `nextflow module install` does, the bundle's top-level `tests/` and `modules/` are not copied, its pinned requires are vendored under its own `modules/`, and each vendored folder gets a `.module-info` with the directory checksum Nextflow computes. Bundles with binary files are refused in v0.1 (ADR 0088). Updating a registry folder replaces an unmodified, tracked folder with a fresh install of the snapshot's latest release, requires included; nothing outside the folder changes (ADR 0094). |
| IO-33 | Adding a plugin writes `id '<name>@<version>'` into the `plugins` block of `nextflow.config` (the snapshot's release; the file is created if missing, in the same undo step; a plugin already declared at any version is refused). The plugin's functions, operators and factories join the palette (listed under "From plugins"; a function or factory adds its include, an operator is inserted into an edge, ADR 0080), and its config scopes join the config editor. Plugins count when declared in top-level `plugins` blocks of the root `nextflow.config`, however they were added; a plugin declared at another version uses the snapshot release's spec (ADR 0065). |

## Privacy

| ID | Requirement |
|---|---|
| IO-40 | No telemetry and no third-party analytics. |
| IO-41 | Network calls go only to the hosts on the allow-list in ADR 0002. A CI check enforces this. |
