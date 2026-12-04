# 0098. Adopt the design pass tokens, light and dark themes, self-hosted fonts and shared controls

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

ADR 0071 deferred visual polish to one design pass from a handover bundle. The bundle and the design are in `docs/design/` (tokens, reference component styles, component spec, 70 screenshots of the current app) and on the Claude Design canvas linked from its README. The maintainer approved the design on 2026-12-04 and asked for it to be built as features with PRs. The design leaves three choices to the implementation: how the fonts are served, how the theme is chosen and stored, and how the custom select and type-ahead controls replace native ones.

## Decision

- **Tokens.** `docs/design/tokens.css` becomes `apps/web/src/tokens.css`, the only place colours, type, spacing, radii, shadows, motion and layers are defined. The old `--color-*` names stay as aliases until no stylesheet reads them; F-709 removes them. Feature stylesheets read tokens only (no literal colours), checked by a unit test over `apps/web/src/**/*.css`.
- **Themes.** Light and dark. The default follows `prefers-color-scheme`; a header control (Light, Dark, System) overrides it. The choice is a UI preference in `localStorage` under `nf-builder:theme` (`"light"`, `"dark"` or absent for System); it is not part of a project or an export. An inline-free bootstrap in the entry module sets `data-theme` on `<html>` before React renders, so there is no flash and no CSP change (QA-30). Monaco gets two themes from `defineTheme` built from the code tokens and switches with the page; React Flow reads the tokens through CSS.
- **Fonts.** Inter and JetBrains Mono, variable, Latin subset, as `woff2` files committed under `apps/web/src/fonts/` with their OFL licences and a provenance note (npm package, version, SHA-256), declared with `@font-face` and `font-display: swap`. Vite serves them from the site's origin with hashed names. This is not a runtime dependency (no package in `package.json`), adds no host (IO-41) and no JavaScript (QA-01). System fonts remain the fallback stack.
- **Header.** Light, with the Nextflow mark (the maintainer allowed its use, 2026-12-04) beside the app name, replacing the dark header of `docs/mockup/1-main.png`.
- **Shared controls** (amends ADR 0071's "plain markup" interim): `apps/web/src/ui/` gains `Select` (ARIA 1.2 select-only combobox with a listbox), `Combobox` (type-ahead), `IconButton` (always with an accessible name and a tooltip), `Segmented` (radio group) and `FormRow`. Every native `<select>` in the app moves to `Select`. End-to-end tests that used `selectOption` reach the same choice through the listbox; what they assert does not change.
- **Node anatomy.** The kind colour moves to the node's header strip with the kind word and its icon; bodies are neutral. Spec UX-21 and UX-22 keep their meaning (kind icon, monospace name, subtitle, per-kind colours); their wording is amended to the header strip.
- **Order.** Four features in M7, before F-701, so the accessibility audit runs on the final markup: F-706 tokens, themes and fonts; F-707 shared controls; F-708 shell and canvas; F-709 forms, popup, dialogs and remaining screens. Visual baselines change in each; they are replaced from the CI artifact as ADR 0021 requires.

## Consequences

- One stylesheet defines the look; dark mode costs only token values.
- The site grows by the font files (measured in F-706 and recorded in its progress entry); initial JavaScript does not.
- Tests that picked options with `selectOption` change how they reach the option, never what they assert.
- Checked by F-706 to F-709's end-to-end tests, the token-only unit test, axe colour-contrast in both themes (F-706) and the visual baselines.

## Alternatives

- Fontsource packages as dependencies: a new runtime dependency for two static files.
- System fonts only: the design's metrics and code legibility depend on Inter and JetBrains Mono; the fallback stays for slow loads.
- A theme stored in the project: a reader's preference, not the pipeline's.
- Keeping native `<select>`: cannot show descriptions, kind badges or type-ahead as the spec asks, and renders differently on every platform.
- A component library (Radix, React Aria): weight and a dependency for five controls whose ARIA patterns are small.
