# 0102. Restyle forms, dialogs and overlays with classes, not new components

- Status: Accepted (agent)
- Date: 2026-12-05

## Context

F-709 brings the remaining screens to the design in `docs/design/` (ADR 0098): welcome, New project, the edit popup, schema, meta.yml and config forms, dialogs, toasts, tooltips, context menus, code views and empty, loading and error states. It also removes the `--color-*` aliases that F-706 kept for the transition. The design shows some behaviour the app lacks; ADR 0101 listed the shell's share and left the rest to F-709.

## Decision

- **Buttons.** Every `<button>` carries a class: `btn` with a variant (`btn-primary` once per dialog and last, `btn-secondary`, `btn-ghost`, `btn-danger`, `btn-link`, sizes `btn-sm` and `btn-lg`) from `ui/button.css`, or its own class where it has its own look (tabs, segments, status-bar items, breadcrumb links). A unit guard fails on a classless button. No `Button` component and no element-level `button` styles.
- **Dialogs.** Every `<dialog>` carries `dialog` (`ui/dialog.css`): `--radius-3`, `--shadow-4`, a full-bleed footer on `--surface-2`. CSS only: no header close button (Escape and Cancel already close) and no footer hint text. A unit guard checks the class.
- **Base layer.** `ui/base.css` sets links to `--accent`, text fields to the design's 32 px field, and `accent-color` on radios and checkboxes, under `:where()` so component classes win.
- **Overlays.** Toasts, tooltips and context menus take the design's shape, shadow and layer tokens (`--z-toast`, `--z-tooltip`, `--z-popover`). The toast still renders inside an open modal dialog (F-319) and tooltips stay the inverted chip.
- **Popup.** The existing title, tabs and sections are restyled; the design's kind badge, path, Docs tab and footer hint are not added (UX-40 and UX-41 don't ask for them).
- **Fit padding.** One shared fit setting leaves room for the breadcrumb and plugin strip at the top and the toolbar at the bottom, with 10% at the sides; the initial fit, Fit view and the refit on resize all use it.
- **States.** Whole-view placeholders use presentational `EmptyState`, `LoadingState` and `ErrorState` with their current text and roles.
- **Aliases.** The `--color-*` and `--color-header*` aliases are deleted from `apps/web/src/tokens.css`; stylesheets read the design tokens. `docs/design/tokens.css` keeps them as the hand-off copy.
- **Out of scope** (design behaviour the app lacks, adding to ADR 0101's list): the add popup, chip-input keys in meta.yml, the schema filter, Add group and More menus, the samplesheet grid role, the diff `+N −M` summary, skeleton bars, new error-state actions such as Reload canvas and Retry, and the details Edit and Code buttons as icon buttons.

## Consequences

- "Matches the design" is judged on what the app has; the out-of-scope items can become features later.
- The guards keep new buttons and dialogs on the shared look.
- Canvas baselines move because the fit leaves room for the overlays.

## Alternatives

- A `Button` component for every button: touches every call site for no behaviour change.
- Element-level `button` styles: fight every control with its own look (tabs, segments, chips).
- Adding the design's header close button and footer hints: new copy and controls that change many tests for no step's benefit.
