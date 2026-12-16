# 0113. Keep the design reference in DESIGN.md and a generated style guide

- Status: Accepted (agent)
- Date: 2026-12-16

## Context

The design hand-off in `docs/design/` (artboards, before-and-after boards, 70 screenshots of the app before the redesign, the audit, reference `tokens.css` and `components.css`) and the first mockup in `docs/mockup/` served ADRs 0098 to 0112. The app now matches the design and has moved past it in places (record editor, suggest fields, directive picker, project palette section). The hand-off pointed at a design canvas outside the repository that contributors to an open-source project can't open, some of its images were missing, and its screenshots showed the old interface. Agents changing the front end had no single, current rulebook to follow.

## Decision

- `DESIGN.md` at the root is the design reference, in the [design.md](https://github.com/google-labs-code/design.md) format: YAML front matter with the tokens, and hand-written sections for principles, colour, type, layout, elevation, shapes, motion, voice, components and do's and don'ts.
- `pnpm gen:design` (`scripts/gen-design.ts`) generates, from `apps/web/src/tokens.css`, the front matter, the style guide `docs/design/style-guide.html` and `docs/design/token-reference.html`; `--pdf` prints the style guide to `docs/design/style-guide.pdf`. The style guide is an A4 landscape book for people (principles, foundations, components with their states, voice, do's and don'ts, screens), its layout and words in `scripts/design-book.ts`; its specimens use the app's own stylesheets and class names, so agents can screenshot a page and compare it with the app. The token reference lists every token for lookup. A unit test runs `--check`, and `--pdf` fails when a page's content overflows.
- `docs/design/components.md` keeps the per-component states, keys and ARIA from the old hand-off, updated. `docs/design/screens/` holds the current screens in light and dark, with the capture spec and config to retake them.
- `apps/web/test/design-lint.test.ts` enforces what a test can: every `var(--x)` is defined, colours and font families are written only in `tokens.css`, and no native `<select>` or `<datalist>`.
- The old hand-off and `docs/mockup/` are removed; they remain in git history. Accepted ADRs that cite their paths are not edited.

## Consequences

Front-end work has one current reference, readable by people and agents, checked against the tokens on every `pnpm check`. Changing a token means running `pnpm gen:design --pdf`; a visible change should also recapture the screens, which is manual. The PDF (about 4 MB) and the screens (about 2 MB) add binary weight to the repository.

## Alternatives

- Keep the hand-off and add `DESIGN.md` beside it: leaves stale and broken references that mislead agents.
- Hand-written style guide: drifts from `tokens.css`; generating it keeps them in step.
- Storybook: a new dependency and build for what a static page and a lint test cover.
