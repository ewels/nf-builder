# 0126. Delete projects from the welcome page with a one-click confirmation, and group the project switcher by scope

- Status: Accepted (agent)
- Date: 2026-12-17

## Context

On 2026-12-17 the maintainer asked for two changes. The welcome page's "Projects in this browser" card offered Open only, so a stored project could be deleted only by opening it first. The header's project switcher listed every stored project above a flat run of actions, mixing switching, actions on the open project and actions on every project.

The maintainer asked for "a bin icon to the left of open, with a custom tooltip that shows immediately on hover" and "a browser confirmation before deleting", and for the switcher to have New project first, then Open project with a fly-out listing the local projects, a separator, the open project's actions, and a separator before Export all projects, "as that's a different scope again". They then said the typed-name confirmation of ADR 0107 is "too obstructive": "just a modal saying are you really sure this can't be undone with a click is fine", used for the welcome page too instead of the browser confirmation.

## Decision

1. **Welcome delete.** Each row of "Projects in this browser" has an icon button with the bin icon to the left of Open, named "Delete <name>", with the shared tooltip "Delete project" shown at once on hover (the tooltip takes a delay, 0 here; 500 ms stays the default, UX-21). It opens the same Delete project dialog as the switcher (decision 3) for that project. It is not offered in read-only (UX-04).
2. **Switcher groups.** The panel reads: New project…, Open project (a fly-out of the stored projects, the open one marked current), a separator, Close project, Rename project…, Delete project…, Add docs publishing…, Add metro map…, Export project…, a separator, Export all projects…. The fly-out opens on hover, click, ArrowRight, Enter or Space; ArrowLeft or Escape closes it and returns focus to Open project. Read-only keeps the flat list of projects (UX-04).
3. **Delete dialog (supersedes ADR 0107's typed-name rule).** Delete project asks "Delete <name>?", says the project and its files leave this browser and this can't be undone, and offers Cancel (focused first) and an always-enabled "Delete project". The dialog can target any stored project, not only the open one.

## Consequences

- Deleting an old project no longer means opening it.
- Switching projects in the header takes one more step (open the fly-out); the end-to-end tests switch through a helper.
- One delete confirmation everywhere; deleting is one click after the dialog opens, with Cancel as the default focus.
- The switcher and welcome visual baselines change and come from CI (ADR 0021).
- Spec: UX-01 (the delete dialog and the switcher groups) and UX-60 change.

## Alternatives

- Keep ADR 0107's typed name: the maintainer found it obstructive.
- The browser's `confirm()` on the welcome page: unstyled, and a second way to confirm the same action.
- Keep the project list at the top of the switcher: mixes the three scopes the maintainer wanted apart.
