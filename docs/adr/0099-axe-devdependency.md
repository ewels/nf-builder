# 0099. Check accessibility in end-to-end tests with @axe-core/playwright

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-706 step 3 asks for axe colour-contrast checks in light and dark, and QA-14 (F-701) asks for axe on the main screens in CI. The repository has no accessibility engine.

## Decision

Add `@axe-core/playwright` 4.14.1 (with `axe-core` 4.14.1), MPL-2.0, as an exact-pinned root devDependency, used only by end-to-end tests. It is never imported by app code and is not shipped. F-706 runs only the `color-contrast` rule; F-701 widens it.

## Consequences

- Accessibility regressions fail in the existing Playwright jobs; no new CI job.
- MPL-2.0 is file-level copyleft; unmodified use in tests puts no obligation on the app. Listed in `docs/licences.md`.
- The dependency audit (QA-34) covers it like the other devDependencies.

## Alternatives

- Vendoring `axe.min.js` and injecting it: the same code without the package's update path.
- Lighthouse or pa11y: heavier, and a second browser driver.
