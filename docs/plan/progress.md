# Progress log

Append-only. Newest entry at the bottom. One entry per agent session or human working session.

```
## YYYY-MM-DD · <feature id or "planning"> · <who>
- Did: what changed (files, PR link)
- State: passing / partial / blocked
- Next: the next concrete step
- Decisions: calls made for the maintainer, with ADR or question links, or "none"
- Blockers: anything only the maintainer can unblock, or "none"
```

## 2026-11-21 · planning · Claude with Phil Ewels
- Did:
  - spec (`docs/spec/`), ADRs 0001–0013, roadmap, feature list, open questions;
  - `AGENTS.md`, MIT licence;
  - research notes in `docs/research/`;
  - six-screen mockup, linked from `docs/spec/README.md`.
- State: no code yet.
- Next: maintainer reviews the Proposed ADRs (Q2) and picks a name (Q1), then F-001.
- Blockers: Q2.

## 2026-11-21 · planning · Claude with Phil Ewels
- Did: name settled as nf-builder (Q1); sidecar folder `.nf-builder/`; first commit to `ewels/nf-builder`.
- State: no code yet.
- Next: maintainer reviews the Proposed ADRs (Q2), then F-001.
- Blockers: Q2.

## 2026-11-21 · planning · Claude with Phil Ewels
- Did:
  - all ADRs accepted (Q2); spikes now append a `Spike result` section to their ADR (ADR 0001);
  - mockup screenshots in `docs/mockup/`;
  - Claude Code roles: Opus main session, subagents in `.claude/agents/` (`CLAUDE.md`, ADR 0012).
- State: no code yet.
- Next: F-001.
- Blockers: none.

## 2026-11-21 · planning · Claude with Phil Ewels
- Did: vendored eight Nextflow skills into `.claude/skills/` so cloud sessions get them (plugin entries removed from `.claude/settings.json`); added F-705, a post-v0.1 cleanup that removes them and `docs/mockup/`.
- State: no code yet.
- Next: F-001.
- Blockers: none.

## 2026-11-21 · planning · Claude with Phil Ewels
- Did: hosting moved to Netlify (`nf-builder.netlify.app`, ADR 0002; F-002 adds `netlify.toml`); autonomous mode on (ADR 0012, AGENTS.md, CLAUDE.md): the agent decides, records, merges its own PRs and continues to the end.
- State: no code yet.
- Next: F-001.
- Decisions: none (maintainer's own).
- Blockers: none.

## 2026-11-21 · F-001 · Claude (autonomous)
- Did: pnpm monorepo scaffold per ADR 0003: five packages (`lang-core`, `lang-2610`, `engine`, `sources`, `apps/web`) with `src/`, `test/` and short READMEs; strict TypeScript, Biome, Vitest projects, dependency-cruiser rules with "where to go instead" messages; `pnpm check` runs typecheck, lint, unit tests and architecture rules. Tests cover every rule, the layout and the check pipeline.
- State: passing (fresh clone `pnpm install && pnpm check` exits 0).
- Next: F-002 (web app shell and `netlify.toml`).
- Decisions:
  - Engine reaches packs only through a pack's entry module ([Q10](open-questions.md)).
  - TypeScript pinned to 6.0.3: dependency-cruiser 18.8 silently cruises 0 modules under TypeScript 7.0. A test asserts the real `arch` run cruises at least one module, so a careless bump fails loudly. Move to 7.1 once dependency-cruiser supports it.
  - Node 22 (`engines.node ^22.23.5`, the sandbox runtime; maintenance LTS until 2027-04-30) and pnpm 10.28.0. No `.nvmrc`: on Netlify it would override the Node version that `netlify.toml` sets (F-002).
  - Biome formats and lints code, JSON and YAML but not Markdown, so docs and Accepted ADR bodies are never reformatted.
  - Q9 (StageNest, nf-schema-builder) doesn't affect the scaffold; it is being researched now and will be answered before M0 closes.
- Blockers: none. Note: this sandbox can't reach `*.netlify.app`, `registry.nextflow.io` or `nextflow.io`; deployed checks run from GitHub Actions instead.

## 2026-11-21 · F-002 · Claude (autonomous)
- Did: minimal app shell (`apps/web`: React 19 + Vite 8, header with the app name, three labelled columns at 256 / fill / 296 px); `netlify.toml` with build, Node 22.23.5, pnpm 10.28.0, the QA-30 headers and an SPA fallback; `vite preview` serves the same headers; Playwright e2e under the production CSP (`pnpm test:e2e`, with a wrapper so `-- --grep` filters under pnpm 10); `version.json` stamped from `COMMIT_REF`; `deploy-check` workflow asserting deployed headers on previews and on `main`. PR #3.
- State: passing. Preview of the PR head served every `netlify.toml` header on `/`, a deep route and a hashed asset (deploy-check run on PR #3). Production is checked by the same job on the merge commit.
- Next: F-003 (CI).
- Decisions:
  - Security header set, CSP baseline, root `scripts/` and `e2e/` build-time folders, `smol-toml` dev dependency, public `/version.json` ([ADR 0014](../adr/0014-security-headers.md)).
  - New workflow `.github/workflows/deploy-check.yml` (ADR 0014): `pull_request` and push to `main`, read-only token, SHA-pinned actions; fork PRs skip it.
  - `vite dev` sends every header except the CSP, because its React Refresh preamble is an inline script; e2e runs against `vite preview` with the full CSP.
  - Node 22.23.5 exactly in `netlify.toml` (inside `engines.node ^22.23.5`), not the researcher's Node 24 suggestion, to match the agent sandbox.
  - `passes` is set before the post-merge production check ([Q11](open-questions.md)).
  - Q9 answered: own schema form, nf-schema-builder as reference only; StageNest not inspectable from the sandbox ([Q9](open-questions.md), [notes](../research/2026-11-21-schema-builder-and-stagenest.md)).
- Blockers: merged `feat/*` branches can't be deleted from the sandbox; issue #2 (`maintainer`) asks for "Automatically delete head branches".

## 2026-11-21 · F-003 · Claude (autonomous)
- Did: `ci.yml` with one job per check (`pnpm check`, Playwright on Chromium plus `@smoke` on Firefox and WebKit, QA-01 bundle budget, IO-41 host allow-list, ADR lint, `features.json` validation, `pnpm audit`); checker scripts with unit tests and `file:line` messages; one allow-list shared by the CSP and the host scan; `renovate.json`. PR #4; throwaway PR #5 broke every check (all nine jobs failed with their own messages) and was closed.
- State: passing. F-002's production deploy check also passed on `main` after merge.
- Next: F-004 (agent harness).
- Decisions:
  - CI design, QA-01 measurement (initial JS from the Vite manifest, 1 kB = 1000 bytes, workers excluded until F-702), never-fetched URL list, browsers, Renovate ([ADR 0015](../adr/0015-ci-checks.md)).
  - `pnpm check` also runs the ADR lint and `features.json` validation.
  - F-203's duplicate `UX-60` removed; QA-34 and ADR-0015 added to F-003's spec list ([Q12](open-questions.md), PR labelled `scope-change`).
- Blockers: Renovate app installation (#6) and required status checks on `main` (#7) are maintainer settings; neither blocks a feature.

## 2026-11-21 · F-004 · Claude (autonomous)
- Did: `Scope guard` workflow and `scripts/check-features-scope.ts` (only `passes` changes and appended `notes` pass without `scope-change`); `pnpm smoke` (fresh build plus the `@smoke` tests on Chromium, under 60 s; about 4 s locally, also run in CI); tests that keep AGENTS.md Commands in step with `package.json` and the PR template's definition of done in step with AGENTS.md. PR #8; throwaway PR #9 showed the guard fail on a reworded description and pass once labelled.
- State: passing.
- Next: F-009 (corpus tooling).
- Decisions:
  - Scope guard design, `notes` append-only, smoke as "at least one `@smoke` test" ([ADR 0016](../adr/0016-scope-guard-and-smoke.md)).
  - AGENTS.md Commands lists only commands that exist; corpus, grammar and catalogue commands join it with their features.
- Blockers: none new (#2, #6, #7 open for the maintainer).

## 2026-11-21 · F-009 · Claude (autonomous)
- Did: `tools/corpus` (`@nf-builder/corpus`): `corpus.yaml` pins nf-core/rnaseq 3.28.0, sarek 3.12.0, fetchngs 1.13.0 and nextflow-io/rnaseq-nf `master` and `static-typing` by full SHA; `pnpm corpus:fetch` checks each out by SHA into `.cache/corpus/` (5 pipelines, 63 MB, about 5 s; a second run makes no network call); nine malformed fixtures with `fixtures.yaml` (expected `lint` results confirmed with `nextflow lint` 26.10.7); a cached `corpus` CI job. PR #10.
- State: passing.
- Next: hand-off to a new session with wider network access (see the hand-off entry below).
- Decisions:
  - Corpus fetch design, formats, and ADR 0002's allow-list read as runtime-only ([ADR 0017](../adr/0017-corpus-fetch.md)).
  - Maintainer's decisions recorded as [ADR 0018](../adr/0018-parallel-features-and-local-nextflow.md): up to three independent features in parallel; Nextflow may also run locally (CI stays the authority).
  - Tooling features without UI pass on unit tests plus CI runs ([Q13](open-questions.md)).
  - Malformed fixtures are exempt from "must pass the oracle"; the oracle must reproduce their recorded `lint` result (AGENTS.md, ADR 0017).
- Blockers: none. (#2 closed by the maintainer.)

## 2026-11-21 · hand-off · Claude (autonomous)
- Did: closed out the first session. Passing: F-001, F-002, F-003, F-004, F-009. Plans for F-005, F-006 and F-201 are in `docs/plan/handoff/` with their open points settled; this session's research is in `docs/research/2026-11-21-corpus-and-s1-facts.md` and `2026-11-21-netlify-csp-ci.md`.
- State: `main` green; production deploy checked.
- Next: a new session with wider network access starts F-005, F-006 and F-201 in parallel (ADR 0018), each in its own worktree, from the hand-off plans. After those: F-007, F-008, F-010 (spikes needing CheerpJ, the registry and Pyodide hosts), then M1 from F-101.
- Decisions: the hand-off README settles the plans' open points.
- Blockers: none. Open maintainer issues: #6 (Renovate), #7 (required checks). This session couldn't reach `*.netlify.app`, `registry.nextflow.io`, `docs.seqera.io`, `cdn.jsdelivr.net` or `codeload.github.com`.
- Notes for the next session: run Nextflow locally with `.cache/nextflow/nextflow-26.10.7-dist` (download it from GitHub releases; `NXF_HOME=.cache/nextflow/home NXF_OFFLINE=true`); in the cloud sandbox export `PW_CHROMIUM_EXECUTABLE` for e2e (AGENTS.md); `pnpm corpus:fetch` populates `.cache/corpus`.

## 2026-11-22 · F-201 · Claude (autonomous)
- Did: app shell (`apps/web/src/shell/`): header with placeholder controls and the Nextflow version from the installed packs, side columns that resize by pointer or keyboard and collapse to a rail, tab strip, status bar; Zustand layout store persisted to localStorage; `LanguagePack` in lang-core, `pack` in lang-2610, `installedPackVersions()` in engine; a CI-rendered `@visual` baseline. PR #12.
- State: passing.
- Next: F-005 and F-006 in flight; then F-007, F-008, F-010.
- Decisions:
  - Hand-rolled resizing, widths and limits, layout format `nf-builder:layout` version 1 in localStorage, visual baselines rendered in CI and approved from the artifact ([ADR 0021](../adr/0021-app-shell-layout.md)).
  - `zustand` 5.1.0 as an apps/web runtime dependency (named in ADR 0003).
  - `.github/workflows/ci.yml`: the Chromium e2e job runs on `ubuntu-24.04` (ADR 0021).
  - WCAG 2.5.7 single-pointer alternative deferred to F-701; the suggestions link to F-309 (notes).
  - AGENTS.md: the `*.netlify.app` note now says some sandboxes can't reach it (this one can).
- Blockers: none.

## 2026-11-22 · F-005 · Claude (autonomous)
- Did: `tools/oracle`: `pnpm nextflow` runs the pinned Nextflow release offline; `pnpm oracle` runs `nextflow lint` and `run -stub` on the cases in `tools/oracle/cases/cases.yaml` and lints the corpus fixtures against `fixtures.yaml`; CI job `oracle`. Spike S1 with eight cases; [report](../research/2026-11-22-spike-s1-typed-legacy-interop.md). PR #13.
- State: passing.
- Next: F-006 (parser speed under investigation), F-008 in progress, then F-010 and F-007.
- Decisions:
  - Oracle from the pinned release jar locally and in CI; pin in `packages/lang-2610/upstream.json`; `tools/oracle` joins the ADR 0003 tools; build-time hosts github.com release downloads ([ADR 0019](../adr/0019-nextflow-oracle.md), amending ADR 0011 as ADR 0018 did).
  - `.github/workflows/ci.yml`: new `oracle` job with `actions/setup-java` pinned by SHA (ADR 0019).
  - S1 found typed code must pass legacy tuple inputs as `tuple(...)`: a mixed list literal fails lint, and lint doesn't check arity. LA-14 drops its warning and says so (ADR 0007 spike result, no new ADR); notes on F-110, F-302 and F-504.
  - LA-03: `>=26.10.6` confirmed, 26.10.7 latest.
  - `.module-info`: format recorded, writing deferred to F-504 (ADR 0009 spike result).
  - AGENTS.md: oracle cases marked `expect: error` are exempt from "must pass the oracle", like the corpus fixtures.
- Blockers: none.

## 2026-11-22 · F-008 · Claude (autonomous)
- Did: spike S4: a host-free probe page at `/spike/s4/`, a deployed Playwright probe (`e2e/s4-probe/`, own config) and the `S4 probe` workflow; run against deploy preview #14 in Chromium, Firefox and WebKit; [report](../research/2026-11-22-spike-s4-cors.md). PR #14.
- State: passing.
- Next: F-006 (parse speed fix), F-010 in review, then F-007.
- Decisions:
  - Probe page shipped with every deploy, targets in test code, CSP stripped by route in the test (Playwright's `bypassCSP` fails in WebKit), the `S4 probe` workflow outside the CI-green list, probe kept until F-502 ([ADR 0023](../adr/0023-s4-probe.md)).
  - `.github/workflows/s4-probe.yml`: new workflow, read-only token, SHA-pinned actions (ADR 0023).
  - ADR 0009 confirmed and its status set to Accepted: the registry sends no CORS headers, so the snapshot is the registry source; GitHub import via `api.github.com` and `raw.githubusercontent.com` works; `codeload.github.com` is blocked, so zip import is an upload (spike result; notes on F-403, F-501, F-502).
  - `test/e2e-browsers.test.ts`: the Playwright listing tests get a 30 s timeout (they timed out under load).
- Blockers: none.

## 2026-11-22 · F-010 · Claude (autonomous)
- Did: spike S5: `spikes/s5-nf-metro/` renders the nf-core rnaseq and sarek metro maps with nf-metro 2.1.0 in a Web Worker under self-hosted Pyodide 314.0.8; identical to the CLI (0 differing pixels); 16.5 MB served (10.5 MB gzip), first SVG after 8.6 s; [report](../research/2026-11-22-spike-s5-nf-metro.md). PR #15.
- State: passing.
- Next: F-006 in review, F-007 building, then M1 from F-101.
- Decisions:
  - Spike pages that needn't be deployed live in `spikes/<id>/`; Pyodide self-hosted and fetched at build time; `'wasm-unsafe-eval'` only in the spike's preview; build-time hosts cdn.jsdelivr.net, pypi.org, files.pythonhosted.org, raw.githubusercontent.com ([ADR 0024](../adr/0024-spike-s5-self-hosted-pyodide.md)).
  - `playwright.config.ts`: spike specs run in their own one-worker `chromium-spikes` project (each repeat would otherwise build and serve the spike concurrently).
  - ADR 0013 stands (spike result): no nf-metro patches; Pillow is needed for SVG too; FI-54 follow-ups in F-607's notes.
  - No new npm dependency and no workflow edit; CI's Chromium job fetches about 17 MB of assets and 50 MB of CLI wheels until FI-54.
- Blockers: none.

## 2026-11-22 · F-006 · Claude (autonomous)
- Did: spike S2: vendored nf-lang 26.10.7 grammars with a hand port of their Java actions; `pnpm gen:grammar` generates the TypeScript parser (committed); `parseScript`/`parseConfig`; `pnpm corpus:lint` and `pnpm test:corpus` compare the parser with `nextflow lint` on the corpus (CI job `corpus-parse`); `tools/spec-extract` and `pnpm gen:catalogue` generate the 26.10 catalogue (CI job `catalogue`); a stage-1 prediction fix that cut warm sarek parsing from 38 s to 1.1 s. [Report](../research/2026-11-22-spike-s2-parser.md).
- State: passing.
- Next: F-010 and F-008 in review, F-007, then M1 from F-101.
- Decisions:
  - `antlr4ng` 3.0.16 runtime and `antlr-ng` 1.0.10 dev dependency, pinned exactly and grouped in Renovate; generated parser committed; spec-extract as a single-file Java program; catalogue from language server v26.10.2 (nf-lang 26.10.4) against 26.10.7 grammars; build-time hosts; two blocking CI jobs ([ADR 0020](../adr/0020-parser-and-catalogue-generation.md)).
  - Licensing: upstream NOTICE and Apache-2.0 licence ship with the grammars; `docs/licences.md` lists the generated parser, ported classes, catalogue text and antlr4ng.
  - Stage 1 predicts the `sep` and `type` decisions with full LL; trees equal pure LL on the files the corpus harness checks (and on the whole corpus in a one-off research check).
  - QA-03 cold-start risk handed to F-113 (notes); the catalogue's 26.10.4 skew and docs gaps recorded in ADR 0005's spike result.
  - Hand-off plans folder removed now that all three hand-off features have merged.
- Blockers: none.

## 2026-11-22 · F-007 · Claude (autonomous)
- Did: spike S3: `e2e/s3-spike/` runs the 26.10 language server jar under CheerpJ 5.0 in a Web Worker (local only); correct diagnostics; default cold start 13.4 s, preload variant 9.6 s, 323 MB, 0.9 s diagnostics; CheerpJ needs `'unsafe-eval'`. [Report](../research/2026-11-22-spike-s3-language-server-cheerpj.md).
- State: passing.
- Next: F-101 and F-109 building, then F-102 and F-103.
- Decisions:
  - Spike runs locally with its own header sets, no CI job, kept for re-runs ([ADR 0022](../adr/0022-s3-spike-local.md)).
  - The language server isn't shipped in v0.1: the cold-start threshold is met only with preloading and a 0.4 s margin, and it needs `'unsafe-eval'` (QA-30), a CDN host and a licence decision ([ADR 0026](../adr/0026-no-language-server-in-v0-1.md), superseding ADR 0010's ship branch; its fallback stands).
  - Q3 answered: not needed for v0.1 ([open-questions](open-questions.md)); `docs/licences.md` marks CheerpJ as spike-only.
  - The known-error fixture is also an oracle case; the S1 oracle and docs tests now filter to `s1-` cases.
- Blockers: none.

## 2026-11-22 · F-101 · Claude (autonomous)
- Did: ported nf-lang's `DescriptiveErrorStrategy` (parse errors get upstream's messages and ranges) and the 90 parse-level inputs of `ScriptAstBuilderTest`, `ConfigAstBuilderTest` and `AgentParserTest` as 94 tests; steps 2 and 3 were delivered by F-006.
- State: passing.
- Next: F-109 in review, F-007 in review, then F-102 and F-103.
- Decisions:
  - Q14 answered: the ported "lexer cases" are those parse-level inputs; the 46 the grammar accepts are owned by F-102, F-103 and F-112 (notes).
  - AGENTS.md: the ported inputs are exempt from "must pass the oracle"; their lint results are recorded and checked for consistency, not re-run (an oracle re-check was more than this feature needed).
  - `docs/licences.md`: the upstream test inputs (Apache-2.0).
  - `.gitattributes`: the ported inputs are byte-exact (`-text`).
- Blockers: none.

## 2026-11-22 · F-109 · Claude (autonomous)
- Did: `packages/lang-2610/palette.yaml` (45 items in UX-12's categories) with `pnpm gen:palette` writing the committed `palette.json`, a loader in the pack, validation tests against the catalogue and grammar, and `workflow_dispatch` on `ci.yml`; the catalogue itself came with F-006.
- State: passing.
- Next: F-102 and F-103.
- Decisions:
  - Palette overlay in YAML with a generated JSON mirror; construct items name grammar rules; legacy-only items refused; palette not yet on `LanguagePack` ([ADR 0025](../adr/0025-palette-overlay.md)).
  - `yaml` 2.9.1 as a root dev dependency (already in the stack); `palette.json` joins AGENTS.md's generated files.
  - `.github/workflows/ci.yml`: `workflow_dispatch` trigger, token unchanged (ADR 0025).
  - Q4 answered: `agent` stays in the palette with a `preview` badge; `fromLineage` and pipeline includes, documented as experimental, carry no badge.
  - F-204's search example (`groupTuple`) is legacy-only; noted on F-204.
- Blockers: none.

## 2026-11-22 · F-204 · Claude (autonomous)
- Did: the left column's Components and Files tabs; the palette from the pack in UX-12's accordions with operator groups, search and preview badges; open categories persist; the catalogue loads lazily; the app shell baseline re-approved. PR #20.
- State: passing.
- Next: F-102 and F-103, then F-104, F-110.
- Decisions:
  - `LanguagePack` gains `palette` and `loadCatalogue()`; the engine resolves a serialisable palette view; open categories persist under `nf-builder:palette` version 1 ([ADR 0028](../adr/0028-palette-data-path.md)).
  - IO-41 skips built chunks whose manifest source is a `.json` file, amending ADR 0015's scan (ADR 0028); palette docs links join the never-fetched list.
  - Q15 answered: step 2's intent is checked with `groupBy`.
  - Q16 answered: new feature F-210 (Files view, UX-16); F-301 depends on it (`scope-change`).
  - Tests: the remaining Playwright listing test gets a 30 s timeout.
- Blockers: none.

## 2026-11-22 · QA-03 · Claude with Phil Ewels
- Did: QA-03 relaxed at the maintainer's request: a responsive UI with loading progress, and a 30 s regression ceiling for sarek instead of 3 s ([ADR 0029](../adr/0029-relax-qa-03.md)).
- State: no feature status changed.
- Next: F-102, F-103, then F-104 and F-110.
- Decisions: the maintainer's own (ADR 0029).
- Blockers: none.

## 2026-11-22 · scope · Claude with Phil Ewels
- Did: at the maintainer's request, F-402 (private GitHub import) moved to milestone M8, deferred past v0.1; QA-02, QA-04 and QA-05 become reported measurements rather than CI gates; F-702's step updated ([ADR 0030](../adr/0030-trim-v0-1-scope-and-gates.md)).
- State: no feature status changed.
- Next: F-102, F-103, then F-104 and F-110.
- Decisions: the maintainer's own (ADR 0030). Other simplifications offered (deferring docs publishing, the metro map, schema editors and registry extras; narrowing legacy editing, forms and diagnostics) were declined.
- Blockers: none.

## 2026-11-22 · process · Claude with Phil Ewels
- Did: docs-only changes (`docs/`, `AGENTS.md`, `CLAUDE.md`, package READMEs) may be pushed straight to `main` after `pnpm check`; code, tests, workflows, configuration, dependencies, generated files and `features.json` still go through PRs ([ADR 0031](../adr/0031-docs-only-changes-to-main.md)).
- State: no feature status changed.
- Next: finish F-102's current builder run, then hand off.
- Decisions: the maintainer's own (ADR 0031).
- Blockers: none.

## 2026-11-22 · hand-off · Claude (autonomous)
- Did: this session merged F-201, F-005, F-008, F-010, F-006, F-007, F-101, F-109 and F-204 (PRs #12–#20), plus the maintainer's spec and process changes (ADRs 0029–0031). 14 of 69 features pass; M0 is complete.
- State: F-102 (`feat/F-102`, tasks 1–4 committed, 5–6 in progress) and F-103 (`feat/F-103`, built, stacked on F-102) are open branches; F-104 and F-110 are planned. Plans and settled open points are in `docs/plan/handoff/`.
- Next: finish F-102 (tasks 5–7), merge it, then F-103, then F-104 and F-110 in parallel.
- Decisions: see the entries above and `docs/plan/handoff/README.md`.
- Blockers: none. Open maintainer issues: #6 (Renovate), #7 (required checks).

## 2026-11-22 · F-102 · Claude (autonomous)
- Did: script AST in `lang-core` types with the builder in `lang-2610` (`parseScriptAst`, internal): every declaration and statement kind in the 26.10 syntax reference, typed and legacy, with exact ranges; comments attached by a port of nf-lang's `CommentAttacher` (3,923 corpus comments match); every `ScriptAstBuilder` error with upstream wording; 56 snapshot fixtures, 46 error inputs and the corpus checked by the oracle and `corpus-parse`.
- State: passing.
- Next: F-103 (rebase on F-102's shared builders), then F-104 and F-110 in parallel.
- Decisions:
  - AST conventions: flat ranges, UTF-16 offsets with code-point columns, nf-lang comment attachment; AR-02 amended to match ([ADR 0027](../adr/0027-ast-conventions.md)).
  - AST types live in `lang-core`, the builder in the pack (ADR 0003's "model types"; no boundary change). The AST is built in memory and is not a stored or exported format, so no format ADR.
  - Report every `ScriptAstBuilder` error now rather than leaving half to F-112; warnings and resolver errors stay F-112's (notes).
  - Upstream bugs: the two errors upstream prints at -1:-1 are reported at the real node (`note` in `errors.json`); legacy `params.x =` with types enabled, which crashes lint, gets the upstream message and stays out of the oracle-linted inputs.
  - Vendored nf-core/fastqc (MIT) as a fixture so lint resolves a registry include offline; the oracle lints the AST fixtures and error inputs (AGENTS.md "Nextflow knowledge"); a comment-dump oracle runs in `pnpm test:corpus`.
  - `parseScriptAst` stays internal to the pack (bundle size); F-104 adds a lazy `LanguagePack.loadParser()` and `SourceFile`.
  - `docs/licences.md`: ported AST classes, syntax-reference snippets, fastqc module. No new dependency.
- Blockers: none.

## 2026-11-22 · F-103 · Claude (autonomous)
- Did: config AST (`parseConfigAst`, internal to `lang-2610`) on F-102's shared expression and statement builders: assignments, blocks, selectors, the `plugins` block, `includeConfig`, incomplete and invalid statements, with exact ranges; comments attached by the config path of the ported `CommentAttacher` (785 of 785 corpus config comments match nf-lang); every `ConfigAstBuilder` error at lint's positions (oracle tree `config-ast-errors`, 22 inputs); snapshots of all 228 corpus configs.
- State: passing.
- Next: F-104 and F-110 (in progress), then F-105.
- Decisions:
  - Config AST types in `lang-core`, builder in the pack, sharing ADR 0027's conventions; the AST and its snapshots are not a stored or exported format.
  - Invalid statements are kept as `ConfigInvalid` (ADR 0004) and report only upstream's one message; after a fatal error inside one, the statement is omitted.
  - Escape checks only on values, not on config names, blocks or selectors, as upstream; integer number-format errors ported, decimal ones left to F-112 (notes).
  - Config error inputs are an oracle tree with recorded positions, replacing a message-only case in `cases.yaml` (AGENTS.md "Nextflow knowledge").
  - Selector and include placement and include resolution are resolver checks for F-105 and F-112 (notes).
  - `docs/licences.md`: `ConfigAstBuilder` joins the ported AST row; corpus-derived snapshot row. No new dependency.
- Blockers: none.

## 2026-11-22 · F-110 · Claude (autonomous)
- Did: a line-by-line port of nf-lang 26.10.7's formatter (`packages/lang-2610/src/printer/`, off the pack entry): `printScript`, `printDeclaration` and `createLayout` for every declaration kind, typed and legacy, plus feature flags, enums and agents; the 81 non-Harshil `ScriptFormatterTest` cases; synthesised and edited trees with a fresh layout; the oracle formats the printer fixtures with `nextflow lint -format` and checks fixed points; 335 of 342 corpus scripts print exactly as `lint -format` does.
- State: passing.
- Next: F-104 (after F-103 merges), then F-105.
- Decisions:
  - Parity with `lint -format` except five upstream bugs where its output fails lint, changes meaning or isn't stable (`type-rename`, `catch-package`, `call-wrap`, `named-args-comma`, `directive-comment`); `NO_RANGE` for nodes an edit creates (amends ADR 0027); fresh blank-line layout; the oracle's format and fixed-point checks ([ADR 0032](../adr/0032-printer-known-differences.md)).
  - LA-45 clarified: new and edited declarations are formatted, untouched ones keep their text; the known differences are named (ADR 0032).
  - Default formatter options only; legacy printing ported too; statement-level printing left to F-111 (notes).
  - The upstream bugs are in `docs/research/upstream-bugs.md` for the maintainer to file.
  - `formatted*/` goldens are generated files (`pnpm oracle --write-format`, AGENTS.md); `docs/licences.md` rows for the ported formatter and its tests. No new dependency, no workflow edit.
- Blockers: none.

## 2026-11-22 · F-104 · Claude (autonomous)
- Did: lossless per-file model. `SourceFile` (AR-01) in lang-core; a hand-written pre-scanner and a chunked fallback parse in `lang-2610/src/source/`; items with builder errors or failing chunks become `Unparsed`; the engine builds, prints (untouched items from their source slices) and compares (`equivalent`) source files; `LanguagePack.loadParser()` loads the parser and the printer as one lazy chunk. All 570 corpus files and the 9 fixtures round-trip byte for byte; the malformed fixtures are isolated as recorded.
- State: passing.
- Next: F-105 and F-501 in parallel.
- Decisions:
  - Declaration-level fallback in two tiers, the pre-scanner rules, `scope: "file"` for whole-script checks, the status rule, print from source slices, the reading of the glossary's "equivalent", `Unparsed` in the AST unions, `source: "internal"`, and a lazy `loadParser()` carrying the printer, replacing the sketch's synchronous parse methods ([ADR 0033](../adr/0033-declaration-fallback-and-source-file.md); architecture sketch updated).
  - Types in lang-core, scanner and isolation in the pack, `SourceFile` construction, print and equivalence in the engine; no boundary change.
  - `SourceFile` is in memory only, not a stored or exported format. `yaml` as a lang-2610 dev dependency and Node types for engine tests; no new runtime dependency.
  - A lazy-chunk end-to-end test guards QA-01 even though F-104 has no UI.
  - Flaky F-102 comment tests under load get explicit 30 s timeouts (no assertion changed).
- Blockers: none.

## 2026-11-22 · F-105 · Claude (autonomous)
- Did: the semantic model. nf-lang 26.10.7's include rules in the pack (`src/includes/`, `LanguagePack.includes`): relative paths, registry names with nested vendoring, plugins, config includes; entries bind to declarations (including `Unparsed` heads); `Diagnostic` in lang-core; the engine's `ProjectModel` re-models a changed file and its direct dependants, with a trace hook. Every corpus include resolves with no diagnostics, as lint; oracle cases tie the messages to lint.
- State: passing.
- Next: F-106, with F-501 in review; F-111 and F-112 are planned.
- Decisions:
  - Include rules in the pack, upstream registry fidelity (nested vendoring, `meta.yml` required) with the AR-03 clarification, diagnostics and their codes, "could not be parsed" only when the grammar fails, direct dependants only, the F-112 leftovers ([ADR 0034](../adr/0034-include-resolution-and-incremental-model.md); architecture sketch gains `includes`).
  - Errors the AST builder's reparse finds are builder errors (`source: "builder"`), as upstream collects them, so a target with only builder errors still resolves.
  - Our own messages where lint aborts or downloads (upstream-bugs 12, 13, 15).
  - The model is in memory only; `yaml` as an engine dev dependency; no new runtime dependency.
- Blockers: none.

## 2026-11-22 · F-501 · Claude (autonomous)
- Did: `tools/registry-snapshot` builds the registry snapshot from registry.nextflow.io (module index, `meta.yml` ports, per-release bundles with every file, pinned dependency closure, plugin index and specs), classifying typed and legacy modules with the 26.10 pack's parser; `pnpm check:registry` checks QA-06 and integrity; the `Registry snapshot` workflow builds daily and publishes to the `registry-snapshot` branch; Netlify builds copy it to `/registry/`.
- State: built, not passing: blocked on #31 (the repository is private, so Netlify builds can't read the snapshot branch; they warn and serve no snapshot).
- Next: F-105 in review, then F-106; F-502 and F-503 can follow F-501.
- Decisions:
  - Format v1 split into `index.json` (QA-06) and `ports.json`, IO-31's module index read as the pair; an orphan snapshot branch fetched by each Netlify build (with a read token while the repository is private; warn and serve nothing when it can't be read); `tools/registry-snapshot` may import lang-core and pack entries (amends ADR 0003, new dependency-cruiser rule); an erasable lang-2610 for plain Node; ports from registry metadata in `meta.yml` order; the parser decides kind, component and typed; plugin release admitted by the pinned Nextflow; the failure policy; build-time hosts registry.nextflow.io, public-cr-prod.seqera.io and github.com ([ADR 0035](../adr/0035-registry-snapshot.md)).
  - `.github/workflows/registry-snapshot.yml`: new workflow, read-only except the publish job, SHA-pinned actions (new: `actions/download-artifact` v8.0.2); not a merge gate.
  - `yaml` is a dependency of the build tool (already in the repo); no new browser runtime dependency.
  - Registry problems found while measuring are in `docs/research/upstream-bugs.md` (17 to 19).
- Blockers: #31, give Netlify builds read access to the `registry-snapshot` branch (make the repository public, or set `REGISTRY_SNAPSHOT_TOKEN`); #27, the `NETLIFY_BUILD_HOOK` secret for daily deploys.

## 2026-11-22 · F-501 follow-up · Claude (autonomous)
- Did: dispatched the `Registry snapshot` workflow on `main` after the merge (run 45024203775): the build and check passed and the publish job pushed the first snapshot to branch `registry-snapshot`; the verify job skipped the deployed check because `NETLIFY_BUILD_HOOK` isn't set.
- State: F-501 still not passing: Netlify builds can't read the branch while the repository is private (#31).
- Next: once #31 is resolved, a production deploy should serve `/registry/`; then `pnpm check:registry --url https://nf-builder.netlify.app --generated-at <ts>` and set F-501 to passing in a PR.
- Decisions: none.
- Blockers: #31, #27.

## 2026-11-22 · process · Claude (autonomous)
- Did: GitHub Actions stopped starting jobs at 13:17 UTC ("recent account payments have failed or your spending limit needs to be increased"); opened maintainer issue #33.
- State: no PR can get a green CI, so nothing merges until #33 is resolved. F-106 (PR #32) is built and in review.
- Next: keep building in order on branches with the CI checks run locally (`pnpm check`, `pnpm oracle`, `pnpm test:corpus`, Chromium end-to-end tests, `pnpm build` with `check:budget` and `check:hosts`); merge each PR in order once CI is green again.
- Decisions:
  - While #33 blocks CI, a feature may branch from an unmerged dependency's branch (stacked), as an exception to ADR 0018's "independent features only". Every PR still needs a green CI before it merges, and the stack merges bottom up. The exception ends when CI runs again.
- Blockers: #33 (Actions billing), #31 (snapshot branch read access), #27 (build hook).

## 2026-11-22 · F-106 · Claude (autonomous)
- Did: the projection for typed workflows (`packages/engine/src/projection/`, types in lang-core): calls, chains, factories, takes, emits, `:params` and `:output` nodes with ports per LA-20 to LA-26, def-use edges with Channel/Value types (LA-28) from the catalogue and nf-lang's call rules, pipeline calls, inferred workflow emit types, code-node shells, and a shared scope API for F-107 and F-108. Probed types match `nextflow lint` in a new oracle tree; node ids survive whitespace-only re-parses.
- State: passing.
- Next: F-107 and F-108 in parallel, then F-111 and F-112.
- Decisions:
  - Types in lang-core, logic in the engine with catalogue data; the node-key grammar (entry workflow `""`, `~n` reassignment, `callee@n`, `:code@n`, `:take:`, `:emit:`, `:params`, `:output`), a stored format once F-207 writes the sidecar; plain values as their own kind; the type subset; calls with statuses; projector snapshots ([ADR 0036](../adr/0036-projection-node-keys-and-types.md); AR-11 points to it).
  - Only the entry workflow gets the `:output` node.
  - A type-probe oracle tree (`packages/engine/test/projection/fixtures.json`) ties the projection's kinds to lint.
  - In memory only; no new dependency.
- Blockers: none new.

## 2026-11-22 · F-108 · Claude (autonomous)
- Did: code nodes wired by free-variable analysis (`packages/engine/src/projection/free-variables.ts`, `code.ts`): an input per resolved variable a statement reads, an output per variable it writes, exact source text; a lint-only probe tree checks the free reads against `nextflow lint`; code-node text round-trips.
- State: passing (stacked on F-106; merges after it once CI runs, #33).
- Next: F-107 and F-111 in progress.
- Decisions:
  - Closure reads are inputs; mutations are reads only; a conditional write replaces the binding; no port for `params` as a whole; keys from the first output; a lint-only free-variable oracle tree ([ADR 0037](../adr/0037-code-nodes-and-free-variables.md)).
  - `CodeNode` gains `text`; no new dependency.
  - Upstream: lint reports some variable errors one column early (`docs/research/upstream-bugs.md` 22).
- Blockers: #33.

## 2026-11-22 · hosting · Claude (autonomous)
- Did:
  - merged F-106 (PR #32) and F-108 (PR #34);
  - closed #33 (Actions runs again now that the repository is public), #31 (moot) and #27 (no hook needed);
  - researched and planned the move to GitHub Pages: [research](../research/2026-11-22-github-pages.md), [plan F-011](handoff/plan-F-011.md);
  - opened #35 for the maintainer: enable Pages with Source "GitHub Actions", and decide on a custom domain before F-202.
- State: the Netlify production deploy serves `/registry/`, as the repository is public. F-011 is next, alongside F-107 and F-111.
- Next: build F-011; merge it once #35's first step is done; then F-501 can pass on Pages.
- Decisions:
  - The maintainer chose GitHub Pages for production.
  - [ADR 0040](../adr/0040-github-pages-hosting.md) supersedes ADR 0014 and amends ADR 0002's hosting line:
    - the CSP moves into a meta element, without `frame-ancestors`, with a no-referrer meta;
    - header-only protections are accepted risks;
    - the app refuses to run inside a frame;
    - workers make no cross-origin requests;
    - no SPA fallback;
    - preview mirrors Pages;
    - Deploy check is replaced by a CI `site` job and a post-deploy `verify`;
    - a minimal `netlify.toml` stays for development.
  - [ADR 0041](../adr/0041-registry-snapshot-deploy.md) supersedes ADR 0035: the Pages workflow redeploys after each successful snapshot run through `workflow_run` and reads the branch without credentials. No secrets are needed.
  - QA-30 amended to match.
- Blockers: #35 (Pages source; custom domain before F-202).

## 2026-11-22 · F-107 · Claude (autonomous)
- Did: the legacy projection: ports from process qualifiers (also for typed callers), `.out` in every form, pipes and forks, `set`/`tap`, legacy operators and factories from the pack, legacy params, aliases, call-result properties, and transparent dataflow `if`s and ternaries with guards; `Projection.statements` and a coverage measure; 90.6% of corpus statements modelled.
- State: passing.
- Next: F-111 finishing; then F-112 and F-113.
- Decisions:
  - AR-14 amended: aliases, call-result properties and dataflow conditionals are needed for step 2's 90% ([ADR 0038](../adr/0038-legacy-projection.md)).
  - Legacy operators as pack data (`LanguagePack.legacyOperators`); one `set`/`tap` rule matching nf-lang's `VariableScopeVisitor`, shared with F-108.
  - Licences row for the 119 corpus-derived snapshots. No new dependency.
- Blockers: none.
## 2026-11-22 · F-111 · Claude (autonomous)
- Did: edit commands in `packages/engine/src/edit/` (types in lang-core): CreateProcess, AddCall, Connect, Disconnect, DeleteNode, RenameDeclaration and ReplaceFileText, applied as text patches with inverses behind the AR-24 and LA-13 guards. Property tests with fast-check over fixture trees, a corpus reprint check, and oracle cases that lint and stub-run edited trees. The printer now keeps multi-line string content verbatim.
- State: passing.
- Next: F-112, then F-113.
- Decisions:
  - [ADR 0039](../adr/0039-edit-commands.md):
    - declaration-level reprint, plain-data commands, and patches and inverses in memory only;
    - AR-24 read as "no problem the file didn't have", with our own LA-13 check (lint misses positional mixing, upstream bug 20);
    - `null` placeholders, variable names, Connect moving a later source, DeleteNode clearing direct arguments;
    - CreateProcess at `modules/local/<lower>/main.nf` from `LanguagePack.scaffold`, plus the rename limits;
    - `ParseProblem.code`.
  - A sixth printer known difference, `string-reindent` (upstream bug 23, amends ADR 0032); the three ported nf-lang formatter cases that assert re-indentation are marked as known differences, with their inputs and outputs unchanged.
  - Spec: AR-24 clarified; LA-12 and LA-13 cite ADR 0039; the architecture sketch gains `scaffold`.
  - `fast-check` 4.11.0 as an engine dev dependency (ADR 0011).
- Blockers: none new.

## 2026-11-22 · F-113 · Claude (autonomous)
- Did:
  - The engine runs in a module Web Worker behind Comlink. A pure `EngineApi` service (`packages/engine/src/service/`) handles open with progress, apply, patches, writes, projections, diagnostics and the palette.
  - The palette and the `window.nfBuilderEngine` test hook go through the worker. The main bundle no longer holds the parser or catalogues (75 kB initial JS).
  - A worker manifest feeds `check:hosts`.
  - A Chromium trace checks that no parsing happens on the main thread.
  - `pnpm bench` and a CI `bench` job report QA-03 and QA-04.
- State: passing.
- Next: F-202 and F-205.
- Decisions:
  - [ADR 0043](../adr/0043-engine-worker.md):
    - Comlink 4.4.2 is a runtime dependency of `@nf-builder/web` only;
    - the service is pure;
    - the main thread keeps only pack versions and palette search;
    - worker chunks are recorded in `.vite/worker-manifest.json`, and `check:hosts` skips JSON worker chunks (amends ADR 0028's rule);
    - worker chunks stay outside QA-01;
    - the page is throttled 4× and the worker runs unthrottled (QA-02 and QA-03 clarified);
    - F-702 gates QA-03, and QA-04 is reported.
  - `.github/workflows/ci.yml` gains a `bench` job, and the `pnpm bench` script is new.
  - First numbers (local): sarek cold open 18.6 s of 30 s; edit p95 271 ms of 100 ms. The cost of re-projection and the double parse is noted in F-702.
  - The bench includes FASTQC under an alias to measure AddCall, since SAREK already calls FASTQC (a process is called once per workflow).

## 2026-11-22 · F-112 · Claude (autonomous)
- Did:
  - Pack lint rules behind a lazy `loadLints()`, and an engine diagnoser that combines parse problems, model diagnostics and the rules.
  - 30 codes, each with lint-recorded fixtures; the 16 lint-origin codes match `nextflow lint` on the fixtures and the whole pinned corpus.
  - nf-lang wording plus advice; text-edit quick fixes for four codes.
  - The oracle and the corpus lint cache now record warnings.
- State: passing.
- Next: F-113, then F-202 and F-205.
- Decisions:
  - [ADR 0042](../adr/0042-diagnostics.md):
    - rules live in the pack, lazily loaded;
    - code origins (lint, paranoid, ours) with lint parity;
    - message style;
    - `QuickFix { title, path, edits }` sharing F-111's `TextEdit`;
    - the v0.1 code set;
    - name-resolution parity deferred, with no new feature.
  - LA-33 amended: a missing argument (`call-arity`) or a `null` for a typed input that isn't nullable (`null-argument`, ours) is an error, an unused output a warning. LA-31 extended. New LA-37. AR-05 and the architecture sketch updated.
  - `duplicate-call` (ours) covers upstream bug 24, on the same branch path only (sarek calls a process in two exclusive `if`s; ternaries and `&&`/`||` count as branches too).
  - Paranoid checks are reported at the spec's severity.
  - No new dependency; diagnostics are in memory.
- Blockers: none new.


## 2026-11-22 · F-011 · Claude (autonomous)
- Did:
  - production hosting moved to GitHub Pages: `pages.yml` builds with configure-pages' base path and the registry snapshot branch, checks, deploys and verifies the live site, with no secrets;
  - the QA-30 policy is in `<meta>` elements stamped into every built page from `scripts/security-policy.ts`, plus `pnpm check:site` and a CI `site` job;
  - preview mirrors Pages, and the e2e tests run under `/nf-builder/`;
  - the app loads and works inside frames, including cross-origin iframes (ADR 0044, at the maintainer's request; the first draft refused to run in a frame);
  - the snapshot plugin is host-neutral and `check:registry --url` samples with cache-busting;
  - Deploy check, the netlify.toml headers and the Netlify verify job are gone, and `netlify.toml` keeps only build settings.
- State: passing (steps 1 and 5 confirmed by the first `verify` runs after merge, Q11); merges once the maintainer enables Pages (#35).
- Next: F-111, then F-112 and F-113.
- Decisions:
  - [ADR 0040](../adr/0040-github-pages-hosting.md) and [ADR 0041](../adr/0041-registry-snapshot-deploy.md) (on `main` since fcc9483).
  - `scope-change`: new feature F-011; F-002 reworded (no SPA fallback or deploy previews; the Pages URL); F-704's URL. Notes appended to F-008, F-501, F-502 and F-607.
  - `.github/workflows/`: `pages.yml` is new and `deploy-check.yml` is deleted; `ci.yml` gains `site`, and `budget` and `hosts` build under `/nf-builder/`; `registry-snapshot.yml` loses `verify` and stops writing `netlify.toml`; `s4-probe.yml` runs on dispatch only.
  - `check:hosts` ignores a CSP directive's closing `;` after a URL.
  - `smol-toml` stays, for `test/netlify-toml.test.ts`.
  - `SITE_CONTEXT` and `SITE_COMMIT` stamp `version.json`.
  - The registry check samples 20 bundles and 5 plugins after deploys; the full check runs before upload.
  - Tests removed with their behaviour, each replaced under ADR 0040 or 0041:
    - `netlify-config.test.ts` moved to `netlify-toml.test.ts` and `security-policy.test.ts`;
    - `check-deploy-headers.test.ts` moved to `check-site.test.ts` (`--allow-newer` dropped: Pages deploys are serialised);
    - the SPA-fallback and header e2e assertions now assert their absence;
    - the S4 pull-request trigger became dispatch-only;
    - the registry `verify` job and hook moved to the `pages.yml` tests.
  - A present but broken registry snapshot fails the deploy (the full `check:registry` before upload) until the next good snapshot; only a missing branch is skipped.
  - [ADR 0044](../adr/0044-embeddable-in-frames.md) (maintainer's decision): no frame guard. An embedded copy has partitioned storage, so its own projects. Embedders grant clipboard and other permissions. Notes for F-202 and F-310.
- Blockers: #35.

## 2026-11-22 · deploy · Claude (autonomous)
- Did:
  - The maintainer enabled GitHub Pages and deleted the Netlify site. F-011 merged (PR #37), and the first `Pages` run deployed https://ewels.github.io/nf-builder/.
    - `verify` confirmed the commit and the meta policy.
    - A sampled `check:registry --url` against the live site passed.
    - A `Registry snapshot` run was dispatched to exercise the snapshot-triggered deploy.
  - F-112 merged (PR #40). M0 and M1 are complete, and 26 of 69 v0.1 features pass.
- Decisions:
  - The maintainer asked for the app to work inside iframes, so F-011 dropped its frame guard before merging ([ADR 0044](../adr/0044-embeddable-in-frames.md)).
- Next: F-202 and F-205 are building; F-203 and F-209 are being planned; F-501 flips after the snapshot-triggered `verify`.
- Blockers: none. #35 asks whether to use a custom domain (before F-202 ships) and to update the repository homepage.

## 2026-11-22 · F-202 · Claude (autonomous)
- Did:
  - Projects in IndexedDB, written from the engine worker: a hand-written wrapper (schema v1, migrations, version handling), a debounced autosaver, and a workspace that wraps the engine service.
  - On the main thread: a store with persistent-storage and quota checks, plus the header project switcher with dialogs, save state, the quota warning, and a note when persistence is refused or the app is embedded.
  - End-to-end tests cover create, edit, reload, saving then saved, the warning, and a cross-origin iframe.
- State: passing once CI is green with the re-approved app-shell baseline.
- Next: F-205, then F-203 (templates) and F-206 to F-209.
- Decisions:
  - [ADR 0045](../adr/0045-projects-in-indexeddb.md):
    - no Dexie (amends ADR 0002);
    - schema v1 and migrations;
    - storage in the worker, with `readFile` and `close` added to the engine API (amends ADR 0043);
    - the IO-01 and IO-03 readings;
    - several tabs: the last write wins;
    - the shared `ewels.github.io` origin, since the maintainer chose no custom domain (#35).
  - `fake-indexeddb` 6.2.8 is a web dev dependency for tests.
  - Project ids fall back to `getRandomValues` where `crypto.randomUUID` is missing, as it is in a frame inside an insecure page.
  - The F-201 UX-01 test now expects an enabled project switcher. This is a behaviour change, not a weakened test, and the app-shell baseline is re-approved from CI (ADR 0021).
- Blockers: none.

## 2026-11-22 · F-205 · Claude (autonomous)
- Did:
  - The canvas. `canvasView` in the engine maps projections to node and edge views, with an interim layered layout.
  - A lazily loaded React Flow 13 canvas with node anatomy, edges styled by dataflow, type tooltips, controls, a minimap and a port-labels toggle.
  - Workflow tabs and a canvas store. Projects opened through F-202 now show on the canvas.
  - The `f205-canvas` fixture covers every node kind. Visual baselines per node kind and for rnaseq-nf-typed were viewed and approved from CI.
- State: passing.
- Next: F-203, then F-206 to F-209.
- Decisions:
  - [ADR 0046](../adr/0046-canvas-rendering.md) covers:
    - `@xyflow/react` 13.0.2 as a new runtime dependency, in a lazily loaded canvas;
    - view logic in the engine;
    - the interim layered layout;
    - the UX-21, UX-22 and UX-24 readings (UX-22 and UX-24 amended);
    - the `window.nfBuilderWorkspace` hook;
    - the corpus step in the Chromium end-to-end leg (`ci.yml`);
    - four IO-41 entries.
  - `scope-change`: F-205 step 1 is reworded. The template check moves to F-203, which now depends on F-205.
  - A licences row for the corpus-derived baselines.
- Blockers: none.

## 2026-11-22 · F-501 · Claude (autonomous)
- Did: confirmed the registry snapshot on live data. The dispatched snapshot run published to `registry-snapshot`, and the Pages deploy it triggered passed `verify` against the live `/registry/`.
- State: passing.
- Next: F-203, F-206 and F-208 in flight.
- Decisions: none.

## 2026-11-22 · F-203 · Claude (autonomous)
- Did:
  - Three pack-owned templates (Start blank, Hello world, Samplesheet to MultiQC), bundled by `pnpm gen:templates` into a lazily loaded `templates.json`. Each is an oracle case run in place and lint-clean.
  - `EngineApi.templates` and `NewProject.template`: the worker copies a template's files into a new project.
  - The New project dialog: name, version, Start blank or From a template, and Publish docs. The header's Templates button opens it.
  - End-to-end tests create from each route; each template's canvas matches a baseline approved from CI.
  - Fixed a race where opening a second project could blank the canvas.
- State: passing once CI is green.
- Next: F-206, F-208, then F-207 and F-209.
- Decisions:
  - [ADR 0047](../adr/0047-project-templates.md) covers:
    - Q6 answered: Start blank, Hello world and Samplesheet to MultiQC;
    - the template format and generator, which is not a stored format;
    - content rules: no substitution or `manifest.name`, blank has no output block, LA-42 `eval` versions, offline test data;
    - the oracle keys `dir`, `lint.clean` and `run.tools`;
    - Publish docs does nothing until F-606;
    - template content under MIT-0, with a licences row.
  - `scope-change`: the nf-core-style skeleton and Pipeline composition move to the new deferred M8 feature F-211.
  - Opening a project keeps the canvas until the new one is current (amends ADR 0046).
  - Start blank works without the template list.
  - F-202's "stored in this browser" check moved to the dialog's unit test; the IndexedDB record test now compares the blank template's files.
  - The F-201 UX-01 test expects an enabled Templates button, and the app-shell baseline is re-approved from CI (ADR 0021).

## 2026-11-22 · F-208 · Claude (autonomous)
- Did:
  - A Graph, Split and Code toggle per tab, with G, S and C shortcuts.
  - A lazily loaded Monaco editor with Shiki highlighting. Edits go to the engine as `ReplaceFileText` after a 300 ms pause, and the graph follows. A refused edit keeps its draft, marked with its problems, and the saved file is untouched.
  - The review found that a refused draft could reach another project's file; the store now numbers project sessions and refuses commands for a closed one.
- State: passing once CI is green with the new baselines.
- Next: F-206, then F-207 and F-209.
- Decisions:
  - [ADR 0048](../adr/0048-code-view-monaco.md):
    - `style-src 'self' 'unsafe-inline'` for Monaco, amending ADR 0040's policy (QA-30 updated); nothing else loosened, no `'wasm-unsafe-eval'`;
    - three runtime dependencies: `monaco-editor` 0.57.0, `shiki` and `@shikijs/monaco` 4.6.0;
    - the editing rules, drafts per session and project, and the AR-30 reading for editor buffers;
    - eight IO-41 entries for URLs in Monaco's chunk.
  - UX-27 now says what Split shows and what happens to a refused edit.
  - Licences rows for Monaco, DOMPurify, the codicons, Shiki and the Nextflow grammars (MIT), which settles the "Check during F-304" row.
  - The `nfBuilderWorkspace` test hook gains `apply`.
  - F-205's canvas baselines are re-approved from CI because the toggle now shows in the tab strip (ADR 0021).
- Blockers: none.

## 2026-11-23 · F-206 · Claude (autonomous)
- Did:
  - Selecting a node on the canvas highlights it and its edges and shows its details: kind, file, description, ports with types and connections, directives, topics, a script preview and its problems. With nothing selected, the pane shows the workflow summary.
  - The view comes from the projection on the main thread; declarations and diagnostics come from a new `details` call to the worker.
  - The review found that the canvas stopped re-fitting after a port-labels toggle; fixed, and F-205's baselines are unchanged.
- State: passing once CI is green.
- Next: F-207; F-209 after F-208.
- Decisions:
  - [ADR 0049](../adr/0049-details-pane.md): the main-thread and worker split, `EngineApi.details` (amends ADR 0043's API list), the AR-30 reading (excerpts with length caps), single selection and its lifetime, the UX-24 highlight, the UX-30 to UX-32 readings (spec clauses added), and two colour tokens.
  - Task 0 wasn't needed: F-112 had already wired the diagnoser into the service.
  - The two details-pane baselines are approved from CI (ADR 0021).
- Blockers: none.

## 2026-11-23 · Parser error position fix · Claude (autonomous)
- Did: fixed the parser's first error landing on an earlier `stub:` or `emit:` keyword when a blank line precedes it and a syntax error comes later in the file; such positions now match `nextflow lint`. Two out-of-order-section cases on the reparse path remain (see the spike S2 addendum). Found through F-208's refused-edit baseline.
- State: fix only; no feature changes `passes`.
- Next: F-208, F-207, F-502, then F-403 and F-209.
- Decisions:
  - The cause is a runtime difference (antlr4ng against Groovy's optimised ANTLR runtime), recorded as an addendum to the [spike S2 note](../research/2026-11-22-spike-s2-parser.md); stage 2 decides SLL fallbacks with two or more exiting alternatives by full LL. ADR 0020 stands.
  - A new malformed fixture, `late-error-after-stub.nf`, and a position check against lint in the corpus test (ADR 0017).
- Blockers: none.

## 2026-11-23 · F-502 · Claude (autonomous)
- Did:
  - `packages/sources`: a registry client with a snapshot implementation, a live implementation and automatic fallback. Live stays off behind `LIVE_REGISTRY = false`, because `registry.nextflow.io` still sends no CORS header (S4 re-run on 2026-11-23).
  - The palette's registry.nextflow.io section: source and age, a refresh button, the unavailable and failure states, and interim module and plugin lists until F-503.
  - The S4 probe, its workflow and its tests are deleted, as ADR 0023 planned.
- State: passing once CI is green with the re-approved app-shell baseline.
- Next: F-207, F-209, then F-403 and F-309.
- Decisions:
  - [ADR 0050](../adr/0050-registry-client.md): the client surface, snapshot validation, HTTP cache only, the live gate and how to turn it on, live overlay rules, the palette states, and the probe deletion (a workflow edit). Amends ADR 0009's "prefers live"; IO-30 and UX-14 updated.
  - `@nf-builder/sources` becomes a dependency of `@nf-builder/web` (ADR 0003 already allows it); `sources` depends on `lang-core` and takes `@types/node` 22.20.5 as a dev dependency; no dependency-cruiser change.
  - The F-204 locator is narrowed to the generic region and F-011 step 2's test checks the app page only; neither assertion is weakened. The base-path test now tolerates only a missing `apps/web/public`.
  - Licences row for recorded registry data extended to the hand-written live fixtures.
  - The app-shell baseline is re-approved from CI (ADR 0021).

## 2026-11-23 · F-209 · Claude (autonomous)
- Did:
  - Undo and redo in the engine worker: one step per command, groups for multi-command actions, limits, and clearing on raw writes. Every change reports the history's labels.
  - Undo and Redo buttons in the tab strip, platform shortcuts that leave text fields, Monaco and dialogs alone, and a live region.
  - The store flushes pending Code-view text before an undo, and captures the session when undo is pressed.
- State: passing once CI is green with the re-approved tab-strip baselines.
- Next: F-207 (merges after this and carries layout keys on undo), F-502, then F-403 and F-309.
- Decisions:
  - [ADR 0051](../adr/0051-undo-and-redo.md): history in the worker (amends ADR 0043's API), step and group model, limits of 100 steps and 8,000,000 units, shortcuts, controls, and the test hook's `apply` signature. It corrects ADR 0039's attribution: history is F-209's and autosave F-202's.
  - AR-23 and UX-70 updated.
  - `scope-change`: F-202 added to F-209's `depends_on`, and F-209 to F-309's.
  - The tab-strip baselines are re-approved from CI (ADR 0021).
  - Commit c594543 on the branch doesn't typecheck on its own; the squash merge hides it.
- Blockers: none.

## 2026-11-23 · F-207 · Claude (autonomous)
- Did:
  - A layout sidecar, `.nf-builder/layout.json` (format v1), owned and written only by the engine. Positions are carried across every change (commands, undo, redo, raw patches) by matching projections with rename and delete hints, so renames keep positions and undo restores the sidecar byte for byte.
  - ELK (elkjs 0.12.1) in its own lazily started worker places nodes without positions; placed nodes stay drawn while it runs, with a 30 s timeout that falls back to columns.
  - Dragging and arrow-key moves save positions; an Auto-layout control; layout notices; the screen-fixed dot grid removed.
- State: passing once CI is green with the re-approved baselines.
- Next: F-403, F-309, then F-703, F-210, F-605 and F-601.
- Decisions:
  - [ADR 0052](../adr/0052-layout-sidecar.md): the sidecar v1 format, engine ownership and `setLayout` (amends ADR 0043's API list; stale writes refused and re-sent once), the carry algorithm and hints (amends ADR 0051's `StepPart`), ELK placement, elkjs as a runtime dependency under EPL-2.0, the timeout and the layered fallback (amends ADR 0046), and the viewport rules answering the F-206 and F-208 notes.
  - `scope-change`: F-202 added to F-207's `depends_on`.
  - IO-02 and the architecture data flow updated; an elkjs licences row.
  - Canvas, shell, template and view baselines re-approved from CI (ADR 0021).

## 2026-11-23 · F-403 · Claude (autonomous)
- Did:
  - Zip import in the engine worker with fflate: the New project dialog's Import route reads a zip, strips one top-level folder, applies the shared limits, ignore list and text check, shows a summary, and creates the project from the selection.
  - `packages/sources/import`: the import core shared with F-401 (limits, paths, ignore list with a non-backtracking matcher, text detection, selection and summary) and the zip reader with bomb guards.
- State: passing once CI is green.
- Next: F-207 and F-309 merging, then F-703, F-210, F-605 and F-601.
- Decisions:
  - [ADR 0053](../adr/0053-zip-import.md): fflate 0.8.3 as a runtime dependency of `@nf-builder/sources` (`unzipSync` only), unzipping in the engine worker from the `./import` subpath, the API additions (amends ADRs 0043 and 0045), the limits table, the folder rule, the default ignore list reading ADR 0009's "test data" as nf-core's root folders, binary files skipped, and a damaged entry aborting the import.
  - IO-11, IO-12, QA-32 and the architecture data flow updated; an fflate licences row.
  - `scope-change`: F-403 added to F-404's `depends_on`, and the deferred M8 feature F-407 "Binary files in projects" added.
- Blockers: none.

## 2026-11-23 · F-309 · Claude (autonomous)
- Did:
  - A problems panel at the bottom of the centre column with Problems and Suggestions tabs, rows grouped by file, a keyboard model and quick-fix buttons; status-bar counts that open it.
  - Quick fixes applied through the engine (`EngineApi.applyFix`) as one undo step, refused when their file has changed.
  - Navigation from a problem to its node (selected and centred) or its code; code-only file tabs (`openFile`) for files without a workflow; a details-pane link to the panel.
- State: passing once CI is green with the approved baselines.
- Next: F-703, F-210, F-605, F-601 and F-401 (plans ready).
- Decisions:
  - [ADR 0054](../adr/0054-problems-panel.md): diagnostics pulled per revision, the panel's placement and session-only state, `EngineApi.applyFix` (amends ADR 0043's API list) with per-file staleness (clarifies ADR 0042), the 64-character cap on fix edits, navigation rules, code-only file tabs, and the step 2 reading.
  - UX-03 and UX-20 updated.
  - Problems panel and status-bar baselines approved from CI (ADR 0021).
- Blockers: none.

## 2026-11-28 · F-703 · Claude (autonomous)
- Did:
  - Read-only mode below 1024 px, detected with one width media query that also measures a frame's own viewport: canvas and details only, a polite note after the header, and every editing control left unrendered (left column, header actions, the switcher's New, Rename and Delete, dialogs, view-mode toggle, history controls, Code pane, Edit and Code, Auto-layout, minimap, quick-fix buttons).
  - Refusals in the page's stores: the canvas store's `send` queue refuses commands, undo, redo and quick fixes with `read-only`; node moves and sidecar saves are dropped; project create, rename and delete throw. Narrowing flushes a pending code edit first; widening restores the controls and each tab's view mode.
  - Side-by-side layout from 640 to 1023 px and a stacked one below 640 px, with no horizontal page scroll down to 320 px.
  - A code-only file tab shows "This file opens in the code view on screens 1024 px or wider." with the code view unmounted; problem navigation selects nodes but doesn't change view modes or reveal code.
- State: passing once CI is green with the approved baselines.
- Next: F-210 and F-401 merging, then F-503, F-605, F-601 and F-301.
- Decisions:
  - [ADR 0056](../adr/0056-read-only-below-1024.md): the 1024 px media query, what read-only shows, flush then guard on narrowing, refusals in the page's stores rather than the worker, no project writes in read-only (the sidecar waits for the next wide open), the layout, the note's copy and focus rule, and WCAG 1.4.4 accepted for v0.1 with an "Edit anyway" decision left to F-701.
  - UX-04 amended.
  - `EngineRefusalCode` gains `"read-only"`, type-only: the worker never returns it (ADR 0043 unchanged).
  - F-202's multi-tab note answered: ADR 0045's last-write-wins per file stands for v0.1, with no Web Locks.
  - `read-only-phone` and `read-only-narrow` baselines approved from CI (ADR 0021).
## 2026-11-28 · F-401 · Claude (autonomous)
- Did:
  - GitHub import of public repositories: a second source, "GitHub repository", in F-403's "Import from" group on the Import route. Review lists the repository with two `api.github.com` requests and shows the summary in the shared `ImportSummaryView`; Import downloads from `raw.githubusercontent.com` (8 in flight, one retry), with progress and Cancel import; closing the dialog aborts an in-flight import.
  - `@nf-builder/sources/github`: ref resolution, tree listing and raw downloads, run in the document. The client checks `content-length` before reading a body (skipped when `content-encoding` is set) and maps malformed tree entries to `GithubError("unexpected")`. F-403's import helpers are reused; only `binary.ts` and `plan.ts` were added in `sources/import`.
  - `WorkspaceApi.importProject` stores the transferred bytes with the project's `source` in one transaction and re-checks the IO-12 limits. `EngineApi.report()` and the Import report dialog show files, parse failures, the legacy share and suggestions.
  - Tests: `e2e/github-import.spec.ts` against a mocked GitHub, with the fetchngs tree fixture generated from git and its blob SHAs checked against the corpus cache. The unit tests' API responses are synthesised from the GitHub docs, since the sandbox couldn't reach the API. The opt-in live test (`F401_LIVE=1`) was not run.
- State: passing once CI is green.
- Next: F-210 merging, then F-503, F-605, F-601 and F-301.
- Decisions:
  - [ADR 0057](../adr/0057-github-import.md): fetching in the document with bytes transferred to the worker (an AR-30 reading); `ProjectMeta.source` as an optional field with no schema version bump, and the rule for when a bump is needed (amends ADR 0045); `EngineApi.report()` and `WorkspaceApi.importProject()` (amend ADRs 0043 and 0045); the `web-worker-no-github-client` dependency-cruiser rule and the `./github` subpath export; F-403's default ignore list shared by both routes instead of the plan's list; limits on the selected files; length checks, no SHA-1 in the app; no token field until F-402; Publish docs hidden for a GitHub import; the report's definitions; mocked e2e evidence with an opt-in live test.
  - IO-10, IO-12, IO-13, UX-60, UX-61 and the architecture data flow updated.
  - Known limitation: a raw 429 without CORS headers is opaque, so it shows as "Couldn't reach GitHub" rather than the rate-limit message.
- Blockers: none.

## 2026-11-28 · F-210 · Claude (autonomous)
- Did:
  - The Files view in the left column's Files tab: the project tree as a WAI-ARIA tree (files before folders, type-ahead, Enter to open), with New file, New folder and Upload, a drop hint, `registry` tags on registry module folders and parse badges.
  - `EngineApi.listFiles`, pulled while the panel is visible and stopped when it is hidden, including in read-only where the left column isn't rendered; tree rows built on the main thread by a pure engine function. A path that is both a file and a folder shows the folder only.
  - A `CreateFile` command for new files and folders, one undo step each; an empty folder is `<folder>/.gitkeep`. `projectPathProblem` moved from F-403's import code into lang-core and shared by new names, zips and uploads.
  - Adding files through the workspace's `stageFiles`, `previewAdd` and `addFiles`: the Add files dialog is always shown, names the target folder, lists replacements and skipped clashes with reasons, and says adding can't be undone and clears the undo history. A pending code edit is flushed first. Loose files take IO-12's limits with binary files skipped; a dropped zip uses F-403's staging with a "Keep the folder" checkbox; dropped folders are refused.
  - Opening files: a script with a workflow opens its canvas tab, anything else a code-only file tab through F-309's `openFile`, and `.nf-builder/**` opens read-only. The tablist ("Open workflows and files") holds only tabs; a closable file tab closes with Delete (`aria-keyshortcuts`) and has an `aria-hidden` pointer-only ×.
  - Read-only guards: adds are refused even when already in flight, `createFile` and `createFolder` are refused through F-703's apply refusal, and the document drop guard stays mounted.
  - Tests: `e2e/files.spec.ts` and unit tests in `packages/engine`, `packages/sources`, `packages/lang-core` and `apps/web`. The property and corpus edit harness now runs 6 fixed examples per command kind before its random runs (no assertion weakened). The Firefox and WebKit `@smoke` run adds the zip through the Upload input, because Playwright's synthetic `DataTransfer` with files crashes Firefox; the drop path is tested on Chromium.
- State: passing once CI is green with the approved baseline.
- Next: F-605, F-601, F-301.
- Decisions:
  - [ADR 0055](../adr/0055-files-view.md): `listFiles` and the workspace's add methods (amend ADR 0043's API list); `CreateFile` (extends ADR 0039 and AR-21); `.gitkeep` for empty folders with no stored-format change; adds as raw writes that clear the history (ADR 0051); IO-12 limits for loose files with no ignore list; F-403's staging plus "Keep the folder" for zips; clash handling; the registry rule from the pack's include check with `local` excluded; badges from parse status, with "Not fully parsed" for verbatim or partial files without problems; file tabs and the tablist rename; the tree keyboard model; read-only refusals.
  - UX-16, UX-20, AR-21, IO-12 and the architecture data flow updated.
  - `scope-change`: F-313 "Files view: rename, move and delete files and folders" added to M3, depending on F-210.
  - `files-view-registry-error` baseline approved from CI (ADR 0021).
- Blockers: none.

## 2026-11-28 · F-503 · Claude (autonomous)
- Did:
  - Registry modules grouped by namespace in the palette, `nf-core` first and the rest in code-point order, each group a collapsible heading with its count; rows show the short name with the full name in `data-name`, the process or workflow glyph with hidden text, and a `typed` tag on typed modules that have a version. Plugins list their ids with `summary` as the title.
  - Lazy loading as windows of 100 rows with a real "Show N more (of T)" button that an `IntersectionObserver` presses as the palette scrolls; growth runs in a transition, and a group's window resets when the group closes.
  - The palette's one search box filters registry modules (name, description, keywords) and plugins (id, summary) through a deferred query; the lists stay visible while searching. The single "No components match" status appears only when nothing matches anywhere; the placeholder reads "Search components and modules".
  - `ports(name)` on the registry client: snapshot-only, `ports.json` read on demand, failed reads retried, concurrent re-reads of a stale file shared.
- State: passing once CI is green with the approved baseline.
- Next: F-605, F-601 and F-301.
- Decisions:
  - [ADR 0058](../adr/0058-registry-palette.md): namespace groups and order, short labels, 100-row scroll-loaded windows with no new dependency, shared search, the message rule, session-only group state, and snapshot-only `ports()` (amends ADR 0050: interim lists replaced, `ports` added).
  - UX-14 updated.
  - F-502's e2e locator reads `data-name` and expects nf-core first; the names and counts it asserts are unchanged. F-502's interim-list unit test replaced, as F-502's note asked.
  - App-shell `@visual` baseline re-approved from CI (ADR 0021).
## 2026-11-28 · F-605 · Claude (autonomous)
- Did:
  - Markdown files (`.md`, `.markdown`) open in a file tab in Preview, with Split and Code. The preview is GitHub-flavoured Markdown, raw HTML included, sanitised and built in a lazy chunk that never loads Monaco; it follows Split edits and undo, and project links open files through the new `canvasStore.openPath`.
  - Render pipeline: marked, then a raw-HTML pre-filter that drops `on*` attributes and `<base>` from raw-HTML tokens only (to keep Chromium's CSP report log quiet; DOMPurify stays the sanitiser), then a parse into an inert `<template>` document with `createContextualFragment` (no `DOMParser`, which made Chromium report CSP violations under the page's policy), then DOMPurify with `IN_PLACE`, then the link, image and input rewrites, then import into the page. Images are `data:` only, other images become placeholders; links with backslashes are inert; `id` and `name` are prefixed `user-content-`.
  - Other text files open in Monaco with the language from their extension (13 extra Shiki grammars in one lazy chunk); HTML, SVG and unknown files open as plain text.
  - `.nf` files with no workflow open in Code with a "Declarations" outline in the details pane from the new `EngineApi.outline`; rows reveal the declaration.
  - Read-only below 1024 px: a Markdown tab shows the sanitised preview only; other files keep the note; outline rows are plain text.
  - Tests: `e2e/markdown.spec.ts` (step 1 tagged `@smoke`), unit tests in `apps/web/test/` and `packages/engine/test/`, oracle case `f605-library`. F-210's end-to-end test now expects README in Preview.
- State: passing once CI is green with the approved baseline.
- Next: F-301, F-601, then F-404, F-405, F-505.
- Decisions:
  - [ADR 0059](../adr/0059-markdown-and-text-files.md): marked 18.2.1 and DOMPurify 3.4.18 pinned as runtime dependencies of `@nf-builder/web`, jsdom 31.0.1 as a web dev dependency (licence rows added); the render pipeline, with DOMPurify `IN_PLACE` instead of the plan's `RETURN_DOM_FRAGMENT` (3.4.18 hardens `IN_PLACE`, and `RETURN_DOM_FRAGMENT` re-parses through `DOMParser`); the sanitising, link and image rules; the IO-41 reading of user links; AR-30 extended to the preview; Preview, Split and Code with positional G, S and C; the language set; `EngineApi.outline` (amends ADR 0043's API list); the read-only preview (amends ADR 0056).
  - FI-30, FI-31, FI-32, UX-04, UX-27, AR-30 and the architecture data flow updated.
  - `scope-change`: F-605's step 2 ("A .png in the project is listed but not opened") moved to the deferred M8 feature F-407 "Binary files in projects", since v0.1 projects hold text files only (ADR 0045).
  - `markdown-preview` baseline approved from CI (ADR 0021).
- Blockers: none.

## 2026-11-28 · F-301 · Claude (autonomous)
- Did:
  - Palette rows are native buttons: tabbable while their category is open, described to keyboard users by a hidden span, draggable when they can be added. Dropping Process or Workflow on the canvas, or pressing Enter or Space on it, creates `modules/local/new_process/main.nf` or `subworkflows/local/new_workflow/main.nf`, includes it and calls it in the open workflow, as one undo step. The new node is selected, the Files view reveals the file, focus stays on the palette item, and a polite live region in the palette announces the result (repeated messages are announced again).
  - Engine: a `CreateWorkflow` command sharing `createDefinition` with `CreateProcess`; `Scaffold.workflow` in the 26.10 pack; `paletteAction`; `EngineApi.freshName` (`NEW_PROCESS`, `NEW_WORKFLOW`, then `_2`, …); `undo(revision, { discard: true })`, which leaves no redo step.
  - Canvas store: `addFromPalette` runs the fresh name, the create and `AddCall` as one queued task under one group; a refused or throwing `AddCall` rolls the create back with `discard`, so nothing changes. The node's centre lands on the drop point or the viewport centre, set in the same update as the projection and saved with `setLayout`, so ELK never places it; an `addsPending` counter keeps the viewport for every view while an add is pending. Adds are refused in read-only (F-703), on a file tab and with no project.
  - Drag data uses the custom MIME type `application/x-nf-builder-palette`; F-210's drop guard still acts on `Files` drags only.
  - Tests: `e2e/palette-add.spec.ts`; unit tests in `packages/engine`, `packages/lang-2610` and `apps/web`; oracle case `f301-palette-adds` (lint clean, `run -stub`), matched byte for byte by the e2e test and the engine golden from `template-blank`.
- State: passing once CI is green.
- Next: F-601, F-404, then F-302, F-303, F-307.
- Decisions:
  - [ADR 0060](../adr/0060-palette-adds.md): `CreateWorkflow` and `Scaffold.workflow` (amend ADR 0039 and AR-21), with the scaffold `nextflow.enable.types = true\n\nworkflow NAME {\n}\n` taken from the blank template's precedent and proved by oracle case `f301-palette-adds`, since the typed-workflow docs don't show it verbatim; `EngineApi.freshName` and `undo`'s `discard` option (amend ADR 0043's API); the discarding rollback of a half add (amends ADR 0051's history rules); the viewport kept for every view while an add is pending (amends ADR 0052's viewport rule); default names `NEW_PROCESS` and `NEW_WORKFLOW`; placement by node centre; Process and Workflow only, other items focusable and `aria-disabled`; the custom MIME type; the live region instead of a second `role="status"`.
  - UX-15 and AR-21 updated.
  - Step 3's "exported result" read as the project's files, checked against the oracle case; F-404 repeats it on a zip.
  - `scope-change`: F-314 "Add the remaining palette items" (factories, records, enums, functions, includes, params, output, Exec process, Agent, Include pipeline) added to M3, depending on F-301. The F-111 alias note moved to F-310 and F-504.
  - No visual baseline changed.
- Blockers: none.

## 2026-11-28 · F-404 · Claude (autonomous)
- Did:
  - The header's Export button opens an Export dialog (UX-62): the file name, the file count, "Include the layout (.nf-builder/layout.json)" checked by default (disabled with a note when there is no sidecar), warnings for case-only and file-and-folder path clashes (export still runs), and a note when the project was imported. Errors show inline; success closes the dialog and returns focus. Export stays hidden in read-only (ADR 0056); the header's Import button stays disabled for F-406.
  - `WorkspaceApi.exportProject({layout})` in the engine worker, inside `serial`: pending Code-view edits are flushed first, every file's stored text is read at one revision and zipped with fflate `zipSync` from the new lazily loaded `@nf-builder/sources/export` subpath; the bytes are transferred to the page and downloaded through a blob URL revoked after 60 s.
  - The zip: every entry under `<slug>/`, `<slug>.zip` (unsafe characters replaced, at most 100 characters, `project` when empty, `-project` added to names the importer skips or Windows reserves), UTF-8 names, export-time timestamps, default compression, no folder entries; 0755 for the root `bin/` and `resources/usr/bin/`, 0644 otherwise, made on Unix; files byte-identical to the stored text, BOM and CRLF included. `exportClashes` in lang-core, re-exported from `@nf-builder/engine`.
  - Tests: `e2e/export.spec.ts` (steps 1 to 3, typed-then-exported text, layout unticked, CSP at top level and in a frame); unit tests in `packages/sources/test/export/`, `packages/lang-core/test/paths.test.ts` and `apps/web/test/` (workspace export, dialog, store, download, expose, header).
- State: passing once CI is green.
- Next: F-601, F-302, then F-303, F-307, F-405, F-505.
- Decisions:
  - [ADR 0062](../adr/0062-zip-export.md): the exported format (one top folder, name rule, modes, timestamps, compression, no folder entries, byte-identical text); `WorkspaceApi.exportProject` and the `./export` subpath with `zipSync` (amends ADR 0053's "only `unzipSync`" and the API lists of ADRs 0043 and 0045); module binaries under `resources/usr/bin/` executable, confirmed in the Nextflow docs; clash warnings without blocking; the imported-project note; flush before export; the 60 s URL lifetime; no re-import limit checks in v0.1. Confirms ADR 0008's sidecar default (step 3); ADR 0008's body is unchanged.
  - IO-20, IO-21 and UX-62 updated.
  - Step 2 reuses the CI-linted oracle pair `f208-code-edit` and `f208-code-edit-after`; ADR 0011's edited-corpus-export lint is a follow-up needing a `corpus-parse` workflow step (Q17 in `open-questions.md`).
  - Notes appended to F-406 (reuse the writer and name rule; the Import button) and F-407 (export binary files once stored).
  - `@visual` baselines that show the enabled Export button are re-approved from CI (ADR 0021) and listed in the PR.
- Blockers: none.

## 2026-11-28 · F-601 · Claude (autonomous)
- Did:
  - Config tabs: `openFile` opens a `.config` file in a config tab with Form, Split and Code through the shared `modesFor` (G, S and C); Form loads no Monaco. The entry workflow's summary links the root `nextflow.config`. Below 1024 px a config tab shows the F-703 note.
  - The form: a card per scope in source order; first-class forms for `manifest`, `params`, `process` (defaults, `resourceLimits`, `withName` and `withLabel` selectors with "used by N processes"), `profiles`, `plugins`, `docker`, `singularity`, `apptainer`, `conda`, `wave` and `executor`; generic typed forms for every other catalogue scope; Add scope…, Add option…, Add selector…, Add profile…, Add plugin…; values the form can't model shown as read-only code with Edit in code and Set a value; read-only while the file has parse problems. Option docs, types and a docs link in the right pane through a minimal safe Markdown renderer; include rows open the included file in its own config tab.
  - Engine: `EngineApi.configView` and `configSchema`; five config commands, each one statement-level `TextEdit`, with the placement rules, labels and refusals; the process-use index and `ConfigSelectorResolver` matching.
  - lang-2610: a port of nf-lang's `ConfigFormattingVisitor` (default options) as the config printer, with corpus parity against `lint -format` and three known rnaseq differences; the `config-unknown-option` warning mirroring Nextflow's run-time `ConfigValidator`; form layouts and verified docs URL rules.
  - Tests: `e2e/config.spec.ts` (both steps and FI-01 to FI-06), oracle cases `f601-config`, `f601-config-after`, `f601-unknown`, `f601-unknown-after`, `f601-selectors`, `f601-forms`, `f601-forms-after` and `f601-plugins`, config command goldens and property tests, the edit harness's fixed examples for every config command kind, corpus tests (printer parity, every printed config parses, view excerpts) and unit tests in `apps/web/test/`.
- State: passing once CI is green.
- Next: F-302, F-405, then F-303, F-307, F-505, F-406.
- Decisions:
  - [ADR 0061](../adr/0061-config-editor.md): the five config commands (AR-21 amended), each one `TextEdit` at statement level (amends ADR 0039's reprint level for configs, refines ADR 0032); the placement rules, with new top-level blocks at the end of the file; `8.GB`, `2.h` and single-quoted literals; `EngineApi.configView` and `configSchema` with excerpts of at most 160 characters (amends ADR 0043's API list); the form read-only while the file has parse problems.
  - The config printer ports `ConfigFormattingVisitor`; deliberate deviations from `lint -format`: it keeps typed closure parameters and the quotes of non-identifier option names (upstream bugs 25 and 26, recorded in `docs/research/upstream-bugs.md`). Commands still refuse new non-identifier option names.
  - `config-unknown-option` mirrors Nextflow's run-time `ConfigValidator` (FI-03 amended); it skips a map assigned to a whole scope and checks core plugin scopes the catalogue lists (such as `wave`), both on purpose. FI-06 selector counts follow `ConfigSelectorResolver` (FI-06 amended).
  - Option descriptions go through a minimal safe renderer (no HTML, `https` links only); "Open in Nextflow docs" always resolves under `https://docs.seqera.io/nextflow/` (FI-04).
  - Configs open through `openFile` and a "Configuration" link in the entry summary (UX-31 amended); config tabs have Form, Split and Code (UX-27 amended); UX-04, FI-01, FI-02, FI-04, FI-05 and the architecture overview's note on file text updated.
  - Step 2's "imported" is read as a project created from existing files, as settled in the handoff README.
  - `docs/licences.md`: the ported `ConfigFormattingVisitor` in the nf-lang formatter row; new rows for the `ConfigValidator` and `ConfigSelectorResolver` logic and for the selector fixture's shapes adapted from `config.mdx` (all Apache-2.0).
  - Notes appended to F-210, F-309, F-314 (the remaining Plugins & config palette items stay with F-314), F-505, F-602, F-607, F-701, F-702 and F-703.
  - The `config-form` and `config-details` baselines are approved from CI (ADR 0021).
- Blockers: none.

## 2026-11-28 · F-405 · Claude (autonomous)
- Did:
  - The workflow summary gains a "Modelled" section from `projectionCoverage` ("165 of 184 statements (89%)", rounded down; "All N statements (100%)"; "No statements") and a "Suggestions" section: the suggestions inside the open workflow's own range (`workflowSuggestions`), with "Show suggestions" opening the Suggestions tab at the first. The count shows only when the diagnostics revision matches the projection's ("Checking for suggestions…" otherwise); the section is left out when the diagnostics pull failed.
  - `EngineApi.diagnostics()` returns `registry`, the project's registry folders (worker API only, not stored). The problems panel lists registry module files after the project's own files, under a "Registry modules (N suggestions)" heading, each with a `registry` tag; counts are unchanged.
  - The summary's "Registry modules" list now uses the panel's rule, `registryModuleOf(callee.path, registry)` (ADR 0055), instead of `callee.module`, because rnaseq includes its nf-core modules by relative path and `callee.module` is null for them (a deviation from the plan's 4.2 and 4.4).
  - Tests: `e2e/legacy-import.spec.ts` imports nf-core/rnaseq 3.28.0 through the mocked GitHub route with `repoFromFiles` (no typed badge on the legacy calls, status-bar suggestions equal to the engine's and the report's, registry groups last, RNASEQ 165 of 184 statements); `packages/engine/test/corpus/legacy-import.corpus.ts`; unit tests in `packages/engine` and `apps/web`.
- State: passing once CI is green (PR #61).
- Next: F-302, F-601, then F-303, F-307, F-505, F-406.
- Decisions:
  - [ADR 0063](../adr/0063-legacy-import-summary.md): the modelled share counts statements and rounds down; the per-workflow count covers the workflow's own suggestions only; registry module files are grouped after the project's own, not filtered (amends ADR 0054's file order); `DiagnosticsResult.registry` (amends the worker API of ADRs 0043 and 0054); the summary's registry modules found by folder (amends ADR 0049's summary contents).
  - UX-31 and UX-03 updated.
  - Vendored `subworkflows/nf-core/**` stay with the project's own files (ADR 0055 unchanged); note appended to F-504.
  - `details-entry-summary` and `read-only-phone` baselines re-approved from CI (ADR 0021).
## 2026-11-28 · F-302 · Claude (autonomous)
- Did:
  - Connect by drag (UX-25): drags start only from outputs; a drop applies `Connect` as one undo step and rewrites a fed input's argument. While dragging, the worker's dry run marks every input: refused targets dim and reject the drop, mismatched ones dim with a red ring and accept it (LA-29); a refused drop shows "Couldn't connect: <message>" in the canvas notices. The viewport is kept after a connect or disconnect.
  - Engine: `planConnect` makes every check `Connect` makes short of the reprint, comment loss included, and `EngineApi.connectionTargets` runs it per input port with the pack's `connection` and `tupleArity` checks. The dry run predicts the argument count after the connect: `ok` while the count stays wrong, `mismatch` only when it becomes right, as lint checks types only then.
  - Mismatch edges (UX-24, QA-12): `edgeMismatches` maps `type-mismatch` and `tuple-arity` diagnostics at the projection's revision to edges, drawn in the error colour, thicker, above the selection highlight, with a midpoint "!" glyph, the message in the tooltip and the aria label.
  - Disconnect: canvas-local edge selection (click or Enter selects, Escape, a pane click or focus leaving clears); Delete or Backspace applies `Disconnect`. Deletable edges are `role="button"` with `aria-pressed`. The F-206 tests are unchanged. Read-only: no connection, no edge selection or Delete.
  - LA-14: pack code `tuple-arity` (origin `ours`, error) and `Port.components` in lang-core.
  - Tests: `e2e/connect.spec.ts` (all three steps, refused targets, edge keys, viewport, read-only, CSP, the `connect-mismatch` baseline), oracle cases `f302-connect-start`, `f302-connect-typed` and `f302-connect-mismatch` with engine goldens, `type-mismatch` record and `tuple-arity` lint fixtures, and unit tests in `packages/engine/test/`, `packages/lang-2610/test/lints/` and `apps/web/test/`.
- State: passing once CI is green.
- Next: F-303, F-307, F-505, F-406.
- Decisions:
  - [ADR 0064](../adr/0064-connect-ports.md): drag from outputs only; the `planConnect` dry run and `EngineApi.connectionTargets` (amends ADR 0043's API list); refused and mismatch target states; mismatch red with a glyph as the second cue; canvas-local edge selection and Delete; viewport kept after a connect or disconnect (amends ADR 0052); `tuple-arity` (amends ADR 0042's code set, now 31 codes) and `Port.components`. ADR 0063 is taken by F-405's open branch.
  - The oracle confirmed the pinned lint reports `Path` into a `Sample` record input, so `type-mismatch` stays lint-origin. The pinned `nextflow lint` 26.10.7 doesn't check tuple arity (checked), so `tuple-arity` has no lint pattern.
  - UX-24, UX-25 and LA-14 updated.
  - Known: Disconnect after a Connect that introduced `x = P()` leaves `x` unused, which lint reports as an unused-variable warning; follow-up noted on F-310.
  - Notes appended to F-308, F-310, F-504 and F-701.
  - The `connect-mismatch` baseline is approved from CI (ADR 0021); no existing baseline changed.
- Blockers: none.

## 2026-11-28 · F-505 · Claude (autonomous)
- Did:
  - Registry plugins (IO-33, UX-15): registry plugin rows are draggable buttons; Enter or a drop on the canvas runs F-601's `AddConfigPlugin` with the snapshot's version as one undo step ("Add plugin nf-schema@3.1.0"). With no `nextflow.config`, `CreateFile` runs first in the same undo group, and a refusal or a throw discards the group. A plugin already declared at any version is refused ("nf-schema is already in nextflow.config."); its row shows an "added" text badge matched by id. Read-only: rows are `aria-disabled`, not draggable, and add nothing.
  - Sources: `RegistryClient.plugin(id, version)` reads `plugins/<id>/<version>.json` from the snapshot only, same-origin (ADR 0002), with the spec shape-checked and malformed definitions dropped; cached per `id@version`, failed reads retried.
  - Engine: `declaredPlugins` reads `id` lines from top-level `plugins` blocks of the root `nextflow.config` only; `EngineApi.plugins()` and `setPluginScopes()`; plugin `ConfigScope` definitions merged into the catalogue the diagnoser, config rules, `configView` and `configSchema` use, with a `pluginsKey` on their results so the problems and config stores pull again. `validation.*` is no longer flagged once nf-schema is declared.
  - Palette: a "From plugins" list at the end of "Plugins & config", grouped by plugin ("spec from <version>" when the declared version differs), found by search, items focusable and `aria-disabled` (inserting them is F-314's).
  - FI-04: a plugin option's docs link is the plugin's `projectUrl` only when it is `https`, else none.
  - Tests: `e2e/plugins.spec.ts` (step 1 by Enter and by drag, undo, missing `nextflow.config`, the config form's `validation` scope, duplicate refusal, CSP), oracle case `f505-plugin` with its engine golden, and unit tests in `packages/sources/test/`, `packages/engine/test/plugins/`, `packages/engine/test/service/plugins.test.ts`, `packages/lang-2610/test/` and `apps/web/test/`.
- State: passing once CI is green.
- Next: F-303, F-310, then F-307, F-406, F-504.
- Decisions:
  - [ADR 0065](../adr/0065-registry-plugins.md): snapshot-only `RegistryClient.plugin` (amends ADR 0050); `EngineApi.plugins` and `setPluginScopes` (amends ADR 0043's API list); plugin scopes merged in the worker with `pluginsKey` re-pulls beside the per-revision diagnostics pull (amends ADR 0054); the snapshot release's spec for any declared version, marked in the palette, and duplicates refused at any version; only top-level `plugins` blocks of the root `nextflow.config` count; plugin docs link is an `https` `projectUrl` or none; "From plugins" list, not insertable yet; F-601's free-text Add plugin… stays; plugin `requires` not checked (the snapshot admits only releases for the pinned Nextflow).
  - `features.json` (scope-change): F-601 and F-301 added to F-505's `depends_on`, as F-505 reuses their command and palette add.
  - Plugin syntax checked against docs.seqera.io/nextflow/plugins/using-plugins; oracle case `f505-plugin` is lint only, as a run downloads the plugin.
  - IO-30, IO-33, FI-01, FI-03, FI-04 and UX-14 updated.
  - Notes appended to F-314, F-506, F-701 and F-702.
  - No visual baseline changed.
- Blockers: none.

## 2026-11-28 · F-303 · Claude (autonomous)
- Did:
  - Edit popup (UX-40, UX-42): a native modal dialog, "Edit process <NAME>", opens on double-click of a process node, Enter on a node that is already selected, or the details pane's Edit button. Enter on an unselected node only selects it. The Code tab is `aria-disabled` until F-304. Read-only: no popup, and narrowing below 1024 px closes it and discards the draft.
  - Configure tab for typed processes (UX-41). It has name, description (the doc comment before its first tag), inputs, stage, outputs, topics, directives (a searchable picker over the catalogue minus deprecated ones, with defaults `1`, `true`, `1.GB` and `1.h`), and script and stub as text areas. `record(...)` and `tuple(...)` inputs, non-string topics and `when:` are kept as code. Registry modules can be edited, with a note.
  - Engine: `EngineApi.declarationForm` reads the form and its choices in the worker. Type suggestions come from the catalogue, the project's records and enums, and a hand-kept list of documented class-less standard types (`Boolean`, `Record`, `Tuple`, `VersionNumber`).
  - Engine: the `UpdateDeclaration` command keeps untouched rows' text and comments, and refuses row parse problems with `fields`. Call sites follow input changes (reordered, dropped, `null` appended); a pipe-fed call refuses the change. Input renames follow in unedited rows, respecting shadowing. Output reads (`r.x`, `P().x`, `P.out.x`, `P().out.x`) are renamed only when the process has two or more outputs.
  - Engine: a new `MoveFile` command moves a file or folder, rewrites include paths and carries layout keys, including those of workflows in moved files. `ProjectChange.moves` makes open tabs follow.
  - Store: `applyGroup` (shared with F-301's palette add) rolls back only the parts that recorded a step. `editDeclaration` applies the update, then the rename and the module folder move, as one undo step, and refuses stale forms.
  - Tests: `e2e/popup.spec.ts`; oracle cases `f303-configure-start`, `f303-configure-typed`, `f303-directive-defaults`, `f303-rename-moved`, `f303-outputs-renamed`, `f303-outputs-legacy-reads` and `f303-configure-all`, with engine goldens. Unit tests are in `packages/engine/test/{form,edit,service,history}/` and `apps/web/test/`. The edit harness's prelude runs `createProcess` before `updateDeclaration`, so legacy pins exercise it; no assertion changed.
  - Merged `main` (F-505 and others): resolved conflicts in the canvas store (kept both `editDeclaration` and `addPlugin`, and kept `addFromPalette` on `applyGroup`), in the oracle goldens test and in `cases.yaml`.
- State: passing once CI is green.
- Next: F-310, F-307, then F-304, F-305, F-306, F-311.
- Decisions:
  - [ADR 0066](../adr/0066-edit-popup.md):
    - `UpdateDeclaration`, and how it treats rows, call sites, input renames and output reads (extends ADR 0039's command set; AR-21);
    - `EngineApi.declarationForm` (amends ADR 0043's API list);
    - a rename moves the module folder through `MoveFile` in the same undo group, superseding ADR 0039's "files don't move" line; the move is skipped for a case-only rename or a taken target;
    - `MoveFile` carries layout keys (amends ADR 0052);
    - Edit is enabled for typed processes (amends ADR 0049);
    - Enter opens the popup only on an already selected node;
    - the directive defaults are checked by the oracle;
    - stale forms are refused;
    - narrowing discards the draft;
    - registry modules can be edited, with a note.
  - Type suggestions: our catalogue generator drops documented class-less types. A hand-kept list citing docs.seqera.io/nextflow/reference/stdlib-types covers them; this is not an upstream bug.
  - Updated UX-32, UX-40, UX-41, UX-44, AR-21 and LA-12.
  - F-206's e2e test was updated from "Edit disabled" to "Edit enabled, Code disabled", as ADR 0049 anticipated. If the `details-process-trim` visual baseline moves, it is re-approved from CI (ADR 0021).
  - Notes appended to F-304, F-305, F-306, F-307 and F-311.
- Blockers: none.

## 2026-11-28 · F-310 · Claude (autonomous)
- Did:
  - Multi-select (UX-26): the canvas store keeps a `selection` array beside the single `selected`, so F-206's readers are unchanged. Shift-click (also Meta and Control) and a Shift-drag marquee with partial selection (React Flow 13.0.2). Node and edge selection are exclusive. The details pane shows "N nodes selected" with each node's label and kind, and Copy and Delete; single-node details get Copy and Delete too; the workflow summary offers "Paste N nodes" when nothing is selected and something is copied (UX-30).
  - Delete: a new `DeleteNodes` command removes several nodes in one reprint and one undo step ("Delete 2 nodes"), and `DeleteNode` delegates to it. After `DeleteNodes` and after Disconnect, `x = P()` becomes `P()` when nothing reads `x` any more; closures and string interpolations count as reads. This closes F-302's unused-variable follow-up.
  - Clipboard: held in the engine worker, keyed by the numeric id of the open it came from, and surviving project switches; the page store keeps only a summary (AR-30). Copy takes process and workflow calls with their definition file, the project files it includes and the rest of a `modules/**/main.nf` or `subworkflows/**/main.nf` directory (`modules/main.nf` doesn't count), plus the connections between them. Limits: 1 MB per file, 200 files and 5 MB per copy. Other node kinds are refused by name.
  - Paste: one worker call and one undo step ("Paste N nodes"): `CreateFile` with text (identical files reused, different content refused), a new `AddInclude` command, `AddCall` and `Connect`, with discard rollback on any refusal. A process already called in the workflow, or a name taken in the file, is offered under an alias first ("Paste with new names?", `include { MAKE as MAKE_2 }`). Inline definitions paste only into the same file. Another language version is refused. Positions go through the layout path (`setLayout` and the carry) before the first draw; commands never touch the sidecar (ADR 0052).
  - Keys (UX-70): Delete and Backspace act on the selected edge, else the nodes; Ctrl/⌘+C and Ctrl/⌘+V while a workflow canvas tab is active, skipping text fields, Monaco and dialogs, with copy yielding to selected text. A live region reports copies, pastes, deletes and refusals.
  - Read-only: copy works; delete and paste are refused without an engine call, their keys are inert and the buttons are hidden (`READ_ONLY_ALLOWED` unchanged).
  - Auto-layout selected nodes is reachable; `placeNodes` now lays out and saves only the selection.
  - Tests: `e2e/clipboard.spec.ts` (both steps, the alias offer, read-only, copy while read-only, a cross-origin iframe without clipboard permissions), the F-310 test in `e2e/layout.spec.ts`, oracle cases `f310-copy-source`, `f310-paste-across`, `f310-paste-alias`, `f310-delete-start`, `f310-delete-multi` and `f310-delete-unread` with engine goldens, and unit tests in `packages/engine/test/{edit,clipboard,service,history,layout}/` and `apps/web/test/`.
  - Edit property harness: a prelude runs `removeConfigPlugin` before `addConfigPlugin`'s fixed example, because the new kinds shifted the seeded choices so that example picked a plugin already declared, which is refused. No assertion changed.
  - Merged `main` (F-303, F-505): kept both sides in the canvas store (F-303's `applyGroup` and F-310's `send` type), the command union and dispatch, the engine exports, the details CSS, the canvas host (F-303's `onOpenNode` and F-310's clipboard notice) and the harness prelude (both entries). Adding the kinds shifted the seeded property sequences onto an `updateDeclaration` that reverses a single output, an accepted no-op that F-303's check expects to patch; the generator now skips a form change that leaves the form as it was. No assertion changed.
- State: passing once CI is green.
- Next: F-307, F-304; then pause at the maintainer's request for MVP testing.
- Decisions:
  - [ADR 0067](../adr/0067-clipboard.md): in-app clipboard in the engine worker, not the system clipboard (secure-context, iframe and permission limits, and no new exported format); `EngineApi.copy`, `clipboard`, `planPaste` and `paste` (amends ADR 0043's API list); `DeleteNodes` and unread-assignment cleanup, also on Disconnect (amends ADRs 0039 and 0064); `AddInclude`, and `CreateFile` with optional text (amends ADR 0055); pasted positions through the layout path (amends ADR 0052); what a copy carries, its limits and conflict rules; the alias dialog; copy allowed in read-only.
  - `features.json` (scope-change): new F-315 (M3, depends on F-310) for copying operator, factory, chain and code nodes, split off by settled point 3.
  - Updated UX-26, UX-30, UX-70, AR-21 and AR-30.
  - Notes appended to F-301, F-307, F-308, F-314 and F-701.
  - No visual baseline changed.
- Blockers: none.

## 2026-11-28 · F-307 · Claude (autonomous)
- Did:
  - Opening workflows (UX-50, UX-40): one shared `openNode` handler for double-click and Enter on an already selected node. A call of a resolved workflow or pipeline opens or focuses its definition's canvas tab; any other node opens F-303's popup. A selected workflow call carries a hidden "Press Enter again to open this workflow" description. A call that can't be opened says why in the canvas notices. Works read-only.
  - Engine: `EngineApi.calleeWorkflow` resolves aliases (and a pipeline call to its entry workflow) to the definition's `WorkflowRef`; `EngineApi.callPath` gives the shortest call path from the default workflow, used for the breadcrumb when a tab wasn't opened from a canvas. One default-workflow rule, the engine's `defaultWorkflowRef`, picks the opening tab, the breadcrumb root and the tab that can't close.
  - Breadcrumb: `<nav aria-label="Workflow path">` above the canvas of every workflow tab, ancestors as buttons and the current workflow with `aria-current="page"`; trails are session-only and follow renames.
  - Closing: workflow tabs close with Delete (`aria-keyshortcuts`) and the pointer-only ×, except the default workflow's tab. The canvas sets `zoomOnDoubleClick={false}`.
  - Commands: `AddTake` (typed `name: T`, legacy `name`) and `AddEmit` (typed `name: T = null`, legacy `name = null`) from inline forms in the workflow summary. AddTake edits only the definition: each call site gets the new port and Nextflow's arity error until it is connected. AddEmit is refused when the workflow has exactly one emit (callers read the single output directly) and for the name `log` (upstream bug #27: lint passes, the run fails). The forms are hidden for the entry workflow, files without type information and in read-only.
  - Tests: `e2e/workflow-tabs.spec.ts` (all three steps, Enter on a workflow call and on a process, an aliased call, read-only, CSP); oracle cases `f307-workflow-tabs`, `f307-add-take` (expected arity error), `f307-add-emit`, `f307-add-emit-legacy` and `f307-add-emit-legacy-unnamed` with engine goldens; unit tests in `packages/engine/test/{edit,navigation,canvas,service,history}` and `apps/web/test/`. The edit harness gives `addTake` a multi-step prelude (`createWorkflow`, then `addEmit`).
  - Visual baselines: 21 re-approved from the CI artifact because the breadcrumb row shortens the canvas pane: the 14 `canvas-node-*` kinds, `canvas-rnaseq-nf-typed-entry` and `-rnaseq`, `connect-mismatch`, `template-hello-world`, `read-only-phone`, `view-modes-split` and `view-modes-split-refused`.
  - Merged `main` (F-310): kept both sides in the command unions and exports, `EngineApi` (the navigation calls and the clipboard calls), the canvas store and host (`navigationNotice` beside the clipboard state and notice), the details pane and summary props, the oracle cases and the tests. The edit harness keeps one copy of the no-op `updateDeclaration` skip, and its prelude now takes lists, with F-310's `addConfigPlugin` entry. `pnpm check`, `pnpm oracle` and `pnpm test:corpus` pass.
  - Corrected upstream bug #27's nf-builder line: AddEmit now refuses `log`.
- State: passing once CI is green.
- Next: F-304; then pause for the maintainer's MVP testing.
- Decisions:
  - [ADR 0068](../adr/0068-workflow-tabs.md): `calleeWorkflow` and `callPath` (amends ADR 0043's API list); closable workflow tabs except the default workflow's (amends ADR 0055); `zoomOnDoubleClick={false}` (amends ADR 0046); the breadcrumb rules; AddTake leaves call sites unfed; AddEmit refused from one emit and for `log`; the forms' placement and read-only rules.
  - `features.json` (scope-change): new F-316 (M3, depends on F-307) for removing and renaming takes and emits and the workflow Configure popup, from settled point 1.
  - Updated UX-04, UX-20, UX-21, UX-31, UX-40, UX-50, UX-51, UX-70 and AR-21.
  - Notes appended to F-303, F-312 and F-701.
## 2026-11-28 · F-304 · Claude (autonomous)
- Did:
  - The edit popup's Code tab is enabled (UX-43): its own Monaco model holding only the declaration, from its doc comment to its trailing comment, loaded as a lazy chunk so Configure-only use loads no Monaco. The details header's Code button opens the popup on the Code tab.
  - The worker parses the text on its own under the file's feature flags (`nextflow.enable.types` mirrored), so legacy declarations parse as legacy; a change of kind or style, or extra code, is refused. Parse problems show live as markers; lints of unapplied text are deferred.
  - One draft across both tabs (UX-44): Configure is the truth until the Code tab is edited, then the code text is. Switching to Configure parses the code into the form (disabled while it doesn't parse); later form edits are redrawn over the code in the worker.
  - Apply with a Code edit is one undo group "Edit process <name>": a rename to the text's name if it differs, a new `ReplaceDeclaration` (verbatim splice), a rename to the form's name if Configure changed it, and F-303's module folder move. Calls are remapped by input name (a renamed input becomes `null`), piped calls refuse an input change ("change that call to a plain call first"), and output renames are followed at call sites with two or more outputs when their count and positions match.
  - Format prints the declaration with `printDeclaration` as one editor edit; Show whole file is read-only with the declaration highlighted. Monaco's find widget and context menu work inside the modal; Tab inserts a tab and Ctrl+M leaves, as in the Code view.
  - Escape with an edited code draft asks "Discard your changes to the code?" with focus on Keep editing; unedited drafts close at once; Cancel discards. `registerFlush` only syncs the editor into the draft.
  - `EngineApi` gains `parseDeclaration`, `formatDeclaration` and `declarationText`; `declarationForm` also returns `text` and `span`.
  - Tests: `e2e/popup-code.spec.ts` (all three steps, Show whole file, find widget and context menu, the discard prompt, the details Code button, read-only, CSP), oracle cases `f304-format-start` and `f304-code-edited`, the printer fixture `f304-format`, and engine and web unit tests. F-206's and F-303's e2e tests now expect Code enabled, as ADRs 0049 and 0066 anticipated.
  - Merged `main` (F-310): kept both sides in the canvas store (F-304's `editProcess` and `moveParts` with F-310's `Sent` type) and the engine and service exports. The added command kinds shifted F-207's seeded carry property so that 25 runs drew no accepted rename on the legacy start; the default run count is now 100 (under 2 s). No assertion changed.
- State: passing once CI is green.
- Next: paused at the maintainer's request for MVP testing; then F-305, F-306, F-311.
- Decisions:
  - [ADR 0069](../adr/0069-popup-code-tab.md) (amends ADRs 0039, 0043 and 0066; ADR 0068 is F-307's):
    - Show whole file is read-only, with the declaration highlighted.
    - After a Code edit, calls are remapped by input name; an input renamed in Code counts as removed plus added.
    - A change of kind or style in Code is refused; a name change is a rename, a replace and the folder move in one group.
    - Code text is applied as written; LA-45 is read as applying to form edits, and Format is the user's choice.
    - Draft diagnostics are live parse problems only; lints of unapplied text are deferred.
    - `registerFlush` only syncs the editor into the draft.
    - Escape with an edited code draft asks before discarding.
  - `features.json` (scope-change): new F-317 (M3, depends on F-304) for UX-43's hover help in the Code tab.
  - Updated UX-32, UX-43, UX-44, AR-21 and LA-45.
  - Notes appended to F-305, F-306, F-307 and F-701.
  - No visual baseline changed.
- Blockers: none.

## 2026-11-28 · Session 3 pause · Claude (autonomous)
- Did: merged F-703 (#53), F-210 (#54), F-401 (#55), F-503 (#56), F-605 (#57), F-301 (#58), F-404 (#59), F-601 (#60), F-405 (#61), F-302 (#62), the undo-options fix (#63), F-505 (#64), F-303 (#65), F-310 (#66), F-307 (#67) and F-304 (#68). 52 of 77 features pass.
- State: paused at the maintainer's request after F-304, so the maintainer can try the MVP (visual editing loop) on the live site. No open PRs, no worktrees.
- Next: F-305, F-306 and F-311 (after F-303/F-304), F-308, F-313 to F-317, F-406 and F-504 (plans ready), F-506, then M6 and M7.
- Decisions: ADRs 0055 to 0069 (one per feature; see each PR). Spec-driven updates to two existing e2e assertions (F-206 details Edit/Code buttons, F-303 popup Code tab) as ADR 0049 and F-303's notes anticipated. New features F-313 to F-317 (`scope-change`).
- Blockers: none. Open maintainer issues #6 (Renovate) and #7 (required checks) unchanged.

## 2026-11-28 · Fix GitHub import · Claude (autonomous)
- Did: every GitHub import failed as "didn't download completely" because the browser exposes the compressed `content-length` of raw.githubusercontent.com (gzip, no exposed `content-encoding`). Removed the pre-read length check in `packages/sources/src/github/client.ts`; the decoded size is still checked after the read. The unit test and the e2e mock now model a smaller `content-length`. The live F-401 test passes against real GitHub.
- Decisions: ADR 0057 amendment (2026-11-28).

## 2026-11-28 · MVP feedback records · Claude (autonomous)
- Did: recorded the maintainer's MVP feedback (Task 0 of `docs/plan/handoff/plan-mvp-feedback.md`) as docs only: ADR 0071, the spec rows, and `features.json`. No product code changed.
- State: F-318 (forms) and F-319 (shell) are ready to build in parallel from the plan; F-320 needs a plan and its own ADR.
- Next: F-318 and F-319 in their own worktrees (not F-319 beside F-406); then phase 2 (F-305, F-306, F-314, F-320, F-311, F-312, F-308, F-313, F-315 to F-317).
- Decisions:
  - [ADR 0071](../adr/0071-mvp-feedback.md) (amends ADRs 0030, 0046, 0047, 0053, 0057, 0058, 0059, 0060, 0061, 0062, 0065 and 0066): value modes (Text, File, Files, Expression; single quotes always, a non-blocking `$` hint, File by default for outputs); config cards list only set options, every one removable, pinned options as suggestions; Markdown in the config pickers; a Files view Configuration button, hidden without `nextflow.config`; a search-only registry with a link to registry.nextflow.io; Params & outputs after Workflows; a blank-template `output` block only if lint-clean, else F-314 creates it; toasts in one live region (none for autosave, above modal dialogs once verified); the plugin strip, with no tab switch after an add; viewport per tab; tooltips; error colour on the problems count; the context menu; a welcome screen and one New project flow, with the header Import on its Import route; the Publish docs description and nf-docs link; the import Review step, plain skip reasons and actionable GitHub errors; stage arguments stay raw; the design pass deferred, with shared components meanwhile. ADR 0070 is reserved for `fix/factory-inputs`.
  - `features.json` (`scope-change`): new F-318 and F-319 (M3) from the plan, and F-320 (M3, depends on F-302, F-303 and F-307), drop on a node to add a take or input; F-503 step 2 reworded to scroll search results with the same fixture and thresholds; F-407 moved from M8 to M7 (in v0.1).
  - Updated UX-01, UX-03, UX-12, UX-14, UX-15, UX-16, UX-20, UX-21, UX-26, UX-27, UX-31, UX-41, UX-60, UX-61, UX-70, FI-02, FI-03, FI-32 and LA-40; added UX-05 (toasts).

## 2026-11-28 · Factory inputs and closure reads · Claude (autonomous)
- Did: maintainer feedback on the Hello world template (`channel.of(params.greeting)` showed `params` and `channel.of` unconnected). Factories now get an input port and edge per argument that reads a graph value; chains get a port and indirect edge per `params.x` their closures read. `DataflowLibrary.factoryParameterNames` labels factory ports. Replaced the "a factory has no inputs" test, added closure-read and Connect/Disconnect tests, regenerated the affected projection and corpus snapshots with `-u`; deleting a node now also clears factory arguments that read it.
- State: branch `fix/factory-inputs`; @visual canvas baselines with factories or params closures will change in CI (not updated locally).
- Decisions: [ADR 0070](../adr/0070-factory-inputs-and-closure-reads.md) supersedes ADR 0036's "closures and factory arguments never wire"; amends LA-24, LA-25 and AR-10. Only `params` closure reads are wired, not other variables (F-108's chain assertion stands).
- Blockers: none.

## 2026-11-28 · F-319 MVP shell · Claude (autonomous)
- Did: toasts (UX-05) replace the canvas, navigation, clipboard, palette, popup-refusal, export, import and save notices, and render inside an open modal so they sit above it; a Plugins strip on the entry workflow's canvas with a chip flashed on add and an Open configuration toast action; each workflow tab keeps its viewport (refit only when its node or edge ids change); own zoom and fit buttons with tooltips, and an error-coloured problems count; a canvas context menu (right-click, Shift+F10, ContextMenu key) built from one list of canvas actions shared with the details header; a welcome screen with no project open, the header's "New project…" reopening the dialog on its last route, and Publish docs explained with a link to nf-docs; Import as Source, Review, Create, with plain skip labels and actions on import errors (Open on GitHub, Change branch or tag, Report a problem). e2e `e2e/mvp-shell.spec.ts`.
- Decisions: tooltip shortcut suffixes left out because no F or L keys are bound; the header Import opens the New project dialog on its Import route (UX-01), and a zip import now ends with the import report too (UX-61); the welcome screen is not shown in read-only, where New project and Import are unavailable. Existing locators and helpers updated for the renamed header button, toasts and the Review step (listed in the PR).
- Blockers: none.

## 2026-11-28 · F-317 · Claude (autonomous)
- Did: hover help in the Code tab and the Code view. `hoverAt` in `packages/engine/src/hover/hover.ts` maps the syntax tree at the cursor to a catalogue entry (directive, qualifier, factory, namespace member, operator or type member by the receiver's inferred type, function, constant, type, feature flag) and falls back to the word for text that doesn't parse. `EngineApi.hover` runs it in the worker (declaration text under the file's flags, or a whole file); one Monaco provider in `apps/web/src/code/hover.ts` serves the popup's two models and the Code view's models and turns the answer into untrusted Markdown. The Code tab says "Ctrl+K then Ctrl+I shows help for the code at the cursor." and the popup's editor host cancels the Escape keydown while a hover is shown, so the first Escape hides the hover and the second closes the popup.
- State: all three steps pass (`pnpm test:e2e -- --grep "F-317|F-303|F-304"`, 25 passed; F-208 and F-605 e2e still pass; `pnpm smoke`, `check:budget` 134.9 kB and `check:hosts` pass).
- Decisions: [ADR 0073](../adr/0073-hover-help.md) (amends ADR 0043's API list): plain syntax keywords show no hover; ambiguous receivers list up to three owner-titled entries; Ctrl+K Ctrl+I plus a one-line hint, no extra shortcut; config files not covered. `features.json` (`scope-change`): new F-321 (M3, depends on F-304), lints of the unapplied draft, deferred by ADR 0069. UX-43 and UX-70 name the shortcut.
- Blockers: none.

## 2026-11-28 · F-318 MVP forms · Claude (autonomous)
- Did: value modes (Text, File, Files, Expression) for directive, output and topic values in the edit popup, with single quotes and a non-blocking `$` hint; outputs retype between `Path` and `Set<Path>` when switched to or from Files (the oracle shows `files('*.{zip,tar}')` is a `Set<Path>`); empty type fields with an example placeholder; config cards list only set options and every one can be removed in one undo step; catalogue Markdown rendered in Add scope and Add option, with descriptions beside the pick button; a Configuration button in the Files view; registry section search-only with a link to registry.nextflow.io; palette order Processes, Workflows, Params & outputs, Channel factories. Oracle case `f318-value-modes` (lint clean, stub-runs); e2e `e2e/mvp-forms.spec.ts`.
- Decisions: the blank template keeps no `output` block: on 26.10.7 an empty `output {}` without `publish:` is a lint error and an empty `publish:` section is a syntax error (LA-40's fallback, ADR 0071). F-318 step 4 reworded to match and a step added to F-314 to create both on the first output (`scope-change`). Existing fixtures and e2e flows updated for the new `mode` field and set-only config cards (listed in the PR).
- Blockers: none.

## 2026-11-29 · F-315 · Claude (autonomous)
- Did: copy and paste of channel factories, operator chains and code nodes. A selected factory, chain or code node copies its whole statement (`packages/engine/src/clipboard/statements.ts`); a selection holding any of them carries its calls as statements too, while a calls-only selection keeps F-310's path and bytes. `planPaste` renames assigned variables the target uses (`freshName`), refuses names the copy reads but the target lacks (each once) and undeclared `params.x` reads, clears arguments fed from outside the copy and writes an unread call result bare. New command `AddStatements` (AR-21) appends parsed statements to `main` and reprints once; the paste is one group, one undo step. The context menu's Copy is disabled with `copyReason` on take, emit, params and output nodes; the copy toast names statements that came whole and the paste toast the renames. Oracle cases `f315-copy-source`, `f315-paste-chain`, `f315-paste-code`; e2e `e2e/clipboard-statements.spec.ts`.
- Decisions: [ADR 0074](../adr/0074-copy-statements.md) amends ADR 0067 ("operator, factory, chain and code nodes are refused"). The code node in the oracle cases is a `log.info` line, because `selected = upper ?: greetings` is an alias the projection gives no node. The three cases' `nextflow_schema.json` is excluded from Biome so it equals the Hello world template's byte for byte (`biome.json`). An argument fed by a `params` node is kept as written (the params rule decides), other outside-fed arguments are cleared. `params.x` is checked only when the target's typed `params` block declares something, as lint does. A workflow can't paste a call of itself. Upstream: a doc gap in `docs/research/upstream-bugs.md`, number 28.
- State: `pnpm check`, `pnpm oracle` (new cases), `pnpm test:e2e -- --grep "F-315|F-310|F-206"` (Chromium) pass. `pnpm test:corpus` not run: projection and printer are untouched. The plan's `oracle-goldens.test.ts` cases are covered by the service tests, which compare the whole project with the oracle cases.
- Blockers: none.
- Review fixes (2026-11-29): names a copied statement uses from the source file's scope (functions, included functions, `P.out` reads) are now carried as includes or refused naming each, calls a widened statement brings in go through `copyReason`, identifiers bound inside the copied text are kept out of renames, `NodeFacts` is built by one tested function, the group-time rollback of a statement paste has a test (an include refused in a script with top-level statements), and `clean: true` that an earlier edit added by accident to f111-emit-typed and f111-emit-legacy in `cases.yaml` is reverted. `clearEdits` still splices text instead of reusing `clearArgument`: that function rewrites the workflow AST, and a statement's text is spliced before any parse.

## 2026-11-29 · F-313 · Claude (autonomous)
- Did: rename, move and delete in the Files view. `DeleteFile` (lang-core, engine `commands/delete-file.ts`); `MoveFile` now rewrites `includeConfig` sources (and refuses a `${projectDir}` source naming a moved file), refuses the root `main.nf` and registry module folders, and is labelled "Rename a to b.nf" when only the name changes; `protectedPathReason` is shared by the engine and the page. Page: Rename… (F2), Move to… and Delete (Delete key) from a context menu and keys (`file-actions.ts`, `move-dialog.tsx`, `PathNameDialog`), toasts with Undo (a delete says how many files' includes now fail), and tabs: a deleted script's workflow tabs close and a moved script's workflow tabs follow it. Oracle cases `f313-move-module`, `f313-move-config`, `f313-move-config-after`; e2e `e2e/files-manage.spec.ts`.
- State: both steps pass (`pnpm test:e2e -- --grep "F-313|F-210|F-303"`, 26 passed; `pnpm oracle` on the three cases; `pnpm test:corpus edit`).
- Decisions: [ADR 0075](../adr/0075-files-rename-move-delete.md) (amends ADRs 0055 and 0066); UX-16 and AR-21 updated. The golden `f313-move-module` omits `nextflow_schema.json` because Biome reformats the case's copy. A folder to move into must already exist (the dialog lists existing folders). The existing `MoveFile` label test now moves across folders; the rename wording has its own test.
- Blockers: none.

## 2026-11-29 · F-311 doc comments · Claude (autonomous)
- Did: doc comments end to end. `packages/lang-core/src/doc-comment.ts` parses both nf-docs styles (tags, `Inputs:` / `Outputs:` lists) and prints tag style; `renameDocEntry` and `removeDocEntry` keep tags in step in place. The Configure form gains a description field per named input and output (UX-46); `UpdateDeclaration` rewrites the comment in tag style only when the text or a row's description changes, renames or removes a tag in place on a rename or delete, and refuses `*/` and tag-like Markdown lines on the field. The details pane shows each port's description (`DeclarationDetails.ports`), with a tuple port joining its components, and `docSummary` uses the parser. Docs oracle: `pnpm oracle --nf-docs <path>` runs `nf-docs generate` on cases with `docs: {expect: ok}` (`f311-doc-described`, `f311-doc-renamed`) and compares every description; `f311-doc-lists` is the legacy list fixture. e2e `e2e/doc-comments.spec.ts`; `pnpm check`, `pnpm oracle` (384 checks) and `pnpm test:e2e -- --grep "F-311|F-303|F-206"` (25 passed) are green.
- Decisions: [ADR 0072](../adr/0072-doc-comments.md) supersedes ADR 0066's "tags kept verbatim" (`docTags` becomes `docKept` plus row descriptions) and records the rewrite rules and the docs-oracle tooling: nf-docs 0.4.0 pinned in `upstream.json` with hashed requirements for 20 entries (every hash checked by downloading the file), build-time hosts `pypi.org` and `files.pythonhosted.org`, Python 3.12 and `actions/setup-python` (pinned by SHA) in the CI `oracle` job (`.github/workflows/ci.yml`). Kept tags that belong to a record or tuple input are written with the other `@param` lines, not at the input's place. `reprintDeclaration` caps the blank lines it counts at the span and puts a new comment directly above its declaration. nf-docs quirks recorded as upstream bugs 29 and 30. The `f303-configure-all` golden's `@param left` became `@param first`, by design. Spec rows LA-50 to LA-52 and UX-46 amended; a note appended to F-316.
- State: take and emit descriptions and tag renames wait for F-316. F-312 (suggestions) builds on this branch's `doc-comment.ts` once F-319 is merged.
- Blockers: none.

## 2026-11-29 · F-320 · Claude (autonomous)
- Did: drop on a node to add a take or input. `portDropPlan` (`packages/engine/src/edit/port-drop.ts`, `EngineApi.portDropPlan`) plans, without changing anything, `UpdateDeclaration` with one appended input row for a typed process, or `AddTake` for a named workflow, then `Connect`; it refuses registry modules (pointing to Make a local copy), legacy processes, agents, pipelines, unknown output types and the source node. Page: `nodeAt` and `useDropDwell` (1000 ms) find the node a dragged output rests on, the canvas shows the offer in its tooltip, and the drop runs `canvasStore.addPortAndConnect`, one undo group labelled "Add input <name> and connect" or "Add take <name> and connect", discarded when the connect is refused. Oracle cases `f320-drop-start`, `f320-drop-input`, `f320-drop-take`; e2e `e2e/drop-add-port.spec.ts`.
- Decisions: [ADR 0077](../adr/0077-drop-to-add-port.md) (amends ADR 0043's API list; required by ADR 0071). A taken name takes a suffix (`greeting_file_2`); a node with several outputs names the port after the output, not the variable. No keyboard route in this feature, as the plan says keyboard connection stays with F-701 (ADR 0064). UX-25 and UX-51 updated. The take case lints with one "Parameter was not used" warning, recorded in its `about`. Other call sites of a workflow that gains a take stay without the argument (UX-51).
- Blockers: none.

## 2026-11-29 · F-314 · Claude (autonomous)
- Did: the remaining palette items. New commands `AddFactory`, `CreateRecord` (record or enum), `CreateFunction`, `UpdateParams`, `UpdateOutputs` and `CreateAgent`; `CreateProcess.variant` (`exec`), `AddCall.arguments` and `AddInclude` for `workflow as NAME` pipelines and `plugin/<id>` sources. `EngineApi.paletteAddPlan` builds every add in the worker (commands, label, fresh names, placement, toast text) and `includeCandidates` lists what the new Include and Include pipeline dialog offers; `addFromPalette` applies the plan as one undo group. `palette.yaml` gained `insert:` for factories and operators, `Scaffold` five new templates. Plugin functions and factories add their include; the Plugins & config scopes add an empty block and open the config tab. The first output in a blank project writes `new_output = channel.empty()` in `main:` and `publish: new_output = new_output` with the output block (LA-40).
- State: `pnpm check`, `pnpm oracle --case f314-*` (7 new cases on 26.10.7) and `pnpm test:e2e -- --grep "F-314|F-301|F-505|F-203"` (34 passed) pass. `pnpm test:corpus` not run (no corpus cache in the worktree; the parser, projection and printer are untouched).
- Decisions: [ADR 0076](../adr/0076-palette-items.md) (amends ADR 0060: Include and Include pipeline open a dialog; and ADR 0071's LA-40 note). `f314-agent` is lint clean with its run error recorded; `f314-palette-adds` has no agent, and step 6's text is unchanged. A pipeline with no params is called `NAME()`, otherwise `record(<required>: null)` or `record(<first>: <default>)`. Name clashes take `_2`. `UpdateParams` and `UpdateOutputs` take full row lists and only append until F-305. Three upstream findings recorded (numbers 31 to 33): `record()` passes lint and fails at run time, `NAME()` is a lint error for a pipeline whose params all have defaults, and empty `enum` and `def` bodies pass lint. Existing tests changed how they reach the code, not what they assert, except two: the F-301 outcome assertion gained the `summary` and `open` fields, and the F-505 plugin row test's fixture items became operators (its examples of an unaddable item), with a new test for addable function and factory rows.
- Blockers: none.
- Review fixes (2026-11-29): Include of a process, workflow or agent with inputs or takes is now called with one `null` each (a bare call was a lint error; oracle cases `f314-include-start` and `f314-include-calls`, which also cover Include pipeline of a defaulted pipeline as `record(<first>: <default>)`); `AddCall` refuses a bare call of a pipeline with params, which covers paste; confirming the Include dialog closes it first so focus returns to the palette item; `addFromPalette` waits for the view of the last revision through a store subscription (bounded at 2 s) instead of polling; Include lists nothing from scripts that include the caller; the dialog's instructions describe the list; config scopes can be added from a file or config tab; the harness reads rows with `paramRows` and `outputRows`; `freshName` is back to process and workflow only. New oracle cases `f314-plugin-factory-include` and `f314-operator-inserts`, and `clean: true` on `f314-plugin-include`.
- Step 6 is read as excluding the stub run of an Agent: it needs an agent runner plugin the oracle can't download and agents have no `stub:` section; `f314-agent` records that run error (ADR 0076).
- `e2e/plugins.spec.ts`: in the F-505 test of the nf-schema palette rows, the example of an item that can't be added yet moved from the plugin function `validateParameters` (addable since F-314) to the language operator `flatMap`, found by searching it after clearing the nf-schema search; the other assertions are unchanged. A new F-314 test there adds `samplesheetToList` from the plugin rows and checks its include and one undo.

## 2026-11-29 · F-316 workflow Configure · Claude (autonomous)
- Did: the edit popup works for named workflows. `FormAddress` (a declaration, the params or output block, an include or a statement; only declarations have forms yet) addresses forms: `EngineApi.formAt(at)`, `DeclarationFormResult.at`, `DeclarationCode.at`, `ReplaceDeclaration.at`; the popup store opens by address with the node optional, `ConfigureForm` dispatches by kind (`process-form.tsx` moved as it was, `form-fields.tsx` shared, `workflow-form.tsx`). `WorkflowForm` rows (take: name, type, description; emit: also a read-only value) apply through `UpdateDeclaration` (`update-workflow.ts`, shared parts in `update-common.ts`): removed or moved takes drop or move the argument at every call site, renamed takes rename body reads, renamed emits rename reads (`x.e`, `W().e`, `W.out.e`), removing an emit refuses when a caller reads it (or uses the result of a workflow left with none), a callee left with one emit is read directly, tags follow (`form/doc.ts`, the F-311 helpers generalised to takes and emits). `RemoveTake` and `RemoveEmit` are the form minus a row; Delete on a lone pill runs them. The details header's Edit, the context menu's Edit and the summary's "Edit workflow…" open the form; double-click and Enter still open the tab. Renaming a workflow moves `subworkflows/local/<name>/`.
- State: all three steps pass. `pnpm check`, `pnpm oracle` on `f316-start`, `f316-rename-emit`, `f316-remove-emit` and the f307 cases, `pnpm test:corpus` (17 files, every kind accepted on every pipeline, new kinds included), `pnpm test:e2e -- --grep "F-316|F-303|F-304|F-307|F-311"` (36 passed, Chromium).
- Decisions: [ADR 0078](../adr/0078-workflow-configure.md) (amends ADRs 0066, 0068, 0069); AR-21, UX-32, UX-41, UX-43 (through the address), UX-46, UX-51 and LA-12 updated. Call-site reads are rewritten in the caller's AST together with the argument changes (one reprint per item) instead of the plan's separate text edits (`outputReads` and `rewriteReads` in `call-sites.ts`). `processCalls` is `declarationCalls`. The oracle trees `f307-workflow-tabs`, `f307-add-take` and `f307-add-emit` lost the entry workflow's explicit `main:`, which the formatter drops when a caller is reprinted, so that removing the take gives `f307-workflow-tabs` byte for byte. The plan's `popupTarget(node, workflow)` kept its one argument: there is no entry-workflow target to refuse (an entry workflow is never called; the summary hides "Edit workflow…" for it). A refused take removal marks the Takes section, not a row, because the row is gone from the draft. `docs/research/upstream-bugs.md` entry 34: a typed caller reading a legacy single-emit workflow by name passes lint and fails the run.
- Blockers: none.
- Review fixes (2026-11-29): reordering takes writes `null` for an interior take a call didn't pass; Edit on an aliased call (`ALIGN as MAP`) addresses the declared name (`Callee.declared`); a workflow call's details describe its takes and emits; removing the last emit refuses on a legacy `W.out` read, and any removal on `W.out[i]`; section-level refusals mark and focus the Takes or Emits fieldset; the emit value has an accessible name; `ReplaceDeclaration` labels keep "Edit process X" / "Edit workflow X" from the text's keyword; a pass-through emit (`emit: reads`) keeps its name and reads the renamed take. Not done: one per-row checker shared by `checkForm` and `draftProblems`.

## 2026-11-29 · F-312 documentation suggestions · Claude (autonomous)
- Did: LA-54 suggestions. Four pack lints in `packages/lang-2610/src/lints/docs.ts` (`undocumented-process`, `undocumented-workflow`, `undocumented-port`, `undocumented-param`), severity suggestion, none fixable. Port suggestions only on a declaration that has a comment; registry module files are skipped (`LintContext.registry`); `undocumented-param` reads `nextflow_schema.json` through `LintContext.schema()`. Each finding carries `Diagnostic.open` (`DescribeAction`), separate from `fix`. `DiagnosticsResult.documentation` maps each finding with an action to a `DocumentationTarget` (the popup field of the first call of a typed process, found by its declared name through `Callee.declared`, else the code). The problems panel shows one action button in the fix button's place, "Describe…" or "Show in code" from the target (hidden in read-only; `aria-haspopup`, described by the row message); `problemsStore.describe` opens the tab, selects the node and calls `openPopup({…, focus})`, which the popup focuses once. e2e `e2e/doc-suggestions.spec.ts`.
- State: all steps pass: `pnpm check`, `pnpm oracle` (new lint fixtures, edited cases), `pnpm test:corpus` (431 passed) and `pnpm test:e2e -- --grep "F-312|F-309|F-405|F-203|F-311|F-301|F-201|F-206"` on Chromium.
- Decisions: [ADR 0079](../adr/0079-describe-action.md). Count-sensitive tests keep their assertions because the fixtures gained doc comments (`f309-problems{,-fixed}`, `f206-details` TRIM's `@return line`, inline texts in `suggestions.test.ts`); the one legacy process module of `f309-problems` moved down a line, so its position in `fixture.test.ts` and `e2e/problems.spec.ts` is 2:9. Port fixtures use one output (two typed outputs raise a lint warning). `undocumented-param` counts only the entry file's params block and, with no schema file, stays without an action. `takes` and `emits` are `FormSection`s, as F-316's form names them. Workflows and legacy processes open their code until F-316 and F-306; F-602 retargets the parameter action. Spec row LA-54 amended.
- Blockers: none.
- Review fixes (2026-11-29): include aliases matched by declared name, entry-file-only parameter lints, no action without a schema file, wording and `aria` on the action button, a real AddTake test, `DescribeAction.title` and `EngineApi.documentationTarget` dropped (the diagnostics result carries the targets). Visual baselines `f205-canvas` and `f206` change in CI.
- After F-316 (2026-11-29): a typed process or a named workflow gets a popup target addressed by its declaration (`FormAddress`), called or not, so `documentationTarget(d, model)` needs no projections and the page opens `openPopup({at, focus})`; take and emit rows focus `takes.<i>.description` and `emits.<i>.description`. The entry workflow and legacy processes still show in code. `Callee.declared` is main's. CI fixes: `e2e/mvp-forms.spec.ts` F-318 step 1 now asserts no errors or warnings, because "problems" are the status bar's count (UX-03) and the shared `f303-configure-start` entry workflow has no doc comment (suggestions are not problems; adding one would have touched a dozen oracle trees and goldens); `Show in problems panel` joined `READ_ONLY_ALLOWED` in `e2e/read-only.ts` (navigation only; the entry workflow's details now list a suggestion). The `details-process-trim`, `details-entry-summary` and `read-only-phone` baselines change in CI.

## 2026-11-29 · F-308 · Claude (autonomous)
- Did: operator chains. New command `InsertOperator` (AR-21) writes `E.<operator><text>` into the argument an input port reads, so an edge into a chain's receiver prepends and an edge out of an inline chain appends, and the chain stays one node; it refuses indirect edges, code-node inputs, emits and outputs fed by name, pipes, unconnected inputs and operators the edge's dataflow can't take. `paletteAddPlan` plans every operator add (request field `edge`; a plugin operator first adds its `include`), so no new `EngineApi` method. Page: operators are addable; an operator dragged over the canvas lights the edge under it (`edgeAtPoint`, `is-drop-target`) and goes into it on drop without selecting or disconnecting it; Enter or a click on an operator inserts it into the selected edge, which moved from the canvas component into the store (`selectedEdge`, `selectEdge`) and now stays selected while focus is in the palette. A drop on empty canvas, or Enter with no edge selected, toasts what to do. `canvasView` draws an expanded chain as a card with a row per step (same port ids), toggled by a disclosure button and the menu items Expand chain and Collapse chain (also read-only); `canvasStore.expandedChains` is session-only.
- Decisions: [ADR 0080](../adr/0080-operator-chains.md) (amends ADR 0064's canvas-local edge selection; removes `AddChain` from AR-21 as unneeded). UX-15, UX-28, AR-21 and IO-33 updated. The layout carry needed no hint (kind matching already keeps a chain's position; a test pins it). A chain pill is 24 px wider for its button. A chain whose first operator changes comes back collapsed. The existing tests whose example of an item that can't be added was an operator now use the `plugins` scope (`use-palette-add`, `palette-item-row`, `e2e/palette-add.spec.ts`, `e2e/plugins.spec.ts`), and the F-505 plugin row test now expects operator rows to be addable; the assertions are otherwise unchanged. Oracle cases `f308-insert-start` and `f308-insert-filter` (lint clean, stub-run); `f314-operator-inserts` already covered the palette texts.
- State: `pnpm check`, `pnpm oracle` on the three cases, `pnpm test:corpus` (the edit harness accepts `insertOperator` on every pin; no snapshot changed), `pnpm test:e2e -- --grep "F-308|F-302|F-314|F-205|F-301|F-505"` (56 passed) and a wider run of F-310, F-315, F-319, F-206, F-703, F-207, F-209, F-307 and F-320 (89 passed) are green on Chromium. Canvas visual baselines were not touched.
- Blockers: none.
- Review fixes (2026-11-29): a node and an edge are never selected together (the store clears `selectedEdge` when nodes are selected and after any operator insert); a plugin operator is refused in typed code and its toast says it has no arguments yet (oracle case `f308-plugin-operator`, docs/plugins/developing-plugins.mdx "Operators"); the unreachable parenthesising is removed; expanded chains are pruned to the projection's nodes on each load; the chain toggle skips one refit with a flag instead of a timer; `isOperatorKey` is one engine export; `NodeFacts.chain` is `"expanded" | "collapsed" | null`; ADR 0080 states when the edge selection is kept and cleared. Expanded state is not carried across a prepend.

## 2026-11-29 · F-306 legacy process Configure · Claude (autonomous)
- Did: the edit popup works for legacy processes. `LegacyProcessForm` (`packages/lang-core/src/declaration-form.ts`): name, description, `inputs` and `outputs` as qualified lines (`qualifier`, `arg`, `options` as written, `components` for a `tuple`; an output also `emit`, `optional` and `topic`), the typed form's directive rows, script, stub and `when:` kept. `read-legacy.ts` reads it (a deprecated or unknown qualifier, a closure argument and `each` over a tuple are code rows, kept as written), `write-legacy.ts` writes the changed rows as a synthetic process parsed under the file's own feature flags, and `update-legacy.ts` applies it, so no edit adds `nextflow.enable.types`. `update-declaration.ts` now only picks the kind (`update-process.ts` is the typed process, moved as it was). Calls follow the inputs (`null` for a new one); `emit:` renames follow into `P.out.x` readers and typed `r.x` readers; dropping an `emit:` a caller reads, and moving outputs under a `P.out[i]` reader, refuse. The Code tab works for legacy processes (`ReplaceDeclaration` matches inputs by the identifier a line declares, else by its shape). `popupTarget` gives a legacy call a form. Page: `legacy-process-form.tsx` and `qualifier-row.tsx`; the directives list and script and stub areas moved into `process-sections.tsx` for both forms; `draftProblems` checks emit names and repeated input names.
- Decisions: [ADR 0081](../adr/0081-legacy-process-configure.md). Migrate to typed (UX-45) moved to a new feature, **F-322** (M3, after F-306, `scope-change`), with steps that define when a migration is available and test one through oracle case `f322-migrated`; F-306 ships no Migrate action. A line that declares one identifier has a description (`@param`); tuple components' tags are kept as written. AR-21, UX-32, UX-41, UX-45, LA-10 and LA-21 updated. Upstream bug 35 recorded: a legacy input called with `null` lints clean and fails the run; the oracle case `f306-legacy-inputs` records the run error.
- State: both steps pass. `pnpm check`; `pnpm oracle --case` on the six `f306-*` cases (26.10.7, lint and run as recorded); `pnpm test:corpus` (18 files, with the new `legacy-form.corpus.ts`: every legacy process of rnaseq-nf, fetchngs, rnaseq and sarek reads into a form, an unchanged form is no edit and each line written afresh from its row parses to the same line, apart from the order of named options); `pnpm test:e2e -- --grep "F-306|F-303|F-316"` (18 passed, Chromium). The property harness gained legacy `updateDeclaration` choices, so the existing kinds are still all accepted on every corpus pin; no command kind was added, so `PRELUDE` is unchanged.
- Blockers: none.
- Review fixes (2026-11-29): tests for collapse to the call result, a sole output's rename of only `.out.x` readers, and refusing to remove the last output while a caller uses the result; an `env` line declares no name (no description, no rename tracking); the Code tab gives a new line `null` unless it sits at the same position with the same shape as the deleted one; every edit of the property-style test is accepted; oracle case `f306-legacy-qualifiers` (each, env, stdin, stdout, eval lines; lint clean, stub run ok); `f306-start` is lint clean; F-306's description and spec list lose Migrate to typed and UX-45 (F-322 has it); ADR 0081 says tuple-component tags don't follow a rename. After merging main (F-312, F-316): `pnpm check`, `pnpm test:corpus` (18 files), `pnpm oracle --case` on the seven `f306-*` cases, `pnpm smoke` and `pnpm test:e2e -- --grep "F-306|F-303|F-316|F-312"` (20 passed) pass.

## 2026-11-29 · F-324 undefined-name lint · Claude (autonomous)
- Did: the `undefined-name` code (error, LA-55, origin `lint`) and its pack rule `packages/lang-2610/src/lints/undefined.ts`, a port of nf-lang's name resolution (`VariableScopeVisitor`, `ScriptResolveVisitor`) for workflows, legacy and typed processes, agents, functions, closures, typed outputs, `output` blocks and GString interpolations, with DSL names from the catalogue. Fixtures `undefined-name/{positive,negative}` with recorded lint (`fixtures.json`), `undefined.test.ts` (11 cases, each a probe checked with `pnpm nextflow -- lint`), `packages/engine/test/corpus/undefined-names.corpus.ts` and `undefined-names-mutated.corpus.ts` (seeded renames in copies of the pins, linted by the pinned Nextflow), and a malformed corpus fixture `undefined-names.nf`. Records: F-324 and F-321's `depends_on` and note in `features.json`, ADR 0083, LA-55, upstream bugs 36 and 37.
- State: all steps pass: `pnpm check`, `pnpm oracle` (the positive fixture's recorded errors), `pnpm test:corpus undefined-names`: no pinned pipeline has an "is not defined" error and we report none (rnaseq, sarek, fetchngs, rnaseq-nf, rnaseq-nf-typed); the malformed fixtures hold 6: the 3 of `undefined-names.nf` are matched, the 3 of `typed-legacy-mixed.nf` and `typed-without-flag.nf` sit in declarations our parser keeps as unparsed text, so ours reports none of those (the test pins the gap). On the mutated pins (committed seed) lint reports 664 errors, we report all and none extra.
- Decisions: [ADR 0083](../adr/0083-undefined-name-lint.md): a pack rule, not an engine pass; what it leaves unreported (parameter defaults, uppercase variable reads, unknown classes, declarations kept as unparsed text, plugin includes) is listed there.
- Blockers: none. F-321 can start once F-306 and this merge.

## 2026-11-29 · F-305 params, output, chain and factory Configure · Claude (autonomous)
- Did: the edit popup works for the params block, the output block, operator chains and channel factories. New forms in `packages/lang-core/src/declaration-form.ts` (`ParamsForm`, `OutputsForm`, `ChainForm`, `FactoryForm`, `formName`), read by `read-blocks.ts` and `read-statement.ts` and turned into a command by `form-command.ts` (`formCommand`, `formTitle`). `UpdateParams` and `UpdateOutputs` (F-314) are now full: change, rename, reorder and remove rows keep untouched rows' bytes and comments; a param rename renames the `params.x` reads in every script (`params-reads.ts`), a removed param a script still reads is refused naming the file, and removing the last output removes the `output` block and `publish:` together. New `UpdateStatement` (`update-statement.ts`): a chain is rebuilt from its steps (an unchanged step keeps its node), a factory is parsed afresh from its arguments. `ReplaceDeclaration` takes every kind of address (params, outputs, include, records, enums, functions, agents, and the expression of a chain or factory), and `parseDeclaration`, `formatDeclaration` and `declarationText` work for the four canvas kinds (`code-text.ts`). `popupTarget` gives the four kinds a form (params and output nodes of the entry script only). Web: `params-form.tsx`, `outputs-form.tsx`, `chain-form.tsx`, `factory-form.tsx`, `closure-field.tsx` (a text area until the lazy `closure-editor.tsx` Monaco chunk loads), the store and canvas store apply a block or statement form as one command (labels "Edit params", "Edit outputs", "Edit operator chain", "Edit channel factory").
- Decisions: [ADR 0084](../adr/0084-params-outputs-chains-factories-configure.md) (`scope-change`). F-305 is split: records, functions and includes (with `UpdateInclude`, the function call-site rules and the Edit button on the file details Declarations list, FI-31) are the new **F-323** (M3, after F-305). F-319 step 6 and its tests are retargeted from a params node to a code node ("Code nodes have no Configure form yet."), as F-305 makes the params text untrue. A renamed param leaves `nextflow_schema.json` stale until F-602 (recorded in the ADR and shown as a note in the form). AR-21, UX-32, UX-41 and UX-43 updated.
- Where the plan was adapted to the merged code: F-314's `UpdateParams`/`UpdateOutputs` already existed with their own row shapes (`ParamRow`, `OutputDeclRow`), so the forms convert to them instead of the plan's `{path, form}` commands; `FormAddress`, `formAt`, `ReplaceDeclaration.at` and the address-based popup store came from F-316 and needed no work; `popupTarget(node)` takes no workflow, so a params or output node's file comes from its node key; the oracle case `f305-forms-start` has no `lib.nf` (records, functions and includes moved to F-323), and the params block needs a stub entry workflow beside it to parse alone (`Params block cannot be defined without an entry workflow`), as does the output block; a chain written with pipes has no form (its Code tab works); the output form has no Add, as the plan said; the plan's `mode` on output paths was dropped (a body that is not one `path '...'` is kept as written).
- State: both steps pass. `pnpm check`; `pnpm oracle --case` on `f305-forms-start`, `f305-forms` and `f305-output-removed` (26.10.7, lint clean for the first two; the third lints with its unused-variable warning allowed); `pnpm test:corpus` (18 files, 435 passed, including the edit harness's new `updateStatement`); `pnpm test:e2e -- --grep "F-305|F-319|F-303|F-314|F-308"` (Chromium).
- Blockers: none. Note for the shared cache: another worktree's `pnpm corpus:lint` rewrote `.cache/corpus-lint/fixtures.json` with its own fixtures (11 files), which fails `test:corpus` here with a count mismatch; this run used a private copy of the cache.
- Review fixes (2026-11-29): the chain and factory Code tab refuses text that closes the wrapper workflow and declares more (the parsed body must be the one wrapper and the expression must span the whole text); the closure field keeps its text area until Monaco exists and while it has the focus, falls back when the editor or language fails, and links its message with `aria-describedby`; operator fields are labelled per step; a Code tab edit of a chain or factory reselects the renamed node; a carry test pins the position of a chain whose first operator changes; ADR 0084 no longer claims LA-26 changed and says config files are not rewritten on a param rename (F-602 is told in its notes).

## 2026-11-29 · Session 3 pause after Phase 2 work · Claude (autonomous)
- Did: merged F-318 (#73), F-319 (#72), the factory-inputs fix (#71), F-317 (#74), F-315 (#75), F-313 (#76), F-311 (#77), F-314 (#78), F-320 (#79), F-316 (#80), F-312 (#81), F-308 (#82), F-306 (#83), F-324 (#84) and F-305 (#85). 66 of 84 features pass.
- State: paused at the maintainer's request. No open PRs, no worktrees. Plans are settled for F-321 and F-322. F-323's scope is in ADR 0084 and the F-305/F-306/F-316 plan.
- Next: F-323, F-322 and F-321, which close Phase 2. Then F-406, F-504, F-506 and F-407, then M6 and M7.
- Decisions: ADRs 0070 to 0084 (one per PR; see each). New features F-321 to F-324 (`scope-change`). Upstream bugs 28 to 37.
- Blockers: none. Open maintainer issues #6 and #7 are unchanged.

## 2026-12-03 · F-321 draft lints in the Code tab · Claude (autonomous)
- Did: the edit popup's Code tab checks the unapplied draft against the project before Apply. Engine: `ProjectModel.fork()` (with `FileTree.files()`), `draftLints` in `packages/engine/src/diagnostics/draft.ts` (the project with the declaration's span replaced through `ReplaceDeclaration`, diagnosed with the pack's lints; problems inside the draft, and new problems on the declaration's call sites, with a rename read back to the old name so existing problems are not blamed on the draft), and `EngineApi.draftDiagnostics`. Web: the popup store asks after a valid touched check, keeps one request in flight and drops stale results; the Code tab shows inline markers (a second marker owner) and one problem line, including "Apply would refuse this: …". Apply still applies as written (ADR 0069).
- Where the plan was adapted: its task 2 (an unknown-name pass) was not needed, as F-324's `undefined-name` lint supplies it; F-305 generalised `FormAddress`, so the what-if works for every form kind, with call sites for declarations only; the span after the edit comes from the replace patch.
- Decisions: [ADR 0082](../adr/0082-draft-lints.md) (amends ADR 0043's engine API list).
- State: all three steps pass. `pnpm check`; `pnpm test:e2e -- --grep "F-321|F-304|F-113"` (Chromium). No new Nextflow cases. `pnpm bench` not run (QA-04 is reported, not gated).
- Review fixes: swapped rename normalisation (pre-existing call problems were blamed on a rename), a stale-result test that could not fail, one request in flight, the refusal shown, and marker and cast simplifications.
- Blockers: none.

## 2026-12-03 · F-322 Migrate to typed · Claude (autonomous)
- Did: a legacy process's popup offers "Migrate to typed" when a migration is available. Engine: `form/migrate.ts` (the availability rule and its reasons, the typed text), `MigrateProcess` (`commands/migrate-process.ts`: input and output sections edited in place, the types flag added in the same patch unless the file has one, callers' reads rewritten) and `EngineApi.migrationPreview`. Web: a dialog with the legacy and typed text as a lazy Monaco diff, the user picks the input types, Confirm applies one undo step; the button is hidden in read-only mode and while the draft has unapplied edits.
- Output mapping: a sole `emit:` output keeps its name (`a = file('a.txt')`), so legacy `.out.a` still runs and typed `x.a` reads become `x`; two or more become one `record(...)`, read as `x.map { r -> r.a }`; a glob `path` output, and any whole use of a several-output result, block the migration (`output-glob`, `whole-read`).
- Decisions: [ADR 0086](../adr/0086-migrate-to-typed.md) (amends ADRs 0043 and 0081). LA-14 settled: legacy callers are offered the migration (oracle cases `f322-legacy-callers-migrated`, `f322-sole-legacy-callers-migrated`).
- State: all three steps pass. `pnpm check`; `pnpm oracle` on the four f322 cases (26.10.7, lint clean, `run -stub`); `pnpm test:e2e -- --grep "F-322|F-306"` (Chromium).
- Review fixes: a sole named output broke legacy callers at run time (lint was clean), whole uses of a several-output result migrated to broken code, glob outputs, a duplicate flag, the harness carve-out narrowed, more block-reason tests, simplifications.
- Upstream: bug 38 (lint rejects a typed caller reading a legacy sole output that runs). Review round 2: a destructured `(u, v) = P(...)` result now blocks the migration; oracle cases `f322-sole-typed-caller` and `-migrated`.
- Blockers: none.

## 2026-12-03 · F-323 records, functions and includes forms · Claude (autonomous)
- Did: records, functions and includes get Configure forms, opened from an Edit button on their rows of the file details Declarations list (FI-31; not rendered in read-only mode). Forms `RecordForm`, `FunctionForm`, `IncludeForm` in lang-core; `UpdateDeclaration` handles records and functions (a parameter change updates call sites as for a process: reorder, drop, append `null`; refused for overloaded or recursive functions and calls with a trailing closure; `def` and legacy-typed parameters with defaults stay code rows); new `UpdateInclude {path, index, form}` (AR-21, `EDIT_COMMAND_KINDS`): an alias change renames the uses in the file (scope-aware: shadowing parameters and locals are left alone), a changed source must resolve and declare every entry, and a used entry, the last entry, a record or enum alias, a missing `params`/`workflow` alias, an unresolvable source and a registry or plugin source's read-only parts are refused. The Code tab works for all three. Web: `record-form.tsx`, `function-form.tsx`, `include-form.tsx`; one `declarationNoun` helper for labels.
- Where the plan was adapted: the oracle tree puts the include in `lib/report.nf`, as a file with a workflow has no Declarations list; a function edit reprints legacy parameters as `nextflow lint -format` does (`def a` → `a`, `String b` → `b: String`); a plugin source's entries are refused as one problem.
- Decisions: [ADR 0085](../adr/0085-record-function-include-configure.md) (amends ADR 0084): only a registry source's source field is read-only (a plugin's entries too); no Edit buttons on params and output rows or overloaded functions; doc comments kept as written; removing the last include entry refused. A record field rename doesn't rewrite `x.field` reads, and lint catches a break only on values typed with the record (oracle case `f323-record-read-broken`).
- State: all four steps pass. `pnpm check`; `pnpm oracle` on `f323-forms-start`, `f323-forms`, `f323-record-read-broken` (26.10.7); `pnpm test:corpus` (20 files, 440 tests); `pnpm test:e2e -- --grep "F-323|F-305|F-304|F-316|F-605|F-303"` (Chromium).
- Review fixes: an alias rename renamed shadowing parameters; an unresolved unchanged source accepted entry changes; the UI worked out plugin read-only from text (now an engine flag); label wording in one helper.
- Blockers: none.

## 2026-12-04 · Session 4: Phase 2 done · Claude (autonomous)
- Did: merged F-321 (#86), F-322 (#87) and F-323 (#88), built in parallel worktrees. Phase 2 is complete. 69 of 84 features pass.
- Decisions: ADR 0082 (draft lints), ADR 0085 (records, functions and includes forms), ADR 0086 (Migrate to typed). Upstream bug 38 (lint rejects a typed caller reading a legacy sole output, which runs).
- Next: Phase 3: F-406, F-504, F-506 and F-407. Then M6, the design pass and M7.
- Blockers: none. Open maintainer issues #6 and #7 are unchanged.

## 2026-12-04 · F-406 backup zip of all projects · Claude (autonomous)
- Did: "Export all projects" in the project switcher writes `nf-builder-backup-YYYY-MM-DD.zip`: a versioned manifest (`nf-builder-backup.json`) and one folder per project laid out as the single export (ADR 0062), layout and `ProjectMeta.source` included. The Import route's zip picker recognises a backup and restores every project as a new project (new ids, timestamps kept) with a report. Sources: `backup/format.ts`, `zipBackup`, `readBackup`; web: bulk `readAllProjects`/`createProjects`, `exportAll`, `restoreBackup`, `ExportAllDialog`.
- Where the plan was adapted: the header's Import already opened the Import route (ADR 0071), so no header change; `ProjectSource` moved into `@nf-builder/sources` with no `BackupSource` type; a project named `__proto__` now exports to `__proto__-project` (found by the fuzz test; single exports too).
- Decisions: [ADR 0087](../adr/0087-backup-all-projects.md): backup format v1 (a new exported format); Export all in the switcher (amends ADR 0045), refused on a flush failure, hidden in read-only; dated file name; restore always adds; IO-12 limits unchanged with a warning; over-1-MB files skipped and listed. Spec IO-04, UX-60, UX-62 amended.
- State: step 1 passes. `pnpm check`; `pnpm test:e2e -- --grep "F-403|F-404|F-406|F-703"` (Chromium); `pnpm smoke` 19 s; `pnpm check:budget` 149.9 kB of 450 kB.
- Review fixes: an oversized manifest staged as a project zip (now `damaged-backup`); limits in copy from `IMPORT_LIMITS`; doubled error text; a toast duplicating the report; small simplifications.
- Blockers: none.

## 2026-12-04 · F-504 insert a registry module · Claude (autonomous)
- Did: palette registry rows are focusable, draggable buttons with descriptions (QA-11); click, Enter or drop inserts the module. New engine command `insertRegistryModule` (AR-21, `EDIT_COMMAND_KINDS`) planned by `EngineApi.registryInsertPlan` with the bundle the page fetched (`RegistryClient.bundle`, snapshot only): writes `modules/<ns>/<name>/` and each pinned require under its `modules/`, adds the include and the call, reuses a present folder (an included module called again gets an alias include). Registry subworkflows are registry folders.
- Where the plan was adapted: a researcher reproduced Nextflow's `ModuleChecksum.computeDirectory`, so `.module-info` is written after all (no date line; `nextflow module list` reports OK) and each bundle's top-level `tests/**` and `modules/**` are dropped, as `nextflow module install` does; a synchronous SHA-256 lives in the engine (known-answer tests against `node:crypto`). `biome.json` ignores the vendored parts of the `f504-*` oracle trees.
- Decisions: [ADR 0088](../adr/0088-insert-registry-module.md) (amends ADR 0009's spike result, ADRs 0055 and 0063); spec IO-32 amended; F-302 joins F-504's `depends_on` (`scope-change`). The F-102 fixture's `.module-info` matches its original release, not its edited files.
- State: both steps pass. `pnpm check`; `pnpm test:corpus` (the command is accepted on every pin with no prelude); `pnpm oracle` (`f504-insert-fastqc`, `f504-insert-twice`, `f504-insert-subworkflow` lint clean; the two connected cases' stub runs fail on tuple arity, recorded `expect: error`); `pnpm test:e2e -- --grep "F-504|F-301|F-503|F-502|F-204|F-210|F-405"`; rnaseq's summary lists 18 registry entries instead of 9.
- Review fixes: aliased toast wording; require names validated in the engine; collision-free description ids; shared refusal messages; prefix scan in one place.
## 2026-12-04 · F-407 binary files in projects · Claude (autonomous)
- Did: IndexedDB schema v2 (file records hold `text` or `bytes`; v1 migrates in place after a check; an older build is told to reload; a blocked upgrade waits and says "Close other nf-builder tabs to finish updating."). The engine keeps binary files unparsed in the model (Files view, folder move and delete, undo); `readBytes` for export; text commands refuse them. Zip and GitHub imports keep binary files up to 10 MB each; export and backups (F-406) write them byte for byte. Binary rows show "Binary" and the size; opening one raises a notice, no tab. Adds to an open project (UX-16) still skip binaries.
- Where the plan was adapted: `stageZip`/`selectFiles`/`summarise` take `{binaries: false}` for adds; `ImportedProject.skipped` removed; results reaching the page carry `binary: true`, never bytes; the over-limit label is neutral ("Larger than the size limits, too big to keep").
- Decisions: [ADR 0089](../adr/0089-binary-files-in-projects.md) (amends ADRs 0043, 0045, 0053, 0057, 0059, 0062): schema v2 (a persisted format), exported zips and backups carry binaries, 10 MB per binary file, notice as a toast. Spec IO-12, IO-20, FI-32 amended. Tests that asserted binaries are skipped changed with the requirement (listed in PR #90).
- State: all four steps pass. `pnpm check`; `pnpm test:corpus`; `pnpm test:e2e -- --grep "F-403|F-404|F-406|F-407|F-605|F-401|F-210|F-319"`; `pnpm smoke` 20 s; `pnpm check:budget` 148.8 kB.
- Review fixes: `openPath` read the bytes to detect a binary file (now the file summary's flag, no bytes to the page); the blocked-upgrade message wasn't wired; a Markdown-link e2e check proved nothing; fixtures for impossible states.
- Blockers: none.

## 2026-12-04 · F-506 registry module details and Make local copy · Claude (autonomous)
- Did: the details pane and the summary's registry rows show a registry module's version (from its `.module-info` checksum against a fresh install of the snapshot's release, else "Unknown version"), "Modified locally", "Update available" and the upstream link (`https://registry.nextflow.io/modules/<name>@<version>`). Registry folders are read-only: an engine guard refuses writes inside them (`registry-read-only`), Edit and Code are disabled on registry calls, file tabs and the Code pane show the reason, Add files skips them. New command `makeLocalCopy` (AR-21) moves a folder to `modules/local/` or `subworkflows/local/`, drops its top `.module-info`, keeps nested requires and rewrites every include, one undo step; refused for nested requires and modules another registry folder includes.
- Where the plan was adapted: `applyCommand` takes `{registryReadOnly: false}` for the corpus writer tests over nf-core module text; the Make local copy refusal for modules a registry subworkflow includes (found in review: 14 corpus refusals on fetchngs and rnaseq) is decided up front and shown on the disabled button.
- Decisions: [ADR 0091](../adr/0091-registry-details-read-only.md) (amends ADRs 0043, 0055, 0075): status rule, upstream link (verified live), engine guard, copy targets; the Update action is split into F-507 (`scope-change`). Spec FI-22, UX-31, UX-32 amended.
- State: both steps pass. `pnpm check`; `pnpm test:corpus`; `pnpm oracle` on `f506-local-copy`, `f506-local-copy-subworkflow` (lint and run clean; the first's run expects the F-504 tuple-arity error); `pnpm test:e2e -- --grep "F-506|F-504|F-206|F-210|F-313|F-703|F-407"`; `pnpm smoke` 15 s; `pnpm check:budget` 155 kB.
- Review fixes: the ADR claimed an Add files guard that didn't exist (now built); Make local copy blocked by a registry includer; nested requires claimed updates; one outermost-folder helper and one cache.
- Blockers: none.

## 2026-12-04 · Session 5: Phase 3 done · Claude (autonomous)
- Merged: F-406 (#89, ADR 0087), F-504 (#92, ADR 0088), F-407 (#90, ADR 0089), F-506 (#95, ADR 0091), plus #91 (DOMPurify 3.5.1 for GHSA-hrxw-jjj6-2g2j, and a fix for a race in the F-305 popup e2e), #93 (CI sharding, ADR 0090) and #94 (the canvas could stay "loading" when a later render cancelled React Flow's queued fit; seen as a Firefox F-207 smoke failure).
- Decisions:
  - [ADR 0090](../adr/0090-shard-slow-ci-jobs.md): Chromium e2e, corpus parse and the oracle each run in 4 shards (`--shard i/n`); corpus-lint cached by its inputs. A PR's CI went from about 15 to about 5 minutes.
  - `pnpm.overrides` lifts Monaco's pinned `dompurify` to 3.5.1; remove it when Monaco ships 3.5.0 or later.
  - F-504: a researcher reproduced Nextflow's `.module-info` checksum, so it is written on insert and install exclusions apply (ADR 0088).
  - F-506: the Update action is split into F-507 (`scope-change`, ADR 0091).
- State: 73 of 85 features pass. Left: F-507 (M5), M6 (F-602, F-603, F-604, F-606, F-607), M7 (F-701, F-702, F-704, F-705); M8 (F-211, F-402) deferred (ADR 0030).
- Blockers: none. A stray `/scratch.html` left by a researcher at the filesystem root of this cloud container could not be removed by the agent (safety check); it is outside the repository.

## 2026-12-04 · F-507 update a registry module · Claude (autonomous)
- Did: new engine command `updateRegistryModule {folder, bundle}` (AR-21) replaces a tracked, unmodified, top-level registry folder with a fresh install of the snapshot's latest release (`installFilesAt`, shared with insert): files in both releases edited, old-only files and dropped requires deleted, new ones created, `.module-info` rewritten; nothing outside the folder changes; one undo step. The registry guard exempts only the update's own folder. `RegistryStatus` gains `updateBlock` and `canUpdate`; the details pane shows "Update to <version>" only when it applies (never in read-only) and otherwise a note saying why.
- Where the plan was adapted: the feature note's `bundlePatches` didn't exist; `collectBundle` and `addModuleInfos` became `installFilesAt`. The e2e starts from a stored oracle tree, so no second release in the snapshot fixture.
- Decisions: [ADR 0094](../adr/0094-update-registry-module.md): refusals (untracked, modified, nested, same release, other module, binary clash, a dropped included name); port changes left to diagnostics; no Update button rather than a disabled one; an older nf-core/fastqc release (`0.0.0-ce17375`) committed as a fixture with its provenance. Spec UX-32 and IO-32 amended.
- State: both steps pass. `pnpm check`; `pnpm test:corpus edit`; `pnpm oracle --case f507-older-fastqc --case f504-insert-fastqc`; `pnpm test:e2e -- --grep "F-507|F-506|F-504"`; `pnpm check:budget` 155.9 kB.
- Blockers: none.

## 2026-12-04 · F-604 meta.yml editor and Update from process · Claude (autonomous)
- Did: `meta.yml` files open in Form, Split and Code. The form edits name, description, keywords, authors, maintainers, tools, and each port's type, description and pattern (`setModuleSpecField`). "Update from process" (`updateModuleSpec`) regenerates `input`, `output` and `topics` from the sibling `main.nf` with an engine port of `nextflow module spec` (legacy, typed and workflow modules) and shows a Monaco YAML diff to confirm; one undo step. `meta.yml` diagnostics: YAML errors, count mismatches and placeholders in `ModuleValidator`'s wording. The oracle gains a `moduleSpec` check that compares with real `nextflow module spec -dry-run` output.
- Where the plan was adapted: output naming follows the real tool (a variable argument before `emit:`; topics never use emit names); literal `val` types; the Migrate diff became `code/text-diff.tsx`. The step-1 e2e checks the diff shows `name: fastq` and, after scrolling the changed side, `name: args` with an insert decoration, then the confirmed bytes.
- Decisions: [ADR 0093](../adr/0093-meta-yml-editor.md): `yaml` 2.9.1 becomes an engine runtime dependency; only the three port sections are rewritten; name-then-position matching (fixes upstream bug 43); parity with bug 42, not 44; no strict schema validation; amends ADRs 0043 and 0059. Spec FI-20 and FI-21 amended. Upstream bugs 41 to 44 recorded.
- State: step passes. `pnpm check`; `pnpm test:corpus`; `pnpm oracle` on the f604 cases and `f506-local-copy`; `pnpm test:e2e -- --grep "F-604|F-322|F-306|F-605|F-601"`; `pnpm check:budget` 156.0 kB (the engine declares `sideEffects: false`, so `yaml` stays in the worker).
- Review fixes: `yaml` had leaked into the initial bundle; Update dropped entry keys such as `ontologies`; the derivation fixtures became oracle cases `f604-fx-*`; one shared `LoadBoundary`; refusal codes no longer chosen by message text.
- Blockers: none.

## 2026-12-04 · F-602 nextflow_schema.json builder · Claude (autonomous)
- Did: the root `nextflow_schema.json` opens in a schema tab (Form, Split, Code): groups and ungrouped params with every FI-10 field, add, remove and rename of params and groups, native drag and keyboard moves, offers for params-block params missing from the schema. One command, `updateSchema`, splices only changed entries and creates a missing file. Validation against JSON Schema 2020-12 with a validator precompiled by Ajv standalone code (`pnpm gen:schema-validator`), plus default, enum, pattern, group and draft checks. Sync with the entry script's typed params block (`schema-missing-param`, `schema-extra-param`, `schema-param-type`, `schema-param-default`, each with a fix). A param rename follows into the schema and config reads.
- Where the plan was adapted: Ajv's standalone output has one CommonJS `require`, rewritten to an ESM import by the generator; the blank template's empty `allOf` is not reported; a researcher corrected the type table (Float accepts `integer`, Path needs a path format, Duration/MemoryUnit/VersionNumber are strings). F-305's step-1 e2e now expects exactly the two `schema-missing-param` warnings of its start tree.
- Decisions: [ADR 0092](../adr/0092-schema-builder.md): `ajv` 8.20.0 (a new dependency, build-time compile), draft 2020-12 confirmed, write style, the type table, renames follow (amends ADR 0084), `undocumented-param` targets the builder (amends ADR 0079), JSON Schema identifiers listed as never fetched. Spec FI-10 to FI-12, UX-27, UX-41, LA-54, AR-21 amended. Upstream bugs 39 (Map params unconverted) and 40 (Set default lint).
- State: both steps pass. `pnpm check`; `pnpm test:corpus`; `pnpm oracle` on the f602 and f305 cases; full Chromium e2e; `pnpm smoke`; `pnpm check:budget` 157.4 kB; `pnpm check:hosts`.
- Review fixes: the validator had leaked into the initial bundle (fixed by the engine's `sideEffects: false` from F-604); Create could overwrite an existing schema from a stale target; CRLF and tab indentation are kept; a `__proto__` key in `jsonValueOf` (found by the round-trip property); unused JSON edit helpers removed.
- Blockers: none.

## 2026-12-04 · F-606 docs publishing · Claude (autonomous)
- Did: a docs publishing pack tree (`packages/lang-2610/docs-publishing/`: `docs/usage.md`, `docs/output.md`, `.github/workflows/docs.yml`, a README section with the Settings → Pages line) bundled into `templates.json`. New projects get it when Publish docs is on (default), `@blank` included. New command `addDocsPublishing` (AR-21) behind "Add docs publishing…" in the project menu: writes only missing files, appends the README section if the setup line is absent, one undo step. `pnpm docs:workflow` and the CI job `docs-workflow` run `docs.yml`'s steps on each template and check `./index.html` in the uploaded Pages artifact from a second job. The oracle runs nf-docs on the hello-world and samplesheet-multiqc templates.
- Where the plan was adapted: `docs.yml` permissions are per job (`contents: read` at the top); `scripts/docs-workflow.ts` imports lang-core by relative path; its setup-java check accepts Java 17 or newer for local runs; e2e helpers create projects with Publish docs off so other tests keep their file sets.
- Decisions: [ADR 0095](../adr/0095-docs-publishing.md): pack tree with tests tying pins to `upstream.json` and the repo's action SHAs; default-branch `if` rather than `branches: [main]`; no Nextflow in `docs.yml`; `astral-sh/setup-uv` v10.4.2 added (workflow edit to `ci.yml`); Add docs publishing for any open project, never overwriting (spec AR-21 amended); floating nf-docs dependencies, unpublished docs stubs and the site title recorded as limits. Spec FI-41 and FI-43 amended. Upstream bug 48 (nf-docs drops `Path?` record components and `Bag<Path>` inputs).
- State: all three steps pass locally; the CI step is proven by the PR's `docs-workflow` job. `pnpm check`; `pnpm test:e2e -- --grep "F-606|F-203|F-401|F-403|@smoke"` and the full Chromium suite; `pnpm oracle` on both templates with `--nf-docs`; `pnpm docs:workflow --template hello-world`; `pnpm check:hosts`; `pnpm check:budget` 158.0 kB.
- Blockers: none.

## 2026-12-04 · F-603 samplesheet schema in row mode · Claude (autonomous)
- Did: samplesheet schemas (`assets/schema_input.json` and any path a schema entry names) open in the schema builder in row mode: one Columns card with add, remove, move and drag; column fields type, description, pattern, format, enum, default, required, "File must exist" and "Error message". New command `updateSamplesheetSchema` (AR-21). A params-block `Channel<R>` param whose entry names a samplesheet schema links record `R` to it: missing, extra, mistyped and differently required columns are diagnostics with fixes on the schema or the record. The Samplesheet to MultiQC template gains its samplesheet schema.
- Where the plan was adapted: one shared props writer instead of separate helpers; record fixes are plain text edits (no record printer in the diagnoser); F-602's `schema-param-type` fix is withheld for Channel params; the rows editor reuses the params editor through a synthetic group, so no separate column move helper.
- Decisions: [ADR 0096](../adr/0096-samplesheet-schema.md) (amends ADRs 0043, 0047, 0092): link rule, severities and fix directions, compared types, Channel params agree with `file-path`, template change, `biome.json` ignores the f603 oracle JSON. Spec FI-13 and AR-21 amended. Upstream bugs 45 (Duration and MemoryUnit fields from a samplesheet), 46 (`List<String>` split into characters) and 47 (Typed parameters doc gap).
- State: step passes. `pnpm check`; `pnpm test:corpus`; `pnpm oracle` on `template-samplesheet-multiqc`, `f603-column-added`, `f603-empty-required-cell`; `pnpm test:e2e -- --grep "F-603|F-602|@smoke"`; `pnpm check:budget` 157.7 kB.
- Blockers: none.

## 2026-12-04 · F-607 metro map · Claude (autonomous)
- Did: `assets/metro_map.mmd` is generated from the entry workflow (stations, one-level subworkflow sections, automatic lines, a fixed eight-colour palette) with a hashed marker line. It is regenerated in the same undo step after edits until hand-edited; then `metro-out-of-date` offers Regenerate with a diff. New commands `addMetroMap` (also sets `manifest.diagram` and embeds the SVG in the README) and `regenerateMetroMap`; "Generate metro map" in the New project dialog and "Add metro map…" in the project menu. The SVG is rendered in a lazy worker with Pyodide 314.0.8 and nf-metro 2.1.0, served from the site (pinned by SHA-256, fetched at build time, cached in CI), written to `docs/images/metro_map.svg` and shown in the details pane and the README preview (project SVGs through revoked `blob:` URLs). The oracle renders the metro fixtures with the nf-metro CLI and compares SVG goldens. Spike S5 is retired.
- Where the plan was adapted: one e2e test covers step 1, FI-54 and FI-55 (each render boots Pyodide); the harness deletes an existing map before `addMetroMap` (corpus pipelines ship one); `biome.json` ignores the SVG goldens.
- Decisions: [ADR 0097](../adr/0097-metro-map.md) (amends ADRs 0024, 0043, 0059): graph and line rules, marker formats, Pyodide and five wheels as a runtime dependency served from our origin (build-time hosts `cdn.jsdelivr.net`, `files.pythonhosted.org`), `actions/cache` and an nf-metro step in CI (workflow edits), no CSP change, the blank template's expected nf-metro error, spike S5 removed. Spec FI-30, FI-50 to FI-52, FI-54, UX-60, AR-21 amended; licences added. Not numbered as bugs: `nf-metro validate` needs PyAV; nf-docs 0.4.0 ignores `manifest.diagram`.
- State: all four steps pass. `pnpm check`; `pnpm test:corpus`; `pnpm oracle` metro check on five fixtures; `pnpm test:e2e -- --grep "F-607|F-606|F-203|F-605|@smoke"`; `pnpm smoke` 15.9 s cold, 14.7 s warm; `pnpm check:budget` 161.0 kB; `pnpm check:hosts`; `pnpm check:site`. Deployed site +17.2 MB.
- Blockers: none.

## 2026-12-04 · Session 6: Phase 4 done · Claude (autonomous)
- Merged: F-507 (#96, ADR 0094), F-604 (#97, ADR 0093), F-602 (#98, ADR 0092), F-606 (#99, ADR 0095), F-603 (#100, ADR 0096), F-607 (#101, ADR 0097). Up to three features ran in parallel worktrees.
- Decisions:
  - New runtime dependencies: `ajv` 8.20.0 (build-time compiled validator), `yaml` 2.9.1 (engine worker), Pyodide 314.0.8 with the nf-metro 2.1.0 wheels (served from the site, about 17.2 MB, loaded only for projects with a map).
  - `@nf-builder/engine` declares `sideEffects: false`, which keeps `yaml` and the validator out of the initial bundle (161 kB of 450 kB).
  - Workflow edits: CI jobs `docs-workflow` and `docs-workflow-artifact` (F-606), an nf-metro step in the oracle job and a runtime cache in every building job (F-607); new action `astral-sh/setup-uv` in CI and the generated `docs.yml`.
  - Spike S5 retired; its checks live in `e2e/metro-map.spec.ts`.
  - Upstream bugs 39 to 48 recorded.
- State: 79 of 85 features pass. Left: M7 (F-701, F-702, F-704, F-705); M8 (F-211, F-402) deferred (ADR 0030).
- Blockers: none.

## 2026-12-05 · F-706 design pass foundations · Claude (autonomous)
- Did: the design tokens (`apps/web/src/tokens.css`, light, dark and `prefers-color-scheme`) replace the old token block, with aliases for `--color-*`, `--color-header*` and `--tone-*` until F-708 and F-709; every stylesheet reads tokens only (`design-tokens.test.ts` fails on literal colours, `var()` fallbacks and undefined names). Light and dark themes follow the system; a header radio group (Light, Dark, System) overrides it, stored as `nf-builder:theme`. Inter and JetBrains Mono variable Latin `woff2` vendored in `apps/web/src/fonts/` (48 256 and 40 404 bytes, OFL, provenance in `SOURCE.md`). Monaco uses two Shiki themes built from the code tokens and switches live; React Flow reads `--xy-*` from tokens with `forceColorMode` from the resolved theme. axe colour-contrast passes on welcome and the builder in both themes.
- Where the plan was adapted: React Flow 13 has `forceColorMode`, not `colorMode`; `readCodeTokens` resolves computed `rgb()` to hex because the build minifies colours; the theme store is eager (no bootstrap module); `--surface-2` added to the code theme for the current-line highlight; one axe violation (React Flow attribution link) fixed with `--text-muted`; the F-208 visual helper now waits for Monaco's overlay scrollbar to fade (the source of an unstable baseline).
- Decisions: [ADR 0099](../adr/0099-axe-devdependency.md): `@axe-core/playwright` 4.14.1 devDependency. `<meta name="color-scheme" content="light dark">`; a stored choice that differs from the system can flash the system background for one frame before the entry module runs (no inline script, QA-30); focus outlines are teal through the aliases until F-708/F-709; no cross-tab sync of the theme. Spec UX-01 and QA-13 amended. Five e2e colour assertions read the expected colour from the token rather than a hard-coded rgb.
- State: all four steps pass. `pnpm check`; `pnpm test:e2e -- --grep "F-706|F-201|F-703|F-208|F-205|F-304|@smoke"`; `pnpm smoke` 13.9 s; `pnpm check:budget` 161.9 kB; `pnpm check:hosts`; `pnpm check:site`. 31 visual baselines replaced from CI.
- Blockers: none.

## 2026-12-05 · F-708 restyle the shell and canvas · Claude (autonomous)
- Did: nodes show the kind icon and word in a kind-coloured header strip (engine canvas view gains `kindWord`, `note` and each port's `dataflow`, AR-31); value and plain handles are diamonds, queue handles round; edges in the design's widths and colours with a new `--edge-unknown`; a horizontal canvas toolbar bottom left with a zoom level; breadcrumb and plugin strip as floating cards; light header with the Nextflow mark (`--brand`) beside "nf-builder" and a Read-only badge in read-only; columns, tabs, status bar, palette (counts), Files tree (16 px indent), details pane and problems panel restyled. The `--tone-*` aliases are gone; palette and canvas read `--kind-*` through `.kind-*` scopes.
- Where the plan was adapted: the breadcrumb and plugin strip sit in one click-through overlay so a wrapped breadcrumb never overlaps the strip; `ZoomLevel` reads `useViewportStore` (React Flow 13.0.2 has no `useStore`); the read-only project list drops from the full header width so it fits at 390 px; clicks and drops on empty canvas in e2e moved to the pane's top-right, which the overlay doesn't cover.
- Decisions: [ADR 0101](../adr/0101-canvas-anatomy.md): kind strip and kind words, new kind colours, handle shapes, kept node metrics, `--edge-unknown`, 2.5 px selected edges, the Nextflow mark, design states left out (noted on F-709). Spec UX-01, UX-04, UX-21, UX-22 and QA-12 amended; licences row for the mark.
- State: all three steps pass. `pnpm check`; `pnpm test:corpus projection` and `legacy-import`; `pnpm test:e2e` on the plan's greps, `F-708` and `@smoke` (256 passed); `pnpm smoke` 19 s. Visual baselines replaced from CI over two runs (tests with several screenshots stop at the first mismatch), including light and dark Builder baselines.
- Review fixes: the details Copy and Delete buttons had lost their styling; the diamond-handle check now asserts a rotation on value and plain handles; a test ID corrected to F-708 UX-01; duplicate read-only header rules merged.

## 2026-12-05 · F-707 shared controls · Claude (autonomous)
- Did: `apps/web/src/ui/` gains `Select` (ARIA 1.2 select-only combobox, list in the top layer through the Popover API, rendered in place so it works inside modal dialogs), `Listbox`, `Combobox` (editable, list autocomplete), `Segmented`, `IconButton` (name plus tooltip, tooltips can open below) and `FormRow`, all without a dependency. Every native `<select>` moved to `Select` (a unit test forbids new ones); the Include dialog uses `Listbox`; the directive picker is a `Combobox`; view mode, value mode, the theme control and the sidebar switch are `Segmented` (the sidebar keeps tab semantics); icon-only buttons use `IconButton`.
- Where the plan was adapted: the value-mode field always shows a segmented group, so two-mode fields show Text and Expression; old CSS for the replaced controls removed; the config keyboard test opens the boolean Select with ArrowDown before choosing (APG), asserting the same value; the registry refresh tooltip test moved to jsdom to read the tooltip instead of `title`.
- Decisions: [ADR 0100](../adr/0100-shared-controls.md): sidebar keeps tab semantics; Combobox only for the directive picker; `Listbox` as a sixth control; value-mode groups are not kind controls (F-303 step 4 excludes `[data-field$=".mode"]`). F-303 step 4's popup test counted before the form rendered; it now waits for the form.
- State: all three steps pass. `pnpm check`; `pnpm test:e2e` on each task's greps and `F-707`; `pnpm smoke` 18.4 s; `pnpm check:budget` 164.8 kB; `pnpm check:hosts`. Visual baselines replaced from CI over two runs.
- Blockers: none.

## 2026-12-05 · F-709 restyle forms, dialogs and overlays · Claude (autonomous)
- Did: removed the `--color-*` and `--color-header*` aliases (stylesheets read the design tokens; focus reads `--focus`; z-indexes on `--z-*`); `ui/base.css` (links, text fields, `accent-color`), `ui/button.css` (`.btn` variants), `ui/dialog.css` (frame and full-bleed footer) and `ui/state.tsx` (`EmptyState`, `LoadingState`, `ErrorState`); every button has a class and every dialog the `dialog` frame, with unit guards; toasts, tooltips and context menus restyled; welcome, New project, edit popup, schema, meta.yml and config forms restyled; editors at 12.5/20 px with token suggest and hover widgets; one fit setting with room for the breadcrumb, plugin strip and toolbar.
- Where the plan was adapted: own classes rather than `btn` on tabs, segments, status-bar items and breadcrumb links; text Remove and Move buttons stay text (`btn-ghost btn-sm`); the details "Nothing selected" placeholder stays plain text; migrate and metro diff panes taller so the 20 px line height keeps their content in view; the details Edit and Code icon buttons left out (D7).
- Decisions: [ADR 0102](../adr/0102-forms-dialogs-overlays.md): classes not components for buttons; CSS-only dialog frame without a header close or footer hint; popup restyled without the design's badge, path, Docs tab and footer hint; shared fit padding; design behaviour left out.
- State: all three steps pass. `pnpm check`; `pnpm build` with `BASE_PATH=/nf-builder/`, `pnpm check:budget` 166.0 kB, `pnpm check:hosts`; `pnpm test:e2e -- --grep F-709` (24 passed) and each task's greps. Visual baselines come from CI.
- Review fixes: the fit's side padding was 0.1 px (a bare number is pixels in React Flow's per-side form), which broke F-208 UX-27 in Split; now 10%. Canvas notices sit below the breadcrumb; base-layer states under `:where()`; toast action in the accent colour; port form primary last; disabled popup Add looks disabled.
- Blockers: none.

## 2026-12-05 · Redesign follow-up scope (F-710 to F-718) · Claude (autonomous)
- Did: turned `docs/design/audit.md` into features: F-710 (the audit's bugs), F-711 edit popup, F-712 dialogs and New project, F-713 builder shell, canvas and details, F-714 welcome and states, F-715 schema builder and config form, F-716 meta.yml, Files and metro map, F-717 problems panel, code status line and read-only, all M7 with steps naming their artboard in light and dark and the audit's items; F-718 the add popup in M8. F-704 depends on F-710 to F-717. No GitHub issues carry the `usability` label.
- Decisions: [ADR 0103](../adr/0103-redesign-follow-up.md): the artboard is the reference; supersedes ADR 0102's popup head, Docs tab, footer hint, compact rows, dialog close and hints, meta.yml chips and schema More menus; ADR 0101's metrics give way to the artboard anatomy plus a 0.85 fit floor anchored left (templates fit at 54 to 70% today); React Flow attribution kept small at the bottom right; read-only keeps a one-click Export (spec UX-04 amended, ADR 0056's Export line superseded); theme as an icon button with a menu; grouped palette type-ahead left out.
- Blockers: none.

## 2026-12-05 · F-702 performance budgets in CI · Claude (autonomous)
- Decisions: [ADR 0104](../adr/0104-performance-budget-gates.md): QA-01 keeps worker chunks outside the gated total and reports them as a separate row; QA-06 is checked in `CI` on the published `registry-snapshot` branch; QA-02 (4x throttled TTI after `canvasReady`) and QA-05 (300-node pan and zoom, frames over 32 ms from a CDP trace) reported; QA-03 gated on the median of three cold opens, warning above 24 s; the extra bench rows in F-702's notes not built; workflow edits (`bench` renamed, `registry-budget`, `budget-report`) recorded.
- Did: QA-01 gated total unchanged with worker chunks as a separate reported row (`bundleMeasurements`, `workerChunks`); `Measurement` rows (`scripts/budget-report.ts`) written by `check:budget`, `check:registry --measurement` and the benches (`budget-QA-0x.json`); QA-02 (`e2e/bench/tti.bench.ts`), QA-05 (`e2e/bench/canvas-300.bench.ts`, `e2e/trace.ts` `framesOver`, oracle case `f702-canvas-300`), QA-03 median of three cold opens each in a fresh browser context; CI: `bench` renamed, `registry-budget`, `budget-report` (`if: ${{ !cancelled() }}`); `pnpm budget:report` exit code tested. Review and simplifier fixes: `registry-budget` gates only the QA-06 size (`continue-on-error` on the check step), shared `sized` helper, one `median`, QA-02 and QA-05 wording aligned.
- Decisions: [ADR 0104](../adr/0104-performance-budget-gates.md) also narrows ADR 0035 for the QA-06 size of the published index only; `pnpm bench` is this feature's end-to-end run (the benches are outside the default Playwright config); QA-05's commit-interval fallback over-states jank and says so in its row.
- State: F-702 passes. `pnpm check` green; `pnpm build && pnpm check:budget && pnpm bench && pnpm budget:report .cache/reports` on Chromium (cloud sandbox): QA-01 165.9 kB of 450 kB (gated, within), worker chunks 472.1 kB (reported); QA-02 1550 ms of 3000 ms (reported, within); QA-03 13259 ms median of 11595, 16903, 13259 of 30000 ms (gated, within); QA-04 p95 246 ms of 100 ms (reported, over, not gated); QA-05 4 frames over 32 ms of 333 (reported, commit-interval fallback); QA-06 not measured locally (the report fails on the missing row, as expected).
- Blockers: none. Making `budget-report` a required check on `main` is a repository setting for the maintainer, if branch protection is used.

## 2026-12-05 · F-710 audit bug fixes · Claude (autonomous)
- Did: the eight fixes. The directive picker and Directives stay inside the edit popup; dialogs and the popup keep head and footer in view while `.dialog-body` scrolls; record outputs show as read-only text like record inputs; the graph is refitted after Graph, Split, Graph; Open nextflow.config, Add take, Add emit and Remove use the shared button classes; schema parameter rows keep move arrows and group select on one line; meta.yml tool fields have the label beside the field; the Files tree highlights the active tab's file.
- Decisions: the canvas minimum zoom is 0.2, so users can zoom out to 20% and a Split pane can fit a template graph. Files selection follows the active tab, so New file and Upload default to its folder. Unnamed record and tuple outputs are kept as written, so they lose Move and Remove in the form like record inputs. Spec UX-41 amended.
- State: all eight steps pass. `pnpm check`; `pnpm test:e2e -- --grep F-710`. Visual baselines come from CI.

## 2026-12-05 · F-701 keyboard coverage and accessibility · Claude (autonomous)
- Did: `/`, `F` and `L` page keys (`/` switches the left column from Files to Components first; none fire in text fields, Monaco or dialogs; `L` is inert in read-only); Connect… in a node's menu opens a dialog that lists every reachable input, with refused ones disabled and giving their reason, plus "New input on …" and "New take on …" (engine `connectChoices`, store `connectChoices`, one undo step); a selection live region and corrected node and edge descriptions; Escape on a node clears the selection; focus moves to the code editor when a mode switch removes the focused node. `e2e/a11y.ts` runs axe (WCAG 2.0 to 2.2 A and AA) on 14 screens in light and dark, with `expectNoAxeViolations` ready for F-710 to F-717. The light code line number token went to `#5f6b7a` (5.06:1). A keyboard-only test builds Hello world from blank and compares the files with oracle case `f701-keyboard-hello`, which lints clean and runs with `-stub`; it fails on any pointer event that is not Enter or Space activating a button.
- Decisions: [ADR 0105](../adr/0105-keyboard-connect-and-axe.md): Connect… dialog as the keyboard route (amends ADRs 0064 and 0077), step 1 read as graph equivalence (the factory and call variables, `of_ch` and `say_hello`, differ from Hello world's `greetings` and `greeting_file`), axe exclusions (canvas drawing from colour contrast only; the chain toggle from target size only), no "Edit anyway", no problems-panel shortcut. Spec UX-25 and UX-70 amended.
- State: all two steps pass. `pnpm check`; `pnpm oracle --case f701-keyboard-hello`; `pnpm test:e2e` on `F-701|F-206|F-302|F-310|F-320|F-208`. Deferred work is in F-701's notes.
- Blockers: none.

## 2026-12-06 · F-711 edit popup to the Popup artboard · Claude (autonomous)
- Did: the popup head (kind tile, mono name, path and kind, × close), tabs (Configure, Code, Docs) and footer hint; form rows for Name, Description and Script; unbordered sections with an h3 head and an Add ghost button; declaration, output, stage, topic, params and legacy rows with a grip (where order matters), inline fields, an × named "Remove <name>" and a description row; one Name and Type head row, left out while every row is kept as code; reordering by dragging the grip or Alt+Up and Alt+Down, announced in a polite live region; directive rows as form rows with a toggled searchable picker; the Docs tab for processes; the legacy form on the same rows, with tuple components lined up under the tuple row's cells. Engine: `formHeading`, and `collectLabels` reads the parsed `withLabel` selectors. Oracle case `f711-trimgalore` (typed inputs, String, Path and Set<Path> outputs, `label`, `container`, `tag`) passes lint and `-stub`.
- Decisions: `label` is an editable Combobox over the project's labels, not a select (the feature step said a select; UX-41 now names the combobox, under ADR 0103). A move is one draft change; Apply makes the one undo step. The Docs tab is for processes only, and is off, with Configure, while the Code tab's text doesn't parse; the arrow keys skip it. Escape clears the directive picker, then closes it, then the dialog. The move announcement is a polite `aria-live` region, not `role="status"`. Script is a form row with a 132 px label and no h3, because the artboard has none (UX-41 amended); Stub keeps its section. The picker's summaries lose their Markdown `*`and backtick markers (the raw text came from the language server before this branch).
- State: `pnpm check`; the F-711 e2e, axe and `@visual` tests (visual baselines come from CI, compared against the artboard PNGs).
- Blockers: none.

## 2026-12-06 · F-712 dialogs and New project · Claude (autonomous)
- Did: one dialog frame (`DialogHead`, `DialogFooter`, width classes) for every dialog; New project as four routes (Start blank, From a template, Import, Restore backup) beside the body, template cards with process and file counts, form rows, the hint "Stored in this browser only", "Create project", no project list; Import as a GitHub or Zip file segmented source with a badge summary, always-open skipped groups and a stacked ignore list; a Restore backup route (the fourth radio), which a backup zip picked under Import also moves to; an HTML unified diff for Regenerate and Update; Add docs file list and Pages note; Add metro map with Title and README switch (engine `AddMetroMap` `title` and `readme`, `MetroPreview.title`); Delete with type-to-confirm. Axe runs on the dialogs in light and dark; one collecting `@visual` test.
- Decisions: [ADR 0107](../adr/0107-dialog-bodies-and-new-project.md) records 12 points. Restore backup is a chosen route (four radios), and a backup zip picked under Import moves the dialog to it. Migrate keeps Monaco. The metro Title is written as a whole-file replacement patch on a model fork, one undo step. The F-401, F-403 and F-709 locators changed where the layout superseded them (badges, choice inputs).
- State: `pnpm check` green. Targeted e2e green. Visual baselines come from CI; `passes` stays false until they exist.
- Blockers: none.
- Update (same day): the baselines came from CI run 47618811304 and were compared side by side with the NewProject, Dialogs and Popup artboards in light and dark; the differences are fixed or recorded in ADR 0107, which also brings back the diff `+N −M` summary (superseding that line of ADR 0103). `passes` is now true.

## 2026-12-06 · Maintainer direction: artboard parity first · Claude (autonomous)
- Did: merged F-712 (#113).
- Decisions: the maintainer asked to finish artboard parity (F-713 to F-717) with no keyboard shortcut or accessibility extras beyond what those features' steps and existing tests require, then stop for a testing and feedback session before F-704 and F-705.
- State: F-713 (#112) in review fixes; F-715 tasks 1 to 6 done; F-714 planned; F-716 and F-717 being planned.

## 2026-12-06 · F-713 builder shell, canvas and details pane · Claude (autonomous)
- Did: the 220 px node anatomy (one-line strip with glyph, kind word, name, namespace note and badge; 22 px rows; kind-tinted minimap and attribution under it); the 0.85 fit floor (`flooredViewport`) on every fit but the refit after a resize; grouped context menu with icons and keys; the header (icon Undo and Redo, theme menu, plain switcher, storage banner outside the banner landmark); the palette (search icon and `/` key, letter badges, default-open categories, registry copy); the tab strip + button, a panel bar (floating in Graph, solid 40 px otherwise) with the "<file> / entry workflow" path, plugins and view modes; the details head, File and directives list, port cards, status note and the status bar's types hint.
- Decisions: [ADR 0106](../adr/0106-builder-shell-decisions.md) records settled points 1 to 14 and where the build differs from the plan (plugin strip in the panel bar, port cards in CSS only). UX-01, UX-02, UX-14, UX-20, UX-21, UX-23, UX-31, UX-50 and IO-03 amended. Persistence is granted in the @visual test rather than the banner hidden, because hiding it resizes the canvas and refits it plain.
- Flaky `keyboard.spec.ts` "/ focuses the palette search; F fits; L lays out": found four test-side causes (first placement kept from the blank project, a second Enter that opened the edit popup, a click into Monaco before it took focus, letters typed into Monaco editing the file and refitting the canvas) and fixed them without loosening it; 96 of 96 runs at eight workers.
- State: `pnpm check` green; end-to-end greps for F-713, F-205, F-206, F-208, F-307, F-502, F-318, F-605, F-701, F-709 and F-710 on Chromium. Visual baselines come from CI (ADR 0021); `passes` stays false until they are compared with the artboards.
- Blockers: none.

## 2026-12-06 · F-713 review follow-ups · Claude (autonomous)
- Did: the resize refit keeps the fit floor except right after a view-mode change; the entry breadcrumb keeps its trail; node strips follow the design's metrics (6 px gap, 6 px 8 px padding, 13 px name, 14 px glyph); kind tiles win over `.badge`; Include pipeline is W; the details head has Edit, Code and More icon buttons, with Copy and Delete (danger) in the More menu; canvas dots are 2 px; tabs start with a glyph; port descriptions render backtick spans as `<code>`; the details status reads the pack version the status bar uses; the save tick follows the save status; focus moves to the centre column after Hide storage notice; simplifier removals applied. The layout test's drags go into free space after the canvas is still.
- Decisions: [ADR 0106](../adr/0106-builder-shell-decisions.md) points 13 to 17 (fit floor on every resize refit but a mode switch; details header icon buttons and More menu, the collapse chevron moved to the right end; canvas dots, tab icons and code spans). The `typed` badge keeps 4 px of padding where the design has 6 px, so `SAY_HELLO` is not ellipsised in a 220 px strip. The F-308 read-only test zooms out first: at 1000 px the pane is 704 px wide and the floored fit crops the graph, so the chain's edge was off-screen (intended, ADR 0103).
- State: F-713 passes after the side-by-side comparison with the Builder artboards (CI run 47618284774 and the follow-up); differences fixed or recorded in ADR 0106 point 17. `pnpm check` green; end-to-end greps for F-713, F-205, F-206, F-303, F-311, F-308, F-701 and F-710 on Chromium.
- Second follow-up: cards add the design's 1 px border and 33 px strip (3 px taller; ELK positions rounded to whole pixels), port cards are bordered surfaces with the source on the name line, toolbar icons (layout, tag) and mono zoom, no minimap mask, a disabled Edit or Code is described by its reason, Delete returns focus to the canvas, palette caption without the dot, a space after a sentence in tuple descriptions.
- Third follow-up: the three multi-baseline @visual tests collect every mismatch; the script block has the sunken surface and `${...}` in the type colour; description 13 px, title weight medium; palette rows 28 px with the design's chevron size and gaps; kind and subtitle text is muted again (only real types are blue) and summaries keep their item cards.
- Blockers: none.

## 2026-12-06 · F-715 schema builder and config form · Claude (autonomous)
- Did: schema rows with fixed columns under group cards, More menus (move, move to group, danger Remove), inline Add parameter, Add group and Add column, expanded rows as form rows, a Parameters / Samplesheet rows control that opens the other file; the samplesheet as a column table with Format, read-only Meta and Required; the config form as scope cards with form rows, ghost add buttons and × buttons; the panel bar's mono path and status badge for schema tabs; a details view for schema files. Simplifier proposals applied (shared row pieces, one inline-add hook, MenuButton draws the shared More icon).
- Decisions: [ADR 0109](../adr/0109-schema-and-config-forms.md), 13 points; it refines ADR 0096 (nf-schema `meta` shown read-only, never written). Type and Format stay separate and the FI-10 rows the artboard omits stay; the pattern hint says "A JSON Schema 2020-12 regular expression" because invalid patterns aren't diagnosed; a schema with no `$schema` counts as 2020-12; the visual fixture is the Samplesheet to MultiQC template rather than a new oracle case. FI-10 and FI-13 amended.
- State: `pnpm check` green; F-715, F-601, F-602 and F-603 e2e green. Baselines from CI run 47634898137 compared side by side with the Schema artboards; `passes` true.
- Blockers: none.

## 2026-12-06 · F-714 welcome page and states · Claude (autonomous)
- Did: a welcome page with no project open (hero, New project, From template and Import cards, the stored projects with file counts and when each was last opened, the storage line), a slim header and a storage status bar; Close project in the switcher, and closing the only tab closes the project; the empty-workflow state with Search components; Nothing selected, booting ("Starting…", "Loading components…"), registry counts and a no-results state; titled import error notes with Change repository. The suite opens projects through the New project dialog now that the app starts on the welcome.
- Decisions: [ADR 0108](../adr/0108-welcome-and-states.md), 10 points; it supersedes ADR 0068's line that the default tab never closes. File counts come from a new worker call (no stored-format change). UX-01, UX-03, UX-14, UX-20, UX-60, UX-61, IO-03 and IO-04 amended.
- Review: the read-only no-project placeholder no longer spins forever; two palette status assertions back to full strength; three CI regressions were test-side (locator order, theme menu remount, two statuses). Simplifier proposals applied (one project helper, about 28 redundant waits removed, WelcomeHeader and WelcomeStatusBar split out).
- State: `pnpm check` green; four e2e shards green locally. Baselines from CI run 47645174227 compared side by side with the Welcome and States artboards; `passes` true.

## 2026-12-06 · F-716 meta.yml form, Files view and metro map · Claude (autonomous)
- Did: the meta.yml form as Module and Tools cards with form rows and chip inputs, a "Review update" notice only when the process differs (engine `ModuleSpecView.update.differs`), Inputs, Outputs and Topics cards; meta.yml details with a problem note; the Files view with a Configuration button and outline icon buttons, 26 px rows without chevrons, a drop zone only while dragging; `assets/metro_map.mmd` as its own tab (Preview, Split, Code) with zoom and download, an out-of-date banner and badge with Regenerate…, a drawing state and state-dependent details; the Update meta.yml and Regenerate metro map diffs open at the first change.
- Decisions: [ADR 0110](../adr/0110-meta-yml-files-and-metro-view.md), 10 points; it supersedes ADR 0097's "about 10 MB" with the measured 17 MB, and FI-55's "opens in Monaco like any other file". FI-20, FI-55 and UX-27 amended. Upload files, Development URL and `.nf-builder/` stay as recorded differences; the cut-off metro map in the details pane didn't reproduce and is guarded by a test.
- Review: two CSS leaks fixed (the Files padding rule matched while Components was shown; an unscoped form-row width rule), then two more found from CI baselines (shared details name and kind rules; a badge class on the schema badge). Simplifier proposals applied.
- State: `pnpm check` green; F-716, F-713, F-715, F-607, F-604 and F-210 e2e green. Baselines from CI run 47646121097 compared side by side with the MetaYml and FilesMetro artboards; `passes` true.
- Blockers: none.

## 2026-12-06 · F-717 problems panel, code views and read-only · Claude (autonomous)
- Did: problems panel with Problems and Suggestions tabs, All / Errors / Warnings filter and text filter, collapsible file groups with roving focus, fixed-column rows (severity icon, message with tooltip, location, rule, small quick-fix button); `SeverityIcon` in the status bar and details; the code views' status line ("Ln, Col", language, "Applied as written"); the Split hint and the selected node's lines highlighted; the read-only header (badge, Export .zip), note and a Fit-only toolbar; read-only canvases fit the whole graph.
- Decisions: [ADR 0111](../adr/0111-problems-code-views-and-read-only.md); UX-03, UX-04 and UX-27 amended. A read-only fit ignores the 0.85 zoom floor (supersedes "every fit" in ADR 0103 and ADR 0106 point 13 for read-only only). The problems panel is `clamp(160px, 32%, 260px)`. No format on save.
- Review: double-read tooltip on the go button, a collapsed-groups Tab check, closed test contexts and a wait for the details summary; simplifier proposals applied.
- State: `pnpm check` green; F-717, F-309, F-703, F-208 and F-308 e2e green. Baselines from CI run 47658108358 compared side by side with the Problems, CodeViews and ReadOnly artboards; other baselines changed only by the severity icon and the panel height. `passes` true.
- Blockers: none. Artboard parity (F-713 to F-717) is complete; stopping for the maintainer's testing and feedback session before F-704 and F-705.

## 2026-12-06 · Maintainer feedback: welcome on every load, unload warning; Pages fix · Claude (autonomous)
- Did: fixed the Pages deploy, broken since #109 (F-702): `check:registry` skipped a lone directory argument (#118); the site serves `main` again. Every load now shows the welcome page with the stored projects, most recently opened first, also in read-only (list and Open only); a `beforeunload` warning only while a save is pending, in flight or failed or a draft does not parse.
- Decisions: [ADR 0112](../adr/0112-welcome-on-every-load-and-unload-warning.md) supersedes ADR 0108 point 2's reload line; UX-04, UX-60 and IO-01 amended.
- State: e2e tests that relied on a reload reopening the project open it from the welcome page; outcomes unchanged.
- Blockers: none. Next: F-704 and F-705 after the maintainer's testing session.

## 2026-12-16 · Design reference: DESIGN.md and style guide · Claude (maintainer-directed)
- Did: root `DESIGN.md` in the design.md format (generated token front matter, hand-written rules); `pnpm gen:design` generates its front matter, the style guide (an A4 landscape book, `docs/design/style-guide.{html,pdf}`, modelled on the Foundations and Component spec boards) and `docs/design/token-reference.html`; `docs/design/components.md` keeps the per-component states, keys and ARIA; `docs/design/screens/` has 15 current screens in light and dark with the capture spec and config; `apps/web/test/design-lint.test.ts` enforces defined custom properties, colours and fonts only in `tokens.css`, and no native `<select>` or `<datalist>`. Removed the old hand-off (artboards, captures, audit, reference CSS) and `docs/mockup/`, which linked a design canvas outside the repository and showed the old interface.
- Decisions: [ADR 0113](../adr/0113-design-md-and-style-guide.md). The maintainer's design pass before this (commits on `main`, 2026-12-15 and 16) was pushed directly at their request; its e2e and visual baseline updates are still to do.
- State: `pnpm check` green.
- Blockers: none.

## 2026-12-16 · GitHub push: F-402, F-408 to F-412 · Claude (autonomous)
- Did: maintainer request to push changes back to GitHub, with the user's Seqera Studios credentials when available and a sign-in otherwise. F-402 (token sign-in, remembered on this device only when ticked, private imports through the blobs API); F-408 (a per-project baseline of blob SHAs from the imported tree, change list and counts computed in the worker, backups carry the baseline); F-409 (Commit and push: serial blob writes, a tree on the base commit, a commit, a fast-forward of the imported branch or else a new `nf-builder/<date>-<n>` branch with a compare link to open a pull request; errors by status, the token never shown); F-410 (one header control with the project's GitHub state, welcome rows with "· N changes", the leave warning also covers unpushed changes); F-411 (side-by-side diffs in the push dialog, baseline blobs fetched once); F-412 (a Seqera Studios image: Caddy serves the app and proxies `/github/` to GitHub with the Studio's `GITHUB_TOKEN`, so the token never reaches the browser; `nf-builder-runtime.json` tells the app).
- Decisions: [ADR 0114](../adr/0114-push-to-github.md) (push to GitHub; F-402 back in scope, superseding ADR 0030 for it; the leave warning amends ADR 0112 point 2), [ADR 0115](../adr/0115-seqera-studios-image.md) (Studio image and proxy), [ADR 0116](../adr/0116-studio-image-details.md) (image build details; new workflow `studio-image.yml`, a merge gate where it runs), [ADR 0117](../adr/0117-github-account-token.md) (IndexedDB schema v3 with `settings` and `baselines` stores; remembered token and login; blobs whenever signed in), [ADR 0118](../adr/0118-push-details.md) (layout changes don't count, modes, serial writes, error mapping, backup baseline field, one header control). Open questions Q18 to Q21 answered. Stored and exported format changes: schema v3, backup manifest v1 gains an optional per-project `baseline`. `features.json` scope change: F-402 moved from M8 to M9, F-408 to F-412 added (label `scope-change`). After review: a restore keeps every baseline entry except skipped files' (ADR 0118 point 9), the account dialog is reached through Commit and push for a linked project (point 11, amending ADR 0117 point 5), and sign-out reports signed out only after the remembered token is deleted (a reload straight after restored it).
- State: `pnpm check` green; the F-402 and F-408 to F-412 e2e tests green on Chromium against a mocked GitHub; the Studio image builds and passes its container smoke test in CI. The F-714 and F-201 `@visual` baselines change with the header control and come from CI (ADR 0021). Main's CI already fails 25 Chromium e2e tests and WebKit smoke (run 47692586933), unrelated to this work.
- Blockers: live checks need the maintainer ([#121](https://github.com/ewels/nf-builder/issues/121), label `maintainer`): a private test repository and fine-grained token for `F402_LIVE=1` and `F409_LIVE=1`, making the GHCR package `ghcr.io/ewels/nf-builder-studio` public, and one run of the image in a real Seqera Studio.

## 2026-12-16 · GitHub push follow-ups and main's red CI · Claude (autonomous)
- Did: maintainer feedback on #120. The push target is never implicit: the dialog offers "Commit directly to the `<branch>` branch" or "Create a new branch for this commit and start a pull request" with an editable, validated name; a moved branch disables the first option with the reason, and a fast-forward refused while pushing or an existing name stops with an error instead of falling back. Like GitHub's commit dialog, a commit message and an extended description; a first push defaults to a new branch, later pushes to the branch last pushed to. The Studio is added with Import from a Git repository (`.seqera/studio-config.yaml`: the published image, private, nothing else), and `start.sh` takes `GH_TOKEN` before `GITHUB_TOKEN`. Main's red e2e (since 4c7edc2) fixed: stale tests follow the maintainer's design pass, two flakes fixed, baselines retaken from CI.
- Decisions: ADR 0114 point 5, ADR 0118 points 5, 8 and 12 (explicit target; stored GitHub source gains optional `pushed`, kept in backups), IO-17, UX-63, F-409 step 2 reworded. ADRs 0115 and 0116 follow Seqera's git-import and user-secret docs (registry template, not a Seqera-side Dockerfile build: the build context is `.seqera/`, 10 MB at most, the app is about 26 MB). [ADR 0119](../adr/0119-design-pass-fit-floor-and-record-outputs.md) records the maintainer's design pass: 0.5 fit floor (supersedes 0.85 in ADRs 0103 and 0106), record outputs in the record editor (F-710 step 3), output descriptions in the Docs tab (UX-46, F-311 step 1).
- State: `pnpm check` green; GitHub e2e green on Chromium against the mocked GitHub.
- Blockers: unchanged (#121), its Studio check now uses the git import.

## 2026-12-16 · GitHub sync UI pass · Claude (autonomous)
- Did: maintainer feedback on the push UI. For a linked project Export .zip is a ghost button and the GitHub control is primary while there are changes to push; the control carries a sync icon and names the action ("Connect GitHub", "Not synced", "Sync · 2 changes", "Sync · up to date"); the push dialog's account and re-check buttons are proper small buttons; diffs leave the dialog for a closable Changes tab; after a push a success note, Close on the left, and View commit and Start a pull request as footer buttons. The two Push to options stack one per row.
- Decisions: [ADR 0120](../adr/0120-sync-wording-and-changes-tab.md) (pushing leads in a linked project, amending UX-01; sync wording, Changes tab, done state, amending ADR 0118 point 11 and ADR 0117 point 5); UX-63, UX-20 and UX-04 amended; F-411 description and step 1 reworded, step 3 added. [ADR 0121](../adr/0121-sync-primary-and-github-mark.md): the Sync control is primary in every linked state, the account states carry GitHub's mark, and an unlinked project shows the account control instead of "Not synced" (maintainer follow-up); [ADR 0122](../adr/0122-not-linked-label.md): it reads "Not linked" once GitHub is connected. [ADR 0123](../adr/0123-header-without-import-and-view-on-github.md): the header drops Import; a linked project shows View on GitHub instead of Export .zip, which moves to the project switcher; F-713 step 2 and F-714 step 1 reworded. [ADR 0124](../adr/0124-sync-primary-only-with-changes.md): Sync is primary only with changes to push, secondary otherwise. This branch's ADRs were renumbered from 0113–0119 to 0114–0120 after main took 0113 (#122).
- State: see the PR; header baselines change with the control's text and come from CI.
- Blockers: unchanged (#121).

## 2026-12-16 · Studio image published · Claude (maintainer-directed)
- Did: #120's first `Studio image` run on `main` failed pulling the Debian base image (Docker Hub 429); a re-run of the failed jobs built, smoke-tested and pushed `ghcr.io/ewels/nf-builder-studio:latest`. The package is public (an anonymous pull of `latest` succeeds), so `studio/README.md` drops its maintainer note.
- Decisions: none.
- State: `.seqera/studio-config.yaml` (registry image, `isPrivate: true`) matches Seqera's current schema; nothing else to configure.
- Blockers: #121 keeps the live push test and one run in a real Studio.

## 2026-12-16 · F-413: create a GitHub repository from New project · Claude (autonomous)
- Did: maintainer request to create a GitHub repository when starting a project from scratch, and to fix the token copy, which asked for read access only. Start blank and From a template offer "Create a GitHub repository" with Owner, Repository name and Private. Create project creates the repository first (`auto_init`), reads its starting commit and tree, stores the project linked to it with the shared baseline in one transaction, and opens Commit and push with the default branch and "Create <project> with nf-builder" preselected until the first push. Refusals stay in the dialog on the field they concern, and nothing is stored. Closing the dialog while the repository is being read stores nothing. The account dialog asks for Contents, Workflows and Repository creation (Read and write), and its link prefills all three (maintainer checked `repository_creation=write`).
- Decisions: [ADR 0125](../adr/0125-create-github-repository.md) (amends ADR 0114 points 2 and 8, ADR 0117's copy, ADR 0118 points 5 and 12). New spec ID IO-22. UX-60, IO-13, IO-15 and IO-17 amended. `features.json` scope change: F-413 added (label `scope-change`). Out of scope: linking an existing repository, and creating one on the zip import route. The F-402 unit test asserts the prefilled token URL (requirement change).
- State: `pnpm check` green; F-413 e2e green on Chromium against the mocked GitHub; the New project dialog baselines come from CI.
- Blockers: #121 gains two live checks: GitHub's exact "name already exists" text, and whether a token limited to selected repositories can push to a repository it just created.

## 2026-12-17 · Welcome page delete and switcher groups · Claude (maintainer-directed)
- Did: maintainer request. Each row of "Projects in this browser" on the welcome page has a bin button left of Open, with a "Delete project" tooltip shown at once on hover; it opens the Delete project dialog for that project (not offered in read-only). The Delete project dialog no longer asks for the typed name: "Delete <name>?", that it can't be undone, Cancel (focused first) and Delete project. The header switcher reads New project…, Open project (a fly-out of the stored projects), the open project's actions, then Export all projects…, with separators between the three groups; read-only keeps the flat list. Dialogs no longer take the initially focused control out of the Tab order.
- Decisions: [ADR 0126](../adr/0126-welcome-delete-and-switcher-groups.md) (supersedes ADR 0107's typed-name delete confirmation); UX-01 and UX-60 amended. The store's delete dialog state gains an optional project id (UI state only, nothing persisted).
- State: `pnpm check` green; affected Chromium e2e green. Welcome and delete-dialog `@visual` baselines change and come from CI (ADR 0021). `docs/design/screens/01-welcome-*.png` still show rows without the bin; recapture with the next design-book refresh.
- Blockers: none new.

## 2026-12-19 · New tabs open in the last chosen view mode · Claude (maintainer-directed)
- Did: maintainer feedback that Split is helpful but every newly opened file reverts to Graph. Picking a mode with the toggle or G, S or C is remembered by position (first, Split or Code); tabs opened afterwards (files, workflows, stepped-into subworkflows, a project's first tab) start in it when they offer it. Open tabs keep their own mode; a mode the app sets (Split for a problem or a config edit) isn't remembered. Session only, across projects.
- Decisions: [ADR 0127](../adr/0127-new-tabs-open-in-the-last-chosen-mode.md); UX-27 amended. The F-208 IO-01 e2e test asserts project B opens in Code instead of waiting for a canvas; the F-603 step 1 e2e test returns to Graph before opening the samplesheet schema. FI-30 and FI-55 amended.
- State: see the PR.
- Blockers: none new.

## 2026-12-20 · F-414: include a typed pipeline from GitHub · Claude (maintainer-directed)
- Did: maintainer request to pass a GitHub repository name and use the pipeline as a building block. Include pipeline's dialog has an "Include from" choice, This project or GitHub. The GitHub route takes `owner/repo`, `owner/repo@ref` or a URL, lists the repository, reads its root `nextflow.config` and entry script first and refuses a legacy pipeline (or a legacy caller) with Nextflow's reason, then reads the other config files and shows a review: the target folder `pipelines/<repo>/`, the pipeline's params, a checkbox per config file (process-only `conf/` files ticked; the root config, test and igenomes configs and files with plugins, manifest or profiles unticked with a warning) and the params the ticked configs read, offered as declarations. Include pipeline downloads the rest (binary files kept) and, as one undo step, writes the folder, includes the pipeline as `include { params as <Repo>Params ; workflow as <REPO> }`, adds `<repo>: <Repo>Params` and the declarations to the params block, calls `<REPO>(params.<repo>)` and appends one `includeConfig` per ticked file. Nested params are then set with `--<repo>.<name>`, a params file or config. The local route writes the same command-line params form (maintainer: params from the CLI should be configured automatically).
- Decisions: [ADR 0128](../adr/0128-include-pipeline-from-github.md) (amends ADR 0076's record placeholders and empty-list refusal, ADR 0089's binary skip for this route, the ADR 0043 and 0057 API lists). New spec ID IO-23; IO-10, IO-12, UX-12, UX-15 and AR-21 amended. New commands `ImportFolder` and `AddIncludeConfig`; `AddInclude` takes a params alias. The maintainer chose typed pipelines only: Nextflow 26.10 includes a whole pipeline only when both scripts are typed. `features.json` scope change: F-414 added (label `scope-change`). Requirement-change tests: the F-314 Include pipeline unit test and the `f314-include-calls` golden now hold the params form; the projection names a pipeline call's port `params` instead of `$1`.
- State: `pnpm check` green; F-414, F-314, F-401 Chromium e2e green against the mocked GitHub; oracle cases f414-* and f314-include-calls lint clean and stub-run locally; QA-01 at 203.6 kB of 450 kB. The `@visual` shot of both dialog steps needs baselines from CI. Upstream bug 49 recorded (a UTF-8 BOM fails to parse). Follow-up: the config view's selector match counts don't follow calls into an included pipeline.
- Blockers: none new.
- Update (same day): the four `@visual` baselines of the Include pipeline dialog were taken from PR #127's CI artifact, viewed and committed (ADR 0021); CI is green on the PR. A re-review of the fixes and the simplification refactor found nothing blocking; an empty config file in the review now says "It's empty." instead of showing an unexplained unticked box.

## 2026-12-22 · Documentation site · Claude (maintainer-directed)
- Did: maintainer request for a documentation website at the root of GitHub Pages, with the app on a sub-page and out of the Docker image. `apps/docs` is a Starlight site with `starlight-codeblocks`, themed from `tokens.css`: a home page and 21 pages, light and dark screenshots of the current app, share cards, Markdown copies and `llms.txt`. The app's header has a Docs link (UX-01). The app moves to `/nf-builder/app/`; `pnpm build:docs` joins the two, in the `Pages` workflow and the CI `site` job only. The tutorial was walked in the app, and the exported pipeline lints and runs on the pinned Nextflow.
- Decisions: [ADR 0129](../adr/0129-documentation-site.md) (amends ADRs 0003, 0040 and 0041). Requirement-change tests: the site, budget, hosts, Pages and Studio path assertions in `test/workflows.test.ts`, and the package table in `test/layout.test.ts`.
- State: typecheck, lint, architecture, ADR and features checks green; unit tests green except the F-317 hover-hint test, which expects Ctrl and fails on macOS. Chromium e2e ran on a Mac at the new base: 604 passed, 32 failed, and the same 32 fail on `main` there (Monaco shortcuts, a missing corpus, 1Password commit signing); those that needed only the corpus pass once it is fetched. On CI only the `@visual` tests failed: 27 baselines from its artifact were compared with the old ones (only the header differs), viewed and committed (ADR 0021).
- Review: `/simplify` and `/code-review high` ran on the PR. Fixed from it: the header of a linked project overflowed with a long project name (the shell grid now has a `minmax(0, 1fr)` column and the switcher shrinks), the docs README's build steps, and two Mac shortcuts in the docs. Left: Markdown copies of pages show `<Screenshot>` tags with their alt text, and `apps/docs` has no typecheck script.
- Blockers: none new. The old address now opens the docs.

## 2026-12-22 · Documentation site follow-ups · Claude (maintainer-directed)
- Did: the follow-ups of PR #128. The docs screenshots are recaptured with the Docs link in the header, and the capture spec now does the tutorial too. The Markdown copy of a page has an image in place of each `<Screenshot>` tag (`apps/docs/src/markdown-screenshots.ts`). `apps/docs` has a `typecheck` script, so `pnpm check` covers it. `setup-node` is v7.2.0 in the shared setup action and `scope-guard.yml`, as in `ci.yml`.
- Decisions: `apps/docs` is checked with `astro sync && tsc`, which needs no new dependency but doesn't read `.astro` files; `astro check` would need `@astrojs/check`.
- State: typecheck, lint, architecture, ADR and features checks, the repository and docs unit tests and the docs build are green locally. `docs/design/screens/` still shows the header without the Docs link; recapture with the next design-book refresh.
- Blockers: none new.

## 2026-12-22 · Search in the Files view · Claude (maintainer-directed)
- Did: maintainer request. A search box at the top of the Files sidebar replaces the tree with a flat list of the files that match a text or glob; results keep the tree's keys and menu.
- Decisions: [ADR 0130](../adr/0130-search-in-the-files-view.md); UX-16 amended. The ignore list's matcher moves to `packages/lang-core/src/glob.ts` and gains classes, braces and escapes as an option; `picomatch` was rejected because it backtracks.
- State: `pnpm check` green; the new `e2e/file-search.spec.ts` and the F-210 and F-313 e2e green on Chromium. The F-210 keyboard test expects the search box as the first tab stop (requirement change). `@visual` baselines that show the Files view were taken from PR #131's CI artifact, viewed and committed (ADR 0021). The docs screenshots and `docs/design/screens/` still show the view without the box.
- Blockers: none new.

## 2026-12-22 · App page metadata and share card · Claude (maintainer-directed)
- Did: maintainer request. The app page (`apps/web/index.html`) has a description, a fuller title, a canonical link, an SVG icon, an Apple touch icon, a theme colour per system theme, and Open Graph and Twitter tags that use the docs home page's share card. `scripts/site-url.ts` fills in the absolute addresses at build time.
- Decisions: a Studio image's page names the public site as canonical, as it is the same build. `theme-color` follows the system theme, not the app's own theme choice. No web app manifest: the app isn't offered for installation.
- State: see the PR.
- Blockers: none new.

## 2026-12-22 · F-719: editor rail, pages, slim top bar and Settings · Claude (maintainer-directed)
- Did: the first step of issue 132. An open project has a permanent rail with Workflow, Params, Samplesheet, Config, Metro map and Docs site, then GitHub, Export and Settings. Workflow and the others are pages, one at a time (`apps/web/src/shell/page-store.ts`); leaving Workflow keeps its tabs, modes, selection and canvas position. The header keeps the project menu, save state, undo, redo, Docs and theme. Project settings is a page. Params, Samplesheet, Config, Metro map and Docs site are short interim pages that lead to today's tabs and dialogs; F-720 and F-721 replace them.
- Decisions: [ADR 0131](../adr/0131-editor-rail-and-pages.md) (lists what it supersedes in ADRs 0054, 0061, 0092, 0106, 0110, 0118, 0120 to 0124). UX-01 to UX-04, UX-60, UX-62, UX-63 and UX-70 amended. `features.json` scope change: F-719 to F-725 added; F-713 step 2, F-410 step 1 and F-413 step 1 reworded for the new places (label `scope-change`). Canvas, palette and view-mode keys act on Workflow only. The palette search now clears when a project opens or closes. The Nextflow version choice stays unsaved, as before. `pnpm.overrides` lifts svgo's `domutils` to 4.1.2 (docs build only) for two high advisories that began failing the QA-34 audit on every branch; remove it when svgo takes css-select 7.
- State: `pnpm check` green; the full Chromium e2e suite green locally, with one test (F-317 step 2, a Monaco hover) failing once under load and passing 5 of 5 alone. Moved tests assert the same facts at their new place; "primary only with changes to push" (ADR 0124) became "count only with changes to push". The 52 changed or new `@visual` baselines come from PR #133's CI artifacts, viewed and committed (ADR 0021).
- Review: nothing blocking. Fixed from it: a dropped file add left its "Reading…" notice, a form still loading could open over another page, and a fitted canvas wasn't fitted again after a resize while away. Left for F-722: the unreachable "Sync · …" and "Not linked" labels in `github/control-view.ts`. Toolbar zoom and going to a problem's node now count as the user's own viewport, so no resize or page change refits over them (UX-20).
- Follow-up: recapture `docs/design/screens/` and the docs screenshots once the pages of issue 132 are in.
- Follow-up: Monaco 0.57.0 never resets the native `scrollLeft` of `.editor-scrollable`, so anything that scrolls far text into view natively (a screen reader, perhaps the browser's find bar) leaves the code shifted sideways. The 80 px narrower centre exposed it in end-to-end tests, which clicked the middle of the code; they now click at its left edge. Forwarding that scroll to `editor.setScrollLeft` after `create` fixed it in a trial; not done here.
- Blockers: none new.

## 2026-12-22 · F-720: Params, Config, Metro map and Docs site as pages · Claude (maintainer-directed)
- Did: the second step of issue 132. The parameter schema, the samplesheet schema, the config files, the metro map and docs publishing each have a page, opened from the rail, Files, a problem or a link, and never a tab. A file that doesn't exist has a page that says what it is for and creates it: Create schema starts from the script's params, Create nextflow.config makes an empty one, Add metro map has the title and README option, Docs site adds only the missing files. Config lists its files. The metro map fills its page, with Map, Split and Code. The metro map and docs dialogs, the config and schema tabs, the map in the details pane, the Configuration button and F-719's interim pages are gone.
- Decisions: [ADR 0132](../adr/0132-editor-pages.md) (lists what it supersedes). View modes are kept per file, and G, S and C work on pages. Parameters without a default are `required` in a schema nf-builder creates, unless the type is optional or `Boolean` (checked on 26.10.7: a `Boolean` with no default starts as `false`). `features.json` scope change: F-318 step 2, F-319 step 1, F-712 step 5, F-715 steps 1 and 4 and F-716 steps 3 and 4 name the new places (label `scope-change`).
- For the maintainer: below 1024 px there are no pages, so the read-only view no longer shows the metro map.
- State: `pnpm check` green (623 files, 5581 tests); the full Chromium e2e suite green locally (684 passed, 2 skipped), and its F-603, F-715 and F-720 tests again after the last fix. Tests of the tabs and dialogs moved to the pages. The 38 changed or new `@visual` baselines come from PR #134's CI artifacts, viewed and committed (ADR 0021); the four of the removed dialogs are deleted.
- Review: nothing blocking. Fixed from it: focus fell to the body when undo removed the config file being shown, Samplesheet said there was none when `nextflow_schema.json` couldn't be read, and a failed schema view left Params on "Loading…". The simplifier's ten proposals were taken.
- Follow-up: F-721 should share the pull-once-per-revision code of the config, schema and module spec stores before it adds another copy. The docs screenshots and `docs/design/screens/` still show the old UI; retake them, and update their capture spec, once the last page of issue 132 is in.
- Blockers: none new.

## 2026-12-23 · F-723: metro map settings that survive regeneration · Claude (maintainer-directed)
- Did: a step of issue 132. Below the metro map a strip that can be hidden sets the title, the style (nf-core or Seqera), the legend, and each line's name and colour, one undo step each. They are stored in the `.mmd` and carried over when the workflow changes. The last picture stays while a new one is drawn.
- Decisions: [ADR 0135](../adr/0135-metro-map-settings.md) (amends ADRs 0097 and 0110). A line's settings follow its last station, not its id. While nothing leads to that station they wait in a `%% line settings:` comment. A map with settings has `workflow:<hash>` in its marker; other maps are unchanged byte for byte. The title is `manifest.name`, so Regenerate drops one typed into the map.
- State: `pnpm check` green (628 files, 5636 tests); the full Chromium e2e suite green locally (690 passed, 2 skipped), and the F-607, F-716, F-720 and F-723 tests again after the review fixes; the full oracle green with nf-metro, with four new `metro-f723-*` maps. The corpus edit test green. The ten changed or new `@visual` baselines come from PR #135's CI artifacts, viewed and committed (ADR 0021).
- Review: two blocking findings, both fixed: disconnecting and reconnecting a step lost its line's name, and the docs said Regenerate keeps a title typed by hand. A second review found that cleaning the title changed maps without settings; fixed.
- Follow-up: `readMetroFile` filters all edges per line, which may matter for the large imported maps of F-724. A process named `SUBGRAPH` gets the station id `subgraph`, which reads as a section (older than this feature).
- Upstream: nf-metro 2.1.0 can't draw a station with seven or more branches ([upstream bug 50](../research/upstream-bugs.md)).
- Blockers: none new.

## 2026-12-23 · F-721: samplesheets page · Claude (maintainer-directed)
- Did: a step of issue 132. Samplesheet in the rail opens a page for no, one or several samplesheet schemas under any file name. It lists the files a parameter uses and those none uses, and can add, link and unlink one, each one undo step. A new file starts from a record type's columns or blank, and `nextflow_schema.json` is created when missing. The config, schema, module spec and samplesheet stores share their once-per-revision pull (`apps/web/src/workspace/revision-views.ts`).
- Decisions: [ADR 0133](../adr/0133-samplesheets-page.md). Three new commands: `CreateSamplesheet`, `LinkSamplesheet` and `UnlinkSamplesheet`.
- State: `pnpm check` green (634 files, 5730 tests); the full Chromium e2e suite green locally before `main` was merged in (704 passed, 2 skipped), and the F-721 tests again after the last fixes. The corpus edit test and the oracle's new `f721-samplesheets` case green. The eight changed or new `@visual` baselines come from PR #137's CI artifacts, viewed and committed (ADR 0021).
- Review: one blocking finding, fixed: opening the file already chosen did nothing while the add form was open. Also fixed: refusals weren't shown on the page or took the focus away, and a `schema` value that isn't text couldn't be unlinked. The second review found nothing blocking; from it, a redo no longer closes an open Add samplesheet form.
- Follow-up: linking a parameter that has no `format: file-path` adds only the `schema` key. Renaming a linked schema in Files doesn't update the key that names it; the page then shows it as missing.
- Blockers: none new.

## 2026-12-23 · F-722: GitHub page · Claude (maintainer-directed)
- Did: a step of issue 132. GitHub in the rail opens a page with the changed files, the chosen file's diff beside them, and the commit form under them. The Commit and push dialog and the Changes tab are gone. The draft, the branch check and a running push live in a store per project (`apps/web/src/github/push-store.ts`), so they survive leaving the page or the project.
- Decisions: [ADR 0134](../adr/0134-github-page.md) (lists what it supersedes in ADRs 0118, 0120 to 0122 and 0125). The rules for what is pushed and refused don't change. `features.json` scope change: F-409, F-410, F-411 and F-413 name the page in place of the dialog and the tab (label `scope-change`).
- State: `pnpm check` green (626 files, 5610 tests); the full Chromium e2e suite green locally (707 passed, 2 skipped). Tests of the dialog and the tab moved to the page. The six new `@visual` baselines come from PR #136's CI artifacts, viewed and committed (ADR 0021).
- Review: one blocking finding, fixed: after an undo on the page the diff kept the old text while a push would send the new. Also fixed: a push that ended for one project cleared "branch moved" on another, Retry lost the focus, and the names of the two sides of every diff, which Monaco clears. A second review found one more, also fixed: after Retry with a blank commit message, typing a new one could press the push button. A third found nothing blocking; fixed from it: the focus could jump to Branch name while typing elsewhere, a failed branch check removed that field, and holding Enter on Retry pushed again and again.
- Blockers: none new.

## 2026-12-23 · F-724: imported metro maps · Claude (maintainer-directed)
- Did: a step of issue 132. A metro map that nf-builder didn't make is drawn in memory while its page is open, and never written. A picker chooses between several maps. "Replace with a generated map…" shows the diff first, and replaces the user's picture only when a box is ticked. A map that can't be drawn shows nf-metro's reason and Open Code.
- Decisions: [ADR 0136](../adr/0136-imported-metro-maps.md) (amends ADRs 0097, 0110 and 0132). The maintainer may change the metro map feature later, so bugs found in it are recorded in issues instead of fixed.
- State: `pnpm check` green (637 files, 5759 tests). The full Chromium e2e suite was green locally before the branch moved onto `main` and before the last simplifications; CI ran it on the final code. The four new `@visual` baselines come from PR #141's CI artifacts, viewed and committed (ADR 0021).
- Review: one blocking finding, merged unfixed at the maintainer's request: undo after replacing a picture that isn't UTF-8 fails, clears the history and loses the user's files (issue 138). The smaller findings are in issues 139 and 140.
- Follow-up: issues 138 to 140.
- Upstream: nf-metro 2.1.0 can't read a map that ends in a space or a tab ([upstream bug 51](../research/upstream-bugs.md)).
- Blockers: none new.

## 2026-12-23 · Docs home page hero and share cards · Claude (maintainer-directed)
- Did: maintainer request. The docs home page has a small canvas beside its hero text, with the headline as four connected boxes that can be dragged with a pointer or moved with the arrow keys (`apps/docs/src/components/HeroPipeline.astro`, geometry in `src/hero-pipeline.ts`). The share cards have a new design with the name large (`src/og-card.ts`): the home card, which the app page uses too, draws the same pipeline; every other page's card has its title in one box. Docs pages have `og:image:alt`.
- Decisions: the hero is a custom element without React Flow, as dragging is all it does. The cards are drawn with `sharp`, so `astro-og-canvas` is removed (open question Q22, amends ADR 0129's dependency list). The name on a card is Inter Bold, above DESIGN.md's heaviest weight for the interface, as the maintainer approved.
- State: `pnpm check` and the docs build green. Dragging by mouse, touch and keyboard checked in Chromium on the built site; no end-to-end test covers the docs site.
- Review: one blocking finding, fixed: the test for the name on the home card passed without the name. Also fixed: Alt, Ctrl or Cmd with an arrow key moved a box instead of reaching the browser, and the box labels were under 11 px on phones.
- Follow-up: the docs site has no browser tests, so nothing automatic covers the dragging.

## 2026-12-23 · F-725: a repository for an open project · Claude (maintainer-directed)
- Did: the last step of issue 132. The GitHub page of a project that isn't linked has a form that creates a repository and links the project. The first push stays with the user. Creation goes on when the page or the project is left. A repository that was created but not linked is kept for the session, so trying again never creates a second one.
- Decisions: [ADR 0137](../adr/0137-repository-for-an-open-project.md) (amends ADR 0125, supersedes ADR 0134 point 7). `features.json` scope change: a third step and more spec IDs on F-725 (label `scope-change`).
- State: `pnpm check` green (644 files, 5869 tests); the F-725, F-722 and F-413 end-to-end tests green locally after the last fixes, the full Chromium suite before them. Everything ran against a mocked GitHub. The two changed `@visual` baselines come from PR #143's CI artifacts, viewed and committed (ADR 0021).
- Review: one blocking finding, fixed: a second tab with an old project list could create repositories that could never be linked. The worker now reads the stored project again before GitHub is asked. The first fix also showed that tab the new link, which let it push its old files over the other tab's work; a refusal now changes nothing in the tab and asks for a reload. Also fixed: a failure after signing out gave no reason, "Use another repository" could lose the focus, and long repository names ran off the page.
- Follow-up: renaming a project in a second tab can let it push old files (issue 144, found by reading). If the connection drops after GitHub created the repository, the app says nothing was created (New project does too). A live check of tokens limited to selected repositories (issue 121). The screens in `docs/design/screens/` and the documentation site are retaken in a PR of their own.
- Blockers: none new.

## 2026-12-23 · Screens retaken after the editor rail · Claude (maintainer-directed)
- Did: closes the work of issue 132 (F-719 to F-725). Retook every screen in `docs/design/screens/` and the documentation site, and reprinted the style guide. New screens: Samplesheets, GitHub and Project settings. The capture spec opens the pages from the rail, and `docs/design/README.md` now says to serve the registry snapshot with the build.
- Fixed on the way, both from the canvas the rail made narrower (F-719): the minimap covered the end of the canvas toolbar in Split view at 1440 px, and the toolbar's last button was cut off in Split view at 1024 px. A canvas of 420 px or less has no minimap, and one of 235 px or less doesn't show the zoom percentage (screen readers still get it). On 300 px or less the React Flow attribution moves to the top right, off the toolbar.
- Decisions: the toolbar comes before the minimap on a narrow canvas (ADR 0138, amending ADR 0111 decision 6; UX-26 amended).
- State: `pnpm check` green. The screens come from a production build of this branch, in the sandbox's Chromium, with the registry snapshot of 22 December.
- Follow-up: issues 138 to 140 (metro map) and 144 (renaming in a second tab).
- Blockers: none new.

## 2026-12-23 · Settings cog and a clickable app name · Claude (maintainer-directed)
- Did: maintainer request. The rail's Settings icon is a cog. With a project open, the Nextflow mark and "nf-builder" in the header are one button that opens the Workflow page; below 1200 px the mark alone is the button. The welcome and read-only headers are unchanged.
- Decisions: UX-01 amended; no ADR.
- State: `pnpm check` green; the F-708, F-717, F-719 and UX-01 end-to-end tests green locally. The 57 changed `@visual` baselines come from PR #146's CI artifacts, viewed and committed (ADR 0021); only the icon changed in them.
- Review: one finding, fixed: a tooltip on the new button covered the rail's Workflow item and took its clicks, so the button has none. The button also reuses `.btn-ghost`. An F-717 test measured the header while it changed to read-only; it now waits for it.
- Follow-up: the screens in `docs/design/screens/` and the documentation site still show the old icon. Tooltips of controls at the right edge of the window ("Collapse details", "Theme") are cut off, which is older than this change.
- Blockers: none new.

## 2026-12-23 · A project's whole row opens it · Claude (maintainer-directed)
- Did: maintainer request. On the welcome page, a click anywhere on a stored project's row opens it, except on its bin. The Open button is stretched over the row, as on the start cards, so keyboard and screen reader use are unchanged.
- Decisions: UX-60 amended; no ADR.
- State: `pnpm check` green; the UX-60 end-to-end tests green locally. The card looks the same at rest, so no `@visual` baseline should change.
- Follow-up: a project's name can no longer be selected with the mouse on this card.

## 2026-12-23 · Header tooltips and a steady save label · Claude (maintainer-directed)
- Did: maintainer request. A tooltip opens below its button when it doesn't fit above, and moves sideways to stay in the window: Undo's and Redo's were above the window, and Theme's ran past its right edge. A tooltip closes when the pointer leaves, also after a click. The save label keeps the width of "Saved in this browser", so Undo and Redo no longer move 91 px while a save runs.
- Decisions: [ADR 0139](../adr/0139-tooltip-placement.md) (amends ADR 0071's Tooltips point). UX-01 amended.
- Review: two findings, both fixed: a pointer passing over a button closed the tooltip its keyboard focus had opened, and the first problem row's tooltip could open upwards, where the list cuts it off.
- Tests: seven end-to-end specs focused a button by script after mouse clicks, which isn't keyboard focus. They now press a key first or hover, with the same assertions.
- Follow-up: `e2e/layout.spec.ts` (F-207 step 2) and `e2e/palette-add.spec.ts` (F-301 UX-15, panned viewport) fail now and then in the sandbox, on `main` too.
- Blockers: none new.

## 2026-12-23 · F-726 Documentation preview and editor · Claude (maintainer-directed)
- Did: maintainer request. With docs publishing set up, the Docs site page is a preview of the site that is edited in place (UX-80 to UX-85). Edits go to `README.md`, `nextflow_schema.json` or the doc comment. Split, asked for by the maintainer during the work, shows the file of the field in use and highlights the lines it writes. New engine view `docsView` and command `EditDocs`.
- Decisions: ADR 0140 (ProseMirror used directly, nine packages; source-preserving Markdown; amends ADRs 0072 and 0132). Step 5 of F-726 was reworded before it first merged: the initial JavaScript grew by 0.9 kB gzipped, so it now says that the editors stay out of the initial bundle, not that the bundle doesn't grow.
- State: `pnpm check` green; the F-726, F-720, F-719, F-606, F-605 and F-311 end-to-end tests green locally. The ten new or changed `@visual` baselines come from PR #148's CI artifacts, viewed and committed (ADR 0021).
- Review: three blocking findings, fixed. Rewriting a doc comment dropped lines under `Input:` or `Output:` that weren't bullets, and the second of two tags with one name; the Configure form did too, before this feature. Escaping a paragraph broke its bare links. The guards against losing text had no tests that failed without them.
- Limits: a bare link is lost, not its text, when no Markdown form can keep it. Bold on part of a word next to punctuation can be saved as literal asterisks. An edited list item or table is printed again as a whole. Editing was tested in Chromium only, and not with an input method.
- Upstream: bugs 52 to 54 (nf-docs) in `docs/research/upstream-bugs.md`.
- Blockers: none new.

## 2026-12-26 · Auto-layout with fewer crossing lines · Claude (maintainer-directed)
- Did: maintainer report. Automatic layout put the nodes feeding a node's inputs in reverse order, so their lines crossed. ELK numbers ports clockwise, and the graph numbered the left side from top to bottom. It now gets each port's real position.
- Decisions: [ADR 0141](../adr/0141-elk-port-positions.md) (amends ADR 0052), with measurements on 138 real workflows.
- Tests: the read-only test in `e2e/operator-chains.spec.ts` clicks the edge out of the chain, as the one into it is now short and lies under another edge's hit area at that zoom. Same assertions.
- Review: nothing blocking. The limit for chains with several inputs is in the ADR.
- Baselines: the changed `@visual` baselines come from PR #150's CI artifacts, viewed and committed (ADR 0021); only node positions and edges changed in them.
- Follow-up: a line can still pass behind a node, because ELK's edge routes aren't used. Layouts already stored change only when the user runs Auto-layout.

## 2027-01-01 · F-727 The metro map in nf-metro's own editor (prototype) · Claude (maintainer-directed)
- Did: maintainer request. The Metro map page shows nf-metro's playground as its editor, from our own origin. Build from workflow makes a map linked to its processes. After that nothing changes the map but the user: what is new in the workflow or gone from it is listed beside the map, to be settled one by one. Large pipelines get an overview with a station for each subworkflow.
- Decisions: [ADR 0142](../adr/0142-metro-map-editor.md) (supersedes ADR 0135, amends 0097, 0110 and 0136). `features.json` scope change: F-727 added (needs the label `scope-change`). FI-50 to FI-55 amended.
- nf-metro: the embeddable page and the `process_ignore` directive are on its branch `claude/eager-volta-kf99dx`, not in a release. The vendored commit is in `vendor/nf-metro-playground/README.md`.
- Tried on: nf-core/rnaseq, sarek and fetchngs in a production build. Maps of 31, 21 and 9 stations, drawn and saved within 10 s. rnaseq's own map shows 76 differences, as it maps its processes only in part.
- Review: three blocking findings, fixed. Undoing a section's direction made the editor change the map by itself; a setting written above the marker made a built map look imported; a theme chosen in the editor was lost on a rebuild. Found in the trial and fixed: a drag was lost when the page was left within about 0.4 s.
- Oracle: `sarek-metro` now runs `validate` without `--strict`, as `rnaseq-metro` does (agreed with the maintainer): this nf-metro warns twice that it widened a section gap.
- Limits: logos aren't sent to the editor. A change not yet sent is lost when the window narrows to read-only or the tab closes at that moment. Hand edits the editor can't read are dropped by the next change, after a notice.
- Follow-up: `@visual` baselines of the metro page and its dialogs must come from CI. The screens in `docs/design/screens/` and the documentation site show the old page. Release nf-metro and move the vendored copy to it.
- Blockers: none new.
