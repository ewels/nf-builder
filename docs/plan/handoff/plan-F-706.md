# Plan F-706: design pass foundations

Planner output, 2026-12-04, settled by the main session (section 4). Deleted on merge. Read ADR 0098, `docs/design/README.md` and `docs/design/tokens.css` first.

## Findings

1. Literal colours today (CSS only; TSX has none): `styles.css` 2–28 (token block, removed), 179, 186, 374, 491, 549, 558–559, 582, 641, 646, 674, 680–682, 749; `views/views.css` 29, 65, 73; `palette/palette.css` 13, 216–218, 227; `canvas/canvas.css` 178, 230; `popup/popup.css` 14, 318; `metro/metro.css` 14; `var()` fallbacks in `config/config.css` 130, 264 and `details/details.css` 218.
2. Names read but never defined: `--color-focus` (config.css 38, 251), `--color-link` (config.css 272), `--font-sans` (palette.css 333, 385; problems.css 178).
3. Names not aliased by `tokens.css`: `--color-header`, `--color-header-text`, `--color-header-disabled`; `--tone-{green,blue,amber,purple,pink,grey,red}-{fg,bg}`. Tone to kind: green = `--kind-factory-*`, blue = `--kind-process-*`, amber = `--kind-param-*`, purple = `--kind-workflow-*`, pink = `--kind-output-*`, grey = `--kind-operator-*`, red = `--danger-text` on `--danger-subtle`.
4. Taking `tokens.css` verbatim changes header 48→44, status 28→26, tabs 36→34, `--radius-1` 6→4, `--motion-fast` 150→120 ms, `--shadow-1`, accent blue→teal, error `#9b1c1c`→`#b42318`. Accepted.
5. Monaco is coloured through Shiki: `shikiToMonaco` defines every loaded Shiki theme and ends with `setTheme(themeIds[0])`; `languages.ts` calls it twice, so set the current theme again after each call. Colours must be `#rrggbb`. The DOM shows only `vs`/`vs-dark`. Editors set no `fontFamily` today.
6. React Flow 13 reads `--xy-*` variables and has a `colorMode` prop.
7. QA-30 `font-src 'self' data:` already allows the fonts; `scripts/security-policy.ts` unchanged. Fonts exceed Vite's inline limit, so they are emitted as hashed assets.
8. No axe in the repo (settled: add `@axe-core/playwright` 4.14.1, ADR 0099).
9. E2e assertions with hard-coded old colours: `canvas.spec.ts:209`, `connect.spec.ts:110` and `:136`, `mvp-shell.spec.ts:239` (`rgb(155, 28, 28)`), `details.spec.ts:83` (`rgb(47, 95, 208)`). Repoint each to read the expected value from the token the element uses (same intent; not a weakening).
10. `@visual` specs: app-shell-layout, canvas, config, connect, details, files, markdown, new-project, problems, read-only, view-modes (31 PNGs). All change; replaced from CI only (ADR 0021). Baselines stay light.
11. The Latin subset lacks `⌘ ⇧ ▲ ▸ ▾ ◆ ✕ ⠿`; they fall back per glyph. No italics files.

## 1. Files

### Fonts (vendored, no package dependency)

| File | Source |
|---|---|
| `apps/web/src/fonts/InterVariable.woff2` | `@fontsource-variable/inter@5.3.0` `package/files/inter-latin-wght-normal.woff2`, 48 256 bytes, SHA-256 `3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62` |
| `apps/web/src/fonts/JetBrainsMono-Variable.woff2` | `@fontsource-variable/jetbrains-mono@5.3.0` `package/files/jetbrains-mono-latin-wght-normal.woff2`, 40 404 bytes, SHA-256 `18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e` |
| `apps/web/src/fonts/OFL-Inter.txt`, `OFL-JetBrainsMono.txt` | `package/LICENSE` of each tarball |
| `apps/web/src/fonts/SOURCE.md` | package, version, tarball URL, npm integrity, file in tarball, committed name, bytes, SHA-256, and the refetch commands below |

```
D=$(mktemp -d) && cd "$D"
curl -fsSLO https://registry.npmjs.org/@fontsource-variable/inter/-/inter-5.3.0.tgz
curl -fsSLO https://registry.npmjs.org/@fontsource-variable/jetbrains-mono/-/jetbrains-mono-5.3.0.tgz
echo "sha512-$(openssl dgst -sha512 -binary inter-5.3.0.tgz | base64 -w0)"   # sha512-OupL48va4JNofb97w6NYeF9S7W/kHNKM0Er8Dem5nqi4jeOLrVJDoE8tZEpnMJmtkvNbB1EIPPwHcdkF6b1oUA==
echo "sha512-$(openssl dgst -sha512 -binary jetbrains-mono-5.3.0.tgz | base64 -w0)"   # sha512-F32xpS2NsGYoQi2ADSkKTgpJj7ozajsGgDJ8woTnqjmIB+dxDIqImjl4pXZVEExu8UFZ2ndhmX18EBS/hdz3Lw==
mkdir inter jbm
tar -xzf inter-5.3.0.tgz -C inter package/files/inter-latin-wght-normal.woff2 package/LICENSE
tar -xzf jetbrains-mono-5.3.0.tgz -C jbm package/files/jetbrains-mono-latin-wght-normal.woff2 package/LICENSE
```
Copy to the names above; check `sha256sum`.

`docs/licences.md`: one row per font (component with path and source package, use "UI typeface" / "code typeface (F-706, ADR 0098)", OFL-1.1, notes "Vendored; licence in `OFL-*.txt`, provenance in `SOURCE.md`; notices page is F-704's"), and one for `@axe-core/playwright` and `axe-core` 4.14.1, MPL-2.0, end-to-end tests only, not shipped.

### Tokens and stylesheets

- `apps/web/src/tokens.css` (new): copy of `docs/design/tokens.css` (font URLs `./fonts/...`), plus aliases on `:root, .theme-light, .theme-dark`: `--color-header: var(--surface)`, `--color-header-text: var(--text)`, `--color-header-disabled: var(--text-muted)`, and the `--tone-*` mapping in finding 3. No URLs in comments (`check:hosts` scans built CSS).
- `main.tsx`: `import "./theme/bootstrap";` first, then `import "./tokens.css";`, before `./styles.css`.
- `styles.css`: delete the `:root` block. Literals: `#5b667c`→`var(--border-strong)`; `#4a5468`→`var(--border)`; `#3d4659`→`var(--text-muted)`; `rgb(0 0 0 / 0.18)` shadow→`var(--shadow-3)`; `#ffb4a8`→`var(--danger)`; `#4a2e00` on `#ffd98a`→`var(--warning-text)` on `var(--warning-subtle)`; `rgb(20 26 38 / 0.45)`→`var(--overlay)`; `#b42318` text, background or border→`var(--danger)`; `#93370d`→`var(--warning-text)`; `#fff` on accent or danger→`var(--text-on-accent)`. `.app-header` gets `border-bottom: 1px solid var(--border)`.
- `views/views.css`: `#3d4659`→`var(--text-muted)`, `#6b7488`→`var(--text-disabled)`.
- `palette/palette.css`: `#3d4659`→`var(--text-muted)` (recompute its contrast comment); badge `#78350f`/`#fbe8c4`/`#e0b565`→`var(--warning-text)`/`var(--warning-subtle)`/`var(--warning)`; `#9b1c1c`→`var(--danger)`; `var(--font-sans, inherit)`→`var(--font-ui)`.
- `canvas/canvas.css`: `#8a93a6`→`var(--edge)`, `#fff`→`var(--text-on-accent)`; a `.react-flow` block mapping `--xy-background-color: var(--canvas-bg)`, `--xy-background-pattern-color: var(--canvas-dot)`, `--xy-edge-stroke` and `--xy-connectionline-stroke: var(--edge)`, `--xy-handle-background-color: var(--surface)`, `--xy-handle-border-color: var(--edge)`, `--xy-minimap-background-color: var(--surface)`, `--xy-minimap-mask-background-color: var(--overlay)`, `--xy-minimap-mask-stroke-color: var(--border-strong)`, `--xy-minimap-node-background-color: var(--surface-sunken)`, `--xy-minimap-node-stroke-color: var(--border)`, `--xy-controls-button-background-color: var(--surface)`, `-hover: var(--surface-2)`, `--xy-controls-button-color` and `-hover: var(--text)`, `--xy-controls-button-border-color: var(--border)`, `--xy-controls-box-shadow: var(--shadow-2)`, `--xy-edge-label-background-color: var(--surface)`, `--xy-edge-label-color: var(--text)`, `--xy-node-color: var(--text)`, `--xy-attribution-background-color: var(--surface)`.
- `popup/popup.css` (14, 318), `metro/metro.css` (14): `var(--overlay)`.
- `config/config.css`: drop the fallbacks; `--color-focus`→`var(--focus)`; `--color-link`→`var(--accent)`. `problems/problems.css`: `--font-sans`→`--font-ui`. `details/details.css`: drop the fallback.
- Other `--color-*` aliases stay; F-709 removes them.
- `index.html`: `<meta name="color-scheme" content="light dark">` after the policy meta (the policy meta must stay first).

### Theme state (`apps/web/src/theme/`)

```ts
export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export const THEME_STORAGE_KEY = "nf-builder:theme"; // raw "light" | "dark" | absent (not zustand persist JSON)
export const THEME_CHOICES: readonly ThemeChoice[];
export function parseThemeChoice(stored: string | null): ThemeChoice; // anything else -> "system"
export function resolveTheme(choice: ThemeChoice, systemDark: boolean): ResolvedTheme;
export function applyThemeChoice(choice: ThemeChoice, root: HTMLElement): void; // light/dark set data-theme; system removes it
export interface ThemeState { readonly choice: ThemeChoice; readonly resolved: ResolvedTheme; setChoice(choice: ThemeChoice): void }
export interface ThemeEnv { storage?: () => Pick<Storage, "getItem" | "setItem" | "removeItem">; matchMedia?: (q: string) => MediaQueryList; root?: HTMLElement }
export function createThemeStore(env?: ThemeEnv): StoreApi<ThemeState>; // reads storage (safe, like layout/safe-storage.ts), applies, listens to "(prefers-color-scheme: dark)"
export const themeStore: StoreApi<ThemeState>; // lazy
export function startTheme(): void; // idempotent
export function useTheme<T>(selector: (s: ThemeState) => T): T;
```
`theme/bootstrap.ts` is just `startTheme();`.

### Header control

`shell/theme-control.tsx`: `<div role="radiogroup" aria-label="Theme" className="theme-control">` with three native labelled radios Light, Dark, System (`name="theme"`), checked from `useTheme(s => s.choice)`, `onChange` → `setChoice`. Rendered in the editable and read-only headers (`app-header.tsx`, after `.header-actions`; `margin-left: auto` in read-only). No sideways scroll at 320 px (`read-only.spec.ts:119`). F-707's Segmented replaces it later.

### Monaco

`code/code-theme.ts`:
```ts
export const CODE_THEME_NAMES: Readonly<Record<ResolvedTheme, string>>; // nf-builder-light, nf-builder-dark
export const CODE_THEME_TOKENS: readonly string[]; // --code-bg, --code-gutter, --code-line-number, --code-keyword, --code-string, --code-type, --code-comment, --code-number, --text, --selection-subtle, --surface, --border, --success-subtle, --danger-subtle
export function readCodeTokens(theme: ResolvedTheme, doc?: Document): Readonly<Record<string, string>>; // hidden probe div with class theme-light/theme-dark
export function codeTheme(theme: ResolvedTheme, tokens: Readonly<Record<string, string>>): ThemeRegistrationRaw; // throws on non-#rrggbb
export function readFontMono(doc?: Document): string;
```
`code/languages.ts`: drop `github-light` and `NEXTFLOW_THEME`; load both themes; `monaco.editor.setTheme(currentCodeTheme())` after every `shikiToMonaco`; export `currentCodeTheme()`; subscribe once to `themeStore`; `remeasureFonts()` on `document.fonts` `loadingdone`; fix the header comment. Editors (`code/code-editor.tsx:123`, `code/text-diff.tsx:59`, `popup/closure-editor.tsx:54`, `popup/declaration-editor.tsx:96`): `theme: currentCodeTheme()`, `fontFamily: readFontMono()`.

### React Flow

`canvas/workflow-canvas.tsx`: `colorMode={useTheme(s => s.resolved)}`.

## 2. Tests (first)

Unit:
- `apps/web/test/design-tokens.test.ts`: no literal colour in `apps/web/src/**/*.css` except `tokens.css` (declaration values only, comments and strings stripped; flags hex, rgb/hsl/hwb/lab/lch/oklab/oklch/color(), named colours, `var()` fallbacks; allows transparent, currentColor, inherit, initial, unset, none, `color-mix()` of vars, system colours under `forced-colors`); no literal colour in `.ts`/`.tsx` string literals or fill/stroke/color attributes other than currentColor/none; every custom property read is defined in `tokens.css`, in that stylesheet, or allow-listed (`--port-row`, `--xy-*`); every light colour token has a dark value and the prefers-color-scheme block equals the `data-theme="dark"` block; a self-test of the scanner. Exceptions and reasons in the file header: tokens.css; CSS keywords; the metro SVG (exported file, nf-metro palette, must match GitHub); vendor stylesheets; script-set properties.
- `apps/web/test/fonts.test.ts`: SHA-256 of each woff2 equals `SOURCE.md`, OFL licence beside it; `tokens.css` declares both with `font-display: swap` from `./fonts/` and system fallbacks.
- `apps/web/test/theme.test.ts`: absent or unknown → System; Dark stores `"dark"` and sets `data-theme`; System removes both; system change re-resolves under System; throwing storage falls back to System.
- `apps/web/test/theme-control.test.tsx`: radio group Theme with Light, Dark, System, System default; choosing Light updates the store; shown in read-only.
- `apps/web/test/code-theme.test.ts`: names and `--code-bg`→`editor.background`; tokenising Nextflow (`process X { … }`, `'hi'`, `// note`, `42`) colours keyword, string, comment, number with the matching tokens in each theme; rejects non-hex.

E2e `e2e/theme.spec.ts` (+ `e2e/theme.ts` helpers), names start `F-706 step N`:
1. System default via `emulateMedia` (no `data-theme`, System checked, body bg = dark `--bg`, live change on emulate light); the control overrides and is remembered after reload (`localStorage["nf-builder:theme"]`), System clears it; also Light under a dark system.
2. Fonts: every `font` request is `${origin}/nf-builder/assets/*.woff2`; `document.fonts` has Inter and JetBrains Mono loaded; no CSP violations (`watchForCspViolations`); first head meta unchanged.
3. axe `color-contrast` only (`new AxeBuilder({ page }).withRules(["color-contrast"])`), no violations on welcome and builder with a node selected (`openFixture`, `canvasReady`, `selectNode`), light and dark. Fix violations by choosing the right token, never by changing token values.
4. Split view: light `vs`, Monaco bg = light `--code-bg`, a keyword span = light `--code-keyword`, `.react-flow__background` = light `--canvas-bg`; choose Dark → `vs-dark` and dark values; then System with an emulated change; a `window.__noReload` marker survives.

## 3. Tasks

1. Vendor the fonts, licences rows, `fonts.test.ts`.
2. `tokens.css`, imports, delete the old `:root` block, header aliases and border, `color-scheme` meta. Check `pnpm build && pnpm check:hosts && pnpm check:budget`, `BASE_PATH=/nf-builder/ pnpm build && pnpm check:site`, two hashed woff2 in `dist/assets`.
3. `design-tokens.test.ts` first, then remove every literal and undefined name; repoint the five e2e colour assertions; `pnpm test:e2e -- --grep "F-205|F-302|F-206|F-309"`.
4. Theme state and bootstrap, `theme.test.ts`.
5. Header control, `theme-control.test.tsx`; `pnpm test:e2e -- --grep "F-201|F-703"`.
6. React Flow `--xy-*` and `colorMode`; `--grep "F-205|F-206"`.
7. Monaco themes and fonts, `code-theme.test.ts`; `--grep "F-208|F-304|F-605|F-607"`.
8. `e2e/theme.spec.ts` steps 1, 2, 4.
9. `pnpm add -Dw @axe-core/playwright@4.14.1`, step 3 test, contrast fixes.
10. Main session: spec UX-01 and QA-13, progress, notes, PR, baselines from CI.

## 4. Settled (main session, 2026-12-04)

1. `@axe-core/playwright` 4.14.1 as a root devDependency: ADR 0099.
2. Header light now via the aliases; F-708 adds the Nextflow mark.
3. Notes appended: F-708 removes `--tone-*`, F-709 `--color-header*` with the other aliases.
4. Token-test exceptions as listed in section 2.
5. Take `tokens.css` metrics verbatim.
6. Add the `color-scheme` meta.
7. OFL notices go on F-704's notices page (note appended to F-704).
8. Native radio group for the control; 9. teal focus outlines are interim until F-708/F-709; 10. no cross-tab sync; 11. Monaco uses `--font-mono` with `remeasureFonts()`; 12. no dark visual baselines in F-706.
