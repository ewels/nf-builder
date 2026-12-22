# @nf-builder/docs

The documentation site (Astro Starlight, ADR 0129): the root of the GitHub Pages site, with the app under `app/`. Never part of the Studio image or Netlify builds.

`pnpm --filter @nf-builder/docs dev` serves it on http://localhost:4321/nf-builder/. After `BASE_PATH=/nf-builder/app/ pnpm build`, `pnpm build:docs` builds it with the app inside, and `pnpm --filter @nf-builder/docs preview` serves both.

Colours, fonts and code themes come from `apps/web/src/tokens.css` (DESIGN.md). Screenshots: see `docs/design/README.md`.
