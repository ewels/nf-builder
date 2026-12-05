# Plan: F-702 performance budgets in CI

Step: on `main`, CI fails when QA-01, QA-03 or QA-06 is exceeded, and its budget report shows the QA-02, QA-04 and QA-05 measurements. Nothing here touches `apps/web` (F-710 to F-717 change the UI in parallel: use only `canvasReady` and workspace or engine hooks in benches, never visual selectors).

## Today

| Item | Today | Missing |
|---|---|---|
| QA-01 | CI `budget` job runs `check:budget` and fails when over; worker chunks excluded (ADR 0015) | machine-readable result; the worker decision |
| QA-03 | `pnpm bench` measures sarek's cold open (CI: 9.5 to 9.7 s of 30 s), reported only | the gate |
| QA-04 | measured and reported | nothing |
| QA-06 | `check:registry` gates the `Registry snapshot` and `Pages` workflows | a job in `CI` |
| QA-02, QA-05 | not measured | a measurement |
| Report | each job its own summary | one report of all six |

## Decisions (ADR 0104, Accepted (agent))

1. QA-01: worker chunks stay outside the gated initial-JS total (QA-01 is the initial load) and are reported as a separate row (engine worker, parser, catalogues). Supersedes the "until F-702" part of ADR 0015 by closing it.
2. QA-06 in CI: check the published `registry-snapshot` branch (same repo, read-only checkout, `persist-credentials: false`); the replay fixture stays covered by unit tests. A missing branch fails with a clear message.
3. QA-02 (reported): cold load of the app page, page CPU throttled 4x (ADR 0029/0043 profile), TTI = end of the last long task (over 50 ms) before a 1 s quiet window, measured after `canvasReady` on a template project; limit from `budgets.json`.
4. QA-05 (reported): a generated 300-node project (generator in `e2e/bench/canvas-300.ts`), scripted pan and zoom, frame durations from a CDP trace (DrawFrame intervals); report frames over 32 ms. The generated Nextflow must be lint-clean: add an oracle case.
5. QA-03 gate: median of 3 cold opens in fresh pages against the spec's 30 s; the report warns above 24 s.
6. The extra bench rows in F-702's notes (details, undo and redo, diagnostics, configView, plugin spec reads, sidecar variant) are not in the step: left in the notes, not built here.
7. Workflow edits recorded in ADR 0104 and the PR. A new required check is a maintainer setting: note it under Blockers only if needed.

## Files

- `scripts/budget-report.ts` (new): `interface Measurement { id: "QA-01"|…|"QA-06"; description: string; measured: number; limit: number; unit: "bytes"|"ms"|"frames"; gated: boolean; within: boolean; detail?: string }`; `writeMeasurements(ms, file)`, `mergeMeasurements(dir)`, `budgetMarkdown(ms)`, `budgetVerdict(ms)` (fails when a gated ID is over or missing; never on QA-02, QA-04, QA-05). Root script `budget:report <dir>` with its AGENTS.md row (`test/agents-md.test.ts` checks it).
- `scripts/budgets.json`: QA-02 and QA-05 entries from the spec's numbers (`docs/spec/quality.md`); QA-03 reason "gated (F-702, ADR 0104)".
- `scripts/check-bundle-budget.ts`: writes `budget-QA-01.json` (path flag or default `.cache/reports/`); a reported worker row from `.vite/worker-manifest.json`.
- `scripts/check-registry-snapshot.ts`: `--measurement <file>` writing the QA-06 row.
- `scripts/bench-report.ts`: Measurement rows for QA-02 to QA-05; QA-03 gated on the median of N cold opens.
- `e2e/bench/engine.bench.ts`: 3 cold opens in fresh pages.
- `e2e/bench/tti.bench.ts` (new, QA-02); `e2e/bench/canvas-300.bench.ts` and `e2e/bench/canvas-300.ts` (new, QA-05); `framesOver(trace, ms)` in `e2e/trace.ts`.
- `.github/workflows/ci.yml`: bench job renamed "Performance budgets (QA-02 to QA-05; QA-03 gated)", timeout 30 min, uploads `budget-*.json`; `budget` uploads `budget-QA-01.json`; new `registry-budget`; new `budget-report` (`needs: [budget, bench, registry-budget]`, `if: always()`) downloads the artifacts, runs `budget:report`, writes the table to the job summary, exits 1 on a gated breach or missing gated row.
- `docs/adr/0104-performance-budget-gates.md` + README row; `progress.md` Decisions line at the end.

## Tests (Vitest, in `pnpm check`)

- `test/budget-report.test.ts`: "F-702 QA-01 QA-03 QA-06: a gated measurement over its limit fails the verdict"; "F-702 QA-02 QA-04 QA-05: reported measurements over their limit don't fail"; "F-702: a missing gated measurement fails"; "F-702: the markdown lists all six IDs with measured, limit and gate".
- `test/bench-report.test.ts`: "F-702 QA-03: the median of cold opens is the gated value"; "F-702 QA-02 QA-05: rows come from budgets.json".
- `test/check-bundle-budget.test.ts`: "F-702 QA-01 ADR-0104: the worker chunks are reported and excluded from the gated total".
- `test/check-registry-snapshot.test.ts`: "F-702 QA-06: --measurement writes an over-limit row for an inflated fixture index".
- `test/e2e-trace.test.ts`: "F-702 QA-05: framesOver counts DrawFrame intervals over 32 ms".
- `test/workflows.test.ts`: "F-702 ADR-0104: budget-report needs budget, bench and registry-budget, runs always, and runs budget:report"; "F-702 QA-06: registry-budget checks out registry-snapshot with persist-credentials: false and runs check:registry"; replace (not weaken) the assertion that bench is not gated.
- Generator: "F-702 QA-05: generate300 projects to at least 300 nodes with no diagnostics".

(Use the existing test file names if they differ; grep first.)

## Tasks (each leaves `pnpm check` green)

1. ADR 0104, README row, progress Decisions line, `budgets.json` entries.
2. `budget-report.ts` + tests + `budget:report` script + AGENTS.md row.
3. QA-01 measurement output and worker row + tests.
4. QA-06 `--measurement` + tests.
5. `bench-report.ts` rows and median-of-3 cold open; check with `pnpm bench` (after `pnpm corpus:fetch`).
6. `generate300` + unit test + oracle case (`pnpm oracle` on that case if Java is available).
7. `framesOver` + `canvas-300.bench.ts`; `pnpm bench`.
8. `tti.bench.ts`; `pnpm bench`.
9. `ci.yml` jobs + `workflows.test.ts`.
