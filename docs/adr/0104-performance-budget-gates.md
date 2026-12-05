# 0104. Gate QA-01, QA-03 and QA-06 in CI and report the rest in one budget report

- Status: Accepted (agent)
- Date: 2026-12-05

## Context

F-702 asks that CI fails when QA-01, QA-03 or QA-06 is exceeded and that its budget report shows the QA-02, QA-04 and QA-05 measurements. Today the `budget` job gates QA-01 but leaves worker chunks out (ADR 0015, "until F-702"); `pnpm bench` measures QA-03 and QA-04 and only reports them (ADR 0030); `check:registry` gates the `Registry snapshot` and `Pages` workflows but nothing in `CI`; QA-02 and QA-05 aren't measured; each job writes its own summary. ADR 0029 and ADR 0043 fix the reference profile: the page is CPU-throttled 4x, workers can't be throttled and run unthrottled.

## Decision

1. **QA-01 and workers.** Worker chunks stay outside the gated initial-JavaScript total, because QA-01 is the initial load and workers start after it. They are reported as a separate, ungated row (engine worker, parser, catalogues) read from `.vite/worker-manifest.json`. This closes the "until F-702" part of ADR 0015.
2. **QA-06 in CI.** A `registry-budget` job checks out the published `registry-snapshot` branch of this repository (read-only, `persist-credentials: false`) and runs `pnpm check:registry` on it with `--measurement`. A missing branch fails with a message saying so. The replay fixture stays covered by unit tests. Only the QA-06 size gates: the check step has `continue-on-error`, so another integrity problem in the published snapshot doesn't fail `CI`, and `budget-report` fails when the QA-06 row is missing or over. This narrows ADR 0035 ("`Registry snapshot` is not a merge gate") for the QA-06 size of the published index only, because a growing index is a cost to every user's first load and F-702 asks for it in CI; all other snapshot checks stay with the `Registry snapshot` workflow.
3. **QA-02 (reported).** Cold load of the app page with the page CPU throttled 4x (the ADR 0029 and 0043 profile). Time to interactive is load, open and first canvas of the `f205-canvas` fixture, to the end of the last long task (over 50 ms) before a 1 s quiet window. The limit is `QA-02.maxMs` in `scripts/budgets.json` (3000 ms).
4. **QA-05 (reported).** A generated 300-node project (`e2e/bench/canvas-300.ts`), scripted pan and zoom, frame durations from a Chromium trace (`DrawFrame` intervals, or the compositor commit of each main-thread frame when the trace has none, as in the headless shell; that fallback includes the input round-trip latency and over-states jank, and the row's detail says when it was used). The measurement is the number of frames over `QA-05.maxMs` (32 ms), the limit is 0 frames. The generated Nextflow must be lint-clean, so an oracle case covers it.
5. **QA-03 gate.** The median of three cold opens, each in a fresh browser context (empty caches, new engine worker) that must return a revision, against the spec's 30 s. The report warns above 24 s (80%).
6. **Left out.** The extra bench rows in F-702's notes (details, undo and redo, diagnostics, configView, plugin spec reads, the sidecar variant) are not in the step and are not built here.
7. **Workflow edits.** `.github/workflows/ci.yml`: the `bench` job is renamed "Performance budgets (QA-02 to QA-05; QA-03 gated)" with a 30-minute timeout and uploads `budget-*.json`; `budget` uploads `budget-QA-01.json`; new `registry-budget`; new `budget-report` (`needs: [budget, bench, registry-budget]`, `if: ${{ !cancelled() }}`) merges the artifacts with `pnpm budget:report`, writes the table to the job summary and exits 1 on a gated breach or a missing gated row. Making a new job a required check on `main` is a repository setting for the maintainer.

Each job writes a machine-readable `Measurement` (`id`, `description`, `measured`, `limit`, `unit`, `gated`, `within`) as `budget-<id>.json`; `scripts/budget-report.ts` merges and renders them. QA-02, QA-04 and QA-05 never fail the verdict (ADR 0030).

## End-to-end run

The benches are outside the default Playwright config, so `pnpm bench` is this feature's end-to-end run (F-702 step runs: `pnpm build && pnpm check:budget && pnpm bench && pnpm budget:report .cache/reports`; QA-06 has no local row).

## Consequences

- A regression in the three gated budgets fails `CI` on `main` and on pull requests; the other three show in one table.
- The `bench` job runs sarek three times, so it takes longer (about 30 minutes at most).
- The worker size is visible but not limited; a limit would need its own decision.
- Budgets move only through `scripts/budgets.json`, with a reason.

## Alternatives

- Count worker chunks in QA-01: QA-01 is the initial load, and the engine worker with its catalogues would use most of the budget.
- Gate QA-06 on the replay fixture only: it doesn't see the real snapshot growing.
- Gate on one cold open of sarek: CI runs vary by seconds; the median of three is steadier.
- Gate QA-02, QA-04 and QA-05: ADR 0030 keeps them reported.
