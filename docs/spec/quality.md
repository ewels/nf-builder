# Quality attributes

Testing approach: ADR 0011.

## Performance budgets

CI measures these. A breach fails the build unless the PR raises the budget with a reason.

| ID | Budget |
|---|---|
| QA-01 | Initial JavaScript, gzipped, excluding Monaco and the optional language server: ≤ 450 KB |
| QA-02 | Time to interactive on the CI reference profile (Playwright, 4× CPU throttle of the page; Chromium can't throttle workers, ADR 0043): ≤ 3 s. Measured and reported in CI, not a merge gate (ADR 0030). |
| QA-03 | While the worker parses and models a project, the canvas and UI stay responsive and show loading progress. Parsing and modelling nf-core/sarek (pinned) in the worker finishes within 30 s on the CI reference profile (ADR 0029; the worker runs unthrottled, ADR 0043). |
| QA-04 | Apply an edit command on a file under 2,000 lines, re-parse and re-project: ≤ 100 ms at p95. Measured and reported in CI, not a merge gate (ADR 0030). |
| QA-05 | Canvas with 300 nodes: pan and zoom without frames over 32 ms in a Playwright trace. Measured and reported in CI, not a merge gate (ADR 0030). |
| QA-06 | Registry snapshot index: ≤ 300 KB gzipped. The module index is `registry/index.json`; ports are in `ports.json` (ADR 0035). |

## Accessibility

| ID | Requirement |
|---|---|
| QA-10 | WCAG 2.2 AA for everything outside the canvas drawing itself. |
| QA-11 | Palette, canvas (node focus, port connection by keyboard), details pane and popup are fully keyboard-operable (UX-70). |
| QA-12 | Colour is never the only signal. Node kinds differ by icon and word; channel kinds by handle shape and dash pattern (ADR 0101). |
| QA-13 | Text contrast ≥ 4.5:1 in the light and dark themes (ADR 0098). Honours `prefers-reduced-motion`. |
| QA-14 | axe checks pass on the main screens in CI. |

## Browsers

| ID | Requirement |
|---|---|
| QA-20 | Latest two versions of Chrome, Edge, Firefox and Safari on desktop. Playwright runs Chromium, Firefox and WebKit. |

## Security

| ID | Requirement |
|---|---|
| QA-30 | Strict Content Security Policy, in a `<meta http-equiv>` element at the start of every page's `<head>` (GitHub Pages sends no custom headers, ADR 0040): no inline scripts, `connect-src` limited to the ADR 0002 allow-list. Inline styles are allowed, because Monaco needs them; nothing else is loosened (ADR 0048). The policy governs the document only: Web Workers make no cross-origin requests (the document fetches and passes them data), and IO-41 scans every bundle. `frame-ancestors`, X-Frame-Options, nosniff, COOP, CORP and Permissions-Policy are unavailable. The app loads and works inside frames, including cross-origin iframes (ADR 0044). |
| QA-31 | Markdown previews are sanitised. Imported files are never executed. |
| QA-32 | Zip import enforces the IO-12 limits, refuses entries whose recorded sizes are implausible, and stops after 30 seconds (ADR 0053). |
| QA-33 | Tokens never appear in logs, exports or error reports. |
| QA-34 | Dependencies are kept current by Renovate. `pnpm audit` with high-severity findings fails CI. |
