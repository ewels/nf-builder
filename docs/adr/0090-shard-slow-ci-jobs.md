# 0090. Shard the slow CI jobs across runners without dropping any check

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

On a PR the CI wall time was set by three jobs: Playwright all tests on Chromium (13 min, about 360 tests on one runner with `workers: 1`), Corpus parse vs `nextflow lint` (12 min, almost all in `pnpm test:corpus`) and the Nextflow oracle (9 min, one `nextflow` call at a time). Every feature waits on CI twice or more (ADR 0015, ADR 0040), so this throttled the whole build. ADR 0018 and AGENTS.md require the catalogue, corpus-parse and oracle checks on every PR; ADR 0021 requires visual baselines from the `playwright-chromium` artefact. A flaky e2e race (F-305, fixed in #91) shows that more workers per runner would trade speed for flakiness.

## Decision

- **Chromium e2e:** a 4-leg matrix runs `pnpm test:e2e -- --shard=i/4`, still `workers: 1` per runner; `pnpm smoke` (F-004) runs in shard 1. Each leg uploads `playwright-chromium-shard-N`; a job "Playwright chromium artifact" merges them into `playwright-chromium`, so the ADR 0021 procedure is unchanged (the HTML report is one shard's; the `-actual.png` files are all there). Firefox and WebKit smoke are unchanged.
- **Corpus parse:** a 4-leg matrix runs `pnpm test:corpus --shard=i/4` (vitest file sharding; 20 files, 440 tests across the legs). `.cache/corpus-lint` is cached by `actions/cache`, keyed on the pins, `upstream.json`, the lint tool and the fixtures, since `nextflow lint` on a fixed pin and release is deterministic. Reports upload as `parse-corpus-report-shard-N`.
- **Oracle:** `pnpm oracle --shard i/n` splits cases, fixtures and printer trees by position; CI runs 4 legs, each uploading `nextflow-oracle-shard-N`. A unit test checks the shards together give exactly the rows of an unsharded run.
- Check names gain "shard i/4". The `main` branch has no required status checks, so nothing else changes; the merge gate stays "every check run on the PR head passes".

## Consequences

- Each job should finish in about 3 to 5 min instead of 9 to 13; total runner minutes rise a little (setup per leg).
- Corpus-lint is skipped only when its inputs are unchanged; every corpus test and oracle case still runs on every PR.
- The oracle and corpus reports are now four artefacts each.

## Alternatives

- More Playwright workers per runner: cheaper, but exposes races like F-305's.
- `--jobs N` inside the oracle: the runner is sequential by design; sharding needed less change.
- Run corpus-parse and the oracle only when relevant files change: faster still, but drops the "always run" rule of ADR 0018.
