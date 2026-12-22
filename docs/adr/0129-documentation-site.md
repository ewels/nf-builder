# 0129. Serve a documentation site at the root of GitHub Pages, and the app under app/

- Status: Accepted (agent)
- Date: 2026-12-22

## Context

The maintainer asked for a documentation website: at the root URL of GitHub Pages, with the app on a sub-page, built with Starlight and `starlight-codeblocks`, themed from the style guide, and not in the Docker image. ADR 0040 serves the app at the root of the project site, https://ewels.github.io/nf-builder/.

## Decision

1. **A separate package.** `apps/docs` (`@nf-builder/docs`) is an Astro Starlight site. It is added to ADR 0003's table: role "The documentation site". It reads `apps/web/src/tokens.css`, the app's code theme and the root `scripts/`; nothing imports it.
2. **The app moves to `<base>/app/`.** This amends ADR 0040 and ADR 0041: the live registry snapshot is at `<base>/app/registry/` and the app's `version.json` at `<base>/app/version.json`. The origin is the same, so projects, settings and a remembered token in the browser are kept.
3. **Only the Pages build joins the two.** `pnpm build:docs` builds the docs and copies `apps/web/dist` to `apps/docs/dist/app`. The Studio image and Netlify builds still ship `apps/web/dist` alone, and an edit to the docs no longer matches the `Studio image` path filter.
4. **One set of design tokens.** The docs import `tokens.css`, which switches on `data-theme` as Starlight does, and `theme.css` maps Starlight's variables to it. Code blocks use the editor's theme.
5. **Links in the pages name the base.** Pages are plain Markdown, so links are written `/nf-builder/…`. `starlight-links-validator` fails the build when a link is broken or the site is built for another base. ADR 0040's rule against naming the base still holds for the app, the scripts and `pages.yml`.
6. **No Content-Security-Policy on the docs.** QA-30 is about the app, which holds projects and tokens. The docs are static, take no user content and load nothing from another host. `check:site` keeps checking the app.
7. **Readable by agents.** Each page has a Markdown copy, and the site has `llms.txt`.
8. **The app's header links to the docs** (UX-01), in a new tab and by their public address, because the Studio image and Netlify builds don't contain them. The narrow read-only header leaves it out, to stay on one row.

New build-time dependencies, all in `apps/docs`: `astro`, `@astrojs/starlight`, `starlight-codeblocks`, `starlight-links-validator`, `starlight-llms-txt`, `starlight-page-actions`, `astro-og-canvas` with `@expo-google-fonts/inter` (share cards), and `sharp`.

## Consequences

- A bookmark of the old address opens the docs, whose header and first button open the app.
- The docs share an origin with the app, so a script on a docs page could read what the app stores. The docs therefore load no third-party scripts, and `starlight-codeblocks`' run and playground features, which use other hosts, stay off.
- A broken link in the docs fails the CI `site` job and blocks a deploy of the app.
- Screenshots are captures of the real app and go stale when it changes; `docs/design/README.md` says how to retake them.

## Alternatives

- Docs under `/docs/`, app at the root: no move, but not what was asked.
- Two Pages sites or a second repository: GitHub Pages serves one site per repository, and docs should change in the same pull request as the app.
- Redirect the old address to the app: the root is the docs' home page.
