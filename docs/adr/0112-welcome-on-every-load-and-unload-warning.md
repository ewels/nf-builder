# 0112. Show the welcome page on every load and warn before leaving unsaved work

- Status: Accepted (agent)
- Date: 2026-12-06

## Context

ADR 0108 point 2 kept the old behaviour that a reload reopens the most recently opened project. In testing, the maintainer kept landing in a project imported days earlier, which was confusing. They asked for every load to show the welcome page with the stored projects listed, most recently opened first, so they choose between starting a new project and opening an existing one.

They also asked for a warning on leaving the page if work isn't saved. Projects autosave 500 ms after each applied command (IO-01), so most of the time nothing is lost. Work can still be lost in three cases: a save is still pending or in flight, a save failed, or the editor holds a draft that doesn't parse (ADR 0048). A draft that doesn't parse stays in the editor and is never written to storage.

## Decision

1. Loading or reloading the page never opens a project. The welcome page shows, listing the projects in this browser most recently opened first, each with Open (UX-60). This supersedes ADR 0108 point 2's "A reload still reopens the most recently opened project". Opening a project stays explicit: from the welcome page, the switcher, New project, Import or Restore.
2. While anything is not yet in storage (a save pending, in flight or failed, or a draft that doesn't parse), the page registers a `beforeunload` handler, so the browser asks before leaving or reloading. With everything saved there is no handler, and a reload doesn't prompt. The browser shows its own wording, which pages can't change.
3. In read-only (below 1024 px, UX-04) with no project open, the welcome page shows its projects list with Open, so a phone user can open a stored project after a reload. It leaves out the New project, From template and Import start cards, because creating and importing are editing. With no projects stored, the read-only "No project open" placeholder stays.

UX-04, UX-60 and IO-01 are amended. There is no stored-format change, no new dependency, no workflow edit and no change to package boundaries.

## Consequences

- End-to-end tests that relied on a reload reopening the latest project now open it from the welcome page after the reload. Their assertions are unchanged.
- Read-only tests open their project from the welcome page at the narrow size, so opening read-only still writes no sidecar (F-207).
- The `welcome-projects` baselines changed: no project is reopened and closed before the shot, so its row keeps the seeded "3 hours ago" rather than ADR 0108's "Opened just now".
- While start-up settles, the welcome layout shows instead of the builder shell, which ADR 0108 point 8 kept only so a reopened project would not flash the welcome.
- `openedAt` still orders the welcome page's list and the switcher.

## Alternatives

- Reopen on reload but not on a fresh visit: browsers don't reliably tell the two apart, and the maintainer asked for both to show the welcome page.
- Always warn on leaving: the prompt would show even when everything is saved, and people learn to dismiss it.
