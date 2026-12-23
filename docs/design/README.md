# Design

The design reference for nf-builder's interface. Start with [DESIGN.md](../../DESIGN.md) at the root of the repository: principles, tokens and the rules for front-end work.

| File | What it is |
|---|---|
| [`../../DESIGN.md`](../../DESIGN.md) | The rules, in the [design.md](https://github.com/google-labs-code/design.md) format. Its YAML front matter is generated from the tokens; its body is hand-written. |
| [`components.md`](components.md) | States, sizes, keys and ARIA for each shared component. |
| [`style-guide.pdf`](style-guide.pdf) | The style guide: principles, colour, type, space, components with their states, voice, do's and don'ts, and the screens, as an A4 landscape book. Generated. |
| [`style-guide.html`](style-guide.html) | The same pages as HTML, using the app's own stylesheets: open it from a checkout (it links `apps/web/src/`) and screenshot a page to compare with the app. Each page has an id, `#p1` to `#pN`. Generated. |
| [`token-reference.html`](token-reference.html) | Every token in light and dark, with the shared components: for lookup, not for reading. Generated. |
| [`screens/`](screens/) | The main screens of the app at 1440 by 900 (read-only at 900), light and dark. |

The tokens live in `apps/web/src/tokens.css`. `apps/web/test/design-lint.test.ts` checks the rules a test can check (defined custom properties, colours and fonts only in `tokens.css`, no native `<select>` or `<datalist>`).

## Updating

After changing tokens, the screens or the style guide's pages (their layout and words are in `scripts/design-book.ts`):

```bash
pnpm gen:design --pdf
```

To recapture the screens, build the app, serve it under `/nf-builder/` on port 4180, and run the capture spec with its config (both are kept as `.txt` so the type check skips them):

```bash
BASE_PATH=/nf-builder/ pnpm build
```

The palette needs the registry snapshot, which the `Pages` workflow adds to the site from the branch `registry-snapshot`. Without it, the screens say that no snapshot is available:

```bash
git fetch origin registry-snapshot && git archive FETCH_HEAD registry | tar -x -C apps/web/dist
```

```bash
mkdir -p .cache/site && ln -sfn "$PWD/apps/web/dist" .cache/site/nf-builder && python3 -m http.server 4180 --bind 127.0.0.1 --directory .cache/site
```

In another shell:

```bash
cp docs/design/screens/screens.cap.ts.txt docs/design/screens/screens.cap.ts && cp docs/design/screens/capture.config.ts.txt docs/design/screens/capture.config.ts && npx playwright test --config docs/design/screens/capture.config.ts; rm docs/design/screens/screens.cap.ts docs/design/screens/capture.config.ts
```

The screenshots land in `docs/design/screens/` (set `SCREENS_DIR` to change that, `SCREENS_BASE_URL` for another server, `PW_CHROMIUM_EXECUTABLE` for another browser). The documentation site uses some of the same screens, as WebP in `apps/docs/src/assets/screens/<name>-<theme>.webp`. Screens 16 and 17 are only for its tutorial: keep them out of this folder. Quantise them to 256 colours to keep the repository small, then run `pnpm gen:design --pdf`.

## History

The original design hand-off (artboards, the before-and-after boards, screenshots of the app before the redesign, the design audit and the first mockup) was removed in ADR 0113 once the app matched it. It is in git history before that ADR; ADRs 0098 to 0112 and the feature plans in `docs/plan/handoff/` refer to those paths.
