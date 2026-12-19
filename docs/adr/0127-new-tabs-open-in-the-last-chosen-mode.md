# 0127. New tabs open in the view mode last chosen

- Status: Accepted (agent)
- Date: 2026-12-19

## Context

UX-27 keeps a view mode per tab and opens every new tab in its first mode: Graph for a workflow, Form for a config, the schema or a meta.yml, Preview for Markdown and the metro map. On 2026-12-19 the maintainer said Split is "really helpful", but "it is a bit annoying that the viewer reverts to graph view on each new file selected": someone working in Split has to press S again for every file they open.

## Decision

1. **The last choice carries.** When the user picks a mode with the toggle or with G, S or C, the app remembers which of the three it was: the first (Graph, Form or Preview), Split or Code. A tab opened afterwards that offers that mode opens in it; one that doesn't (a code-only file tab, the Changes tab) opens as before. Picking the first mode returns new tabs to their default.
2. **Only new tabs.** Tabs already open keep their own mode, as UX-27 says. Selecting an open tab never changes its mode.
3. **Only the user's own choice.** A mode the app sets for the user (Split when jumping to a problem, ADR 0054; Split for a config option's Edit in code) is not remembered.
4. **For the session.** The choice lasts until the page is reloaded, across projects; nothing is stored.
5. Read-only still shows Graph (UX-04, F-703); the tab's mode is kept for when it widens.

## Consequences

- A user who works in Split or Code stays in it as they open files and step into subworkflows.
- A first-time user, and every tab before any choice, sees the default modes, so the existing first-open behaviour and baselines are unchanged.
- Spec: UX-27, FI-30 and FI-55 amended.
- Amends the opening mode of ADRs 0059 (Markdown), 0061 (config), 0092 (schema) and 0110 (metro map): each is now the default, used until the user picks another.

## Alternatives

- One mode for every tab, switched together: loses the per-tab mode that UX-27 and the problems jump rely on.
- Store the choice in local storage: the maintainer asked only that it not revert between files; a reload returning to the defaults keeps first-open predictable.
- Carry the exact mode name: Graph means nothing to a Markdown tab, so the choice is kept by position, as the G, S and C keys already are (ADR 0059).
