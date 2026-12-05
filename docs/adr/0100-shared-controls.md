# 0100. Keep tab semantics for the sidebar switch and scope the shared controls

- Status: Accepted (agent)
- Date: 2026-12-05

## Context

ADR 0098 adds shared controls in `apps/web/src/ui/` and calls the sidebar switch (Components, Files) a segmented radio group. The sidebar is today a correct tablist with tabpanels, which F-204 and about a dozen end-to-end tests rely on. The design also lists the palette search, registry, Add scope, Add option and an add popup as type-ahead users. Plan: `docs/plan/handoff/plan-F-707.md`.

## Decision

- The sidebar switch looks like a segmented control but keeps tablist, tab and tabpanel semantics (`Segmented semantics="tabs"`). View mode, value mode and the theme control are radio groups.
- `Combobox` replaces the directive picker in F-707. The palette and registry search stays a filter over draggable items (UX-11, UX-14, UX-15); Add scope and Add option keep buttons because their descriptions hold links; the design's add popup is not a feature of the app.
- A sixth control, `Listbox`, replaces the Include dialog's `<select size>`, which is a visible list rather than a dropdown.
- The value-mode radio group is not a kind control (UX-42): F-303 step 4's checks for kind controls exclude `[data-field$=".mode"]`, as its unit test already did for the mode select.
- Unit tests that read native `<select>` markup are rewritten to role-level checks of the same strength.

## Consequences

- Screen reader users keep tab navigation for the sidebar; tests keep their tab locators.
- Type-ahead behaviour is consistent where a list is picked from; filters stay filters.

## Alternatives

- Radio semantics for the sidebar: changes what F-204 asserts and every tabpanel locator, for no user benefit.
- Combobox for the palette search: a list of draggable buttons is not a listbox; it would change UX-11 to UX-15.
