# Plan: F-321 draft lints in the popup's Code tab

Written by the planner on 2026-11-29 from `main` at `f7bd905`. `feat/F-306` (legacy Configure, ADR 0081) and `feat/F-308` (canvas, ADR 0080) were in flight. Paths are relative to the repository root.

## 0. Scope

**In scope:** a read-only what-if check of the Code tab's draft in the worker; its findings as Monaco markers and one problem line; the call sites the draft would break named with their file and line; Apply unchanged (ADR 0069: applied as written, never blocked by lints).

**Out of scope:** lints in Configure (the form is rendered through `declarationText`, then checked only once the code is touched); quick fixes in the popup; the Code view's own lint markers (F-208 shows parse problems only; not asked here).

**Branch timing.** Start after F-306 merges: both change `apps/web/src/popup/popup-store.ts`, and F-306 extends `parseDeclaration` and `ReplaceDeclaration` to legacy processes, which this feature reuses as is. F-308 overlaps only on `packages/engine/src/index.ts` exports.

## 1. Findings

- **Gap for step 1 (open point 1).** No diagnostic says a name is unknown. `packages/lang-2610/src/lints/codes.ts` has no code for nf-lang's "`x` is not defined" (`VariableScopeVisitor`); only `agent-output` claims the `eval`/`env` case. The scoping rules already exist in the engine (`packages/engine/src/projection/free-variables.ts`, checked against lint by the free-variable probe tree, F-108) but only for workflow statements.
- Step 2 works with existing codes: an input renamed in Code leaves a `null` argument (`null-argument`, ADR 0069); an input type change makes `GREET('world')` a `type-mismatch` (`packages/lang-2610/src/lints/types.ts`).
- `createDiagnoser` (`packages/engine/src/diagnostics/diagnose.ts`) is lazy per file over a `ProjectModel` and a `Projector`; nothing in it writes. `ProjectModel` (`packages/engine/src/model/project.ts`) has no copy; building a new one re-parses every file (too slow for sarek, QA-04).
- `applyCommand` + `commit` (`packages/engine/src/edit/apply.ts`) run on any `EditState`, as `declarationText` already does on a scratch state.
- The Apply path for a Code edit is built on the page (`canvas-store.ts` `editDeclarationText`): rename to the text's name, `replaceDeclaration`, a later Configure rename, a module `moveFile`.
- Markers: `declaration-editor.tsx` sets parse problems under owner `nf-builder-popup`; `apps/web/src/code/markers.ts` has `problemsToMarkers` only.
- `e2e/engine-worker.spec.ts` (F-113 step 2) proves the parser and catalogue are worker-only from the build manifest; the lints chunk is not checked yet.
- Next free ADR on `main`: 0079 is the last; F-308 takes 0080, F-306 0081, so this is **0082** (check at landing).

## 2. Design

**Fork.** `ProjectModel.fork()` copies the maps and the tree and shares the parsed files and file models (they are not mutated after `#remodel` builds them). `fork().setFile(...)` re-parses one file and re-models its dependants, as an edit does.

**What-if** (`packages/engine/src/diagnostics/draft.ts`), run inside the service's `serial` queue:
1. `codeTarget` and `parseDeclarationText` as `parseDeclaration` does; text that doesn't parse returns the same `does-not-parse` refusal (the page already shows those).
2. Fork the model into a scratch `EditState`. Apply, with `commit` after each: `renameDeclaration` when the text's name differs, then `replaceDeclaration`. A refusal (for example a pipe-fed call) is returned as `refused`, the message Apply would give. The trailing Configure rename and `moveFile` are skipped (open point 4).
3. A fresh `Projector` and `Diagnoser` over the fork. Report:
   - `draft`: every diagnostic of the declaration's file inside the declaration's new `itemSpan`, ranges rebased to the draft text (offsets and 1-based line and column of the text);
   - `calls`: for each file holding a call of the declaration (`declarationCalls` on the fork), the diagnostics inside the top-level items holding a call that are **new** against the live diagnoser's for the same file (multiset of `code` + `message` per item; open point 3).
4. Nothing touches `open.state`, the revision, the history or the memo. Suggestions are dropped from `calls` but kept as hints in `draft` (open point 5).

**Page.** `CodeDraft` gains `lints: DraftLints`. In `popup-store.ts`, after a `check()` that is valid and touched, call `draftDiagnostics` (one in flight; a result for older text, or another popup generation, is dropped; text equal to `original` clears at once). `CodeTab` passes `lints.draft` to the editor and shows one problem line when there is no parse message:
- a call problem first: "Apply would break the call in main.nf, line 6: <message>" (+ " (and N more)");
- else the first draft error or warning: "Line 3: <message>".
Markers use owner `nf-builder-popup-lints`, so parse markers and lint markers never overwrite each other. Apply stays enabled.

## 3. Files

**Create**
- `packages/engine/src/diagnostics/draft.ts`:
  ```ts
  export interface DraftCallProblem { readonly path: string; readonly line: number; readonly column: number; readonly severity: DiagnosticSeverity; readonly code: string; readonly message: string }
  export interface DraftLints { readonly draft: readonly Diagnostic[]; readonly calls: readonly DraftCallProblem[]; readonly refused: string | null }
  export function draftLints(options: { state: EditState; catalogue: Catalogue; lints: PackLints; registry: readonly RegistryFolder[]; legacyOperators?: LegacyOperators; baseline: Diagnoser; at: FormAddress; text: string }): DraftLints;
  ```
- Tests: `packages/engine/test/diagnostics/draft.test.ts`, `packages/engine/test/service/draft-diagnostics.test.ts`, `e2e/popup-lints.spec.ts`.
- `docs/adr/0082-draft-lints.md` (amends ADR 0043's API list and ADR 0069's "deferred" line).
- If open point 1 is answered "in F-321": `packages/engine/src/diagnostics/undefined-names.ts`, its test, an `undefined-name` code in `packages/lang-2610/src/lints/codes.ts` (origin `model`, `lintPattern: /^`[^`]+` is not defined$/`), and oracle cases (section 6).

**Change**
- `packages/engine/src/model/project.ts`: `fork(): ProjectModel`.
- `packages/engine/src/service/types.ts`: `DraftDiagnosticsRequest { at: FormAddress; text: string }`, `DraftDiagnosticsResult = { revision: number } & DraftLints`, `EngineApi.draftDiagnostics(request): Promise<DraftDiagnosticsResult | EngineRefusal>`.
- `packages/engine/src/service/service.ts`: the method (`guarded`, read-only).
- `packages/engine/src/index.ts`: exports.
- `apps/web/src/engine/*` client and worker bridge, if methods are listed by name there (check how `hover` was added).
- `apps/web/src/popup/popup-store.ts`: `CodeDraft.lints`, the chained check.
- `apps/web/src/popup/code-tab.tsx`: `lints` prop, the problem line.
- `apps/web/src/popup/declaration-editor.tsx`: `diagnostics` prop, second marker owner.
- `apps/web/src/code/markers.ts`: `diagnosticsToMarkers(list, lines)` (severity error, warning, info for suggestion).
- `apps/web/src/popup/edit-popup.tsx`: pass the new props.
- `e2e/engine-worker.spec.ts`: also assert `lang-2610/src/lints/index.ts` is in no page chunk.
- `docs/spec/ux.md` UX-43 (one clause: draft lints and the call-site line, ADR 0082), `docs/spec/architecture.md` if it lists the worker API, `docs/adr/README.md`, `docs/plan/features.json` (`passes`, note), `docs/plan/progress.md`.

## 4. Tests (write first; each fails on `main`)

Fixture: `tools/oracle/cases/f303-configure-start` (GREET with `name: String`, called as `GREET('world')` in `main.nf` line 6).

**`packages/engine/test/model/project.test.ts`**
- "F-321 fork": `setFile` on a fork re-parses only that file (trace), and the original's text, models and `dependants` are unchanged.

**`packages/engine/test/diagnostics/draft.test.ts`** (`pnpm --filter @nf-builder/engine test`)
- "F-321 step 1 UX-43": `${nam}` in GREET's script gives one `undefined-name` diagnostic whose range is on the draft's own line and column of `nam`.
- "F-321 step 2 UX-43": `name: Integer` gives a `calls` entry `{path: "main.nf", line: 6, code: "type-mismatch"}`; renaming the input gives `null-argument` on the same call.
- "F-321 step 2 ADR-0069": a pipe-fed caller with an input change gives `refused` with `ReplaceDeclaration`'s message, and no `calls`.
- "F-321 UX-43": a problem the call already had before the draft is not in `calls`; diagnostics of other declarations in the same file are not in `draft`.
- "F-321 step 3": the original text gives empty `draft` and `calls`.
- "F-321 UX-43": a draft renaming the process still checks the call sites (rename then replace).

**`packages/engine/test/service/draft-diagnostics.test.ts`**
- "F-321 step 1 AR-30": after `draftDiagnostics`, the revision, every file's text and `history` status are unchanged, and a following `diagnostics()` equals the one before.
- "F-321 UX-44": unparseable text gives `does-not-parse` with the same problems as `parseDeclaration`; no project gives `no-project`.

**`apps/web/test/popup-store.test.ts`**
- "F-321 step 1": a valid touched check calls `draftDiagnostics` and stores its lints; a result for older text is dropped.
- "F-321 step 2 ADR-0069": with `calls` set, `canApply` is true and Apply sends the same group as before.
- "F-321 step 3": text back to `original` clears the lints without a worker call.

**`apps/web/test/code-tab.test.tsx`**
- "F-321 step 2 UX-43": the status line reads "Apply would break the call in main.nf, line 6: …"; with only draft errors it reads "Line <n>: …"; a parse message wins over both.

**`apps/web/test/markers.test.ts`**
- "F-321 UX-43": `diagnosticsToMarkers` maps ranges and severities.

**`e2e/popup-lints.spec.ts`** (`pnpm test:e2e -- --grep F-321`)
- "F-321 step 1 UX-43": type `${nam}` in GREET's Code tab: a marker on that line and the problem line appear; `storedFiles` and `historyStatus` are unchanged.
- "F-321 step 2 UX-43 ADR-0069": change `name: String` to `name: Integer`: the line names `main.nf` and line 6; Apply applies the text as written, as one undo step.
- "F-321 step 3 ADR-0043": undo in the editor: the markers and the line clear.
- "F-321 QA-30": no CSP violation or console error.

**`e2e/engine-worker.spec.ts`**
- "F-113 step 2 …" gains the lints chunk check (named "F-321 step 3 ADR-0043" as a separate test if the maintainer prefers not to touch the F-113 test).

## 5. Tasks (one builder run each)

1. `ProjectModel.fork()` and its test. Check: `pnpm --filter @nf-builder/engine test -- project`.
2. (Only if open point 1 says so) `undefined-name`: code in the pack, engine pass over every Nextflow file using `free-variables.ts` rules plus catalogue globals, oracle cases `f321-undefined-name` (`expect: error`) and a lint-clean negative. Check: `pnpm --filter @nf-builder/engine test -- undefined`, `pnpm oracle`, `pnpm test:corpus` (parity report must not lose matches).
3. `draft.ts` with `draft.test.ts`. Check: `pnpm --filter @nf-builder/engine test -- draft`.
4. `EngineApi.draftDiagnostics`, service test, exports, worker bridge. Check: `pnpm --filter @nf-builder/engine test -- service/draft` and `pnpm check`.
5. `diagnosticsToMarkers`, store lints, Code tab line, editor markers, web tests. Check: `pnpm --filter @nf-builder/web test`.
6. `e2e/popup-lints.spec.ts` and the manifest check. Check: `pnpm test:e2e -- --grep "F-321|F-113"` (with `PW_CHROMIUM_EXECUTABLE` set).
7. ADR 0082, spec clause, README, progress, features. Check: `pnpm check`.

## 6. Oracle cases

The feature writes no Nextflow to projects. Only if task 2 is in scope: `tools/oracle/cases/f321-undefined-name/` (GREET's script reads `${nam}`; `lint: {expect: error, errors: ["`nam` is not defined"]}`) to pin the message our code must match. The step 2 `type-mismatch` message is already matched by `lintPattern`; add `f321-type-change` (`name: Integer`, `expect: error`) only if no existing case covers a literal argument against a typed input (check `cases.yaml` first).

## 7. Open points (none decided here)

1. **No "unknown name" diagnostic exists, so step 1 can't pass on existing lints.** Options: (a) add `undefined-name` in F-321 (task 2): an engine-computed code like `include-target`, origin `model`, reusing `free-variables.ts`; (b) a new feature F-322 "undefined-name lint" that F-321 depends on (`scope-change` label). **Recommend (b):** it is a whole-project lint with its own corpus parity (`pnpm test:corpus` compares it with `nextflow lint` on every pinned pipeline, and process bodies, closures and GStrings are wider than F-108's workflow-statement rules), so it should not ride inside a popup feature. Steps 2 and 3 of F-321 can land first only if a feature may pass partially, which it can't, so F-321 waits for F-322.
2. **New engine API method** amends ADR 0043 (the feature note asks for its own ADR): ADR 0082 `Accepted (agent)`. Recommend `draftDiagnostics({at, text})`, read-only, in the serial queue.
3. **Which call-site problems count.** Recommend only new ones against the live project (by item, `code` + `message`), so a call broken before the draft isn't blamed on it.
4. **What the what-if applies.** Recommend rename-to-text-name plus `ReplaceDeclaration` only; the later Configure rename and module `moveFile` don't change what lints find (imports follow the move), and the move needs the page's folder logic.
5. **Severities.** Recommend markers for errors, warnings and suggestions (suggestions as Monaco info); the problem line and `calls` only for errors and warnings, so `undocumented-*` doesn't fill the line.
6. **Cost on large projects.** The what-if shares the worker's serial queue with hover and parse checks. Recommend one in flight from the page, run only after a valid parse check, and a note in the ADR; add a bench row only if `pnpm bench` shows the edit p95 (QA-04) moving.
7. **UI copy** (British English, sentence case): "Apply would break the call in <file>, line <n>: <message>" and "Line <n>: <message>". Recommend as written; the maintainer may prefer naming the caller workflow too.

## Settled (orchestrator, 2026-11-29)

All the open points' recommendations are accepted, and the step 1 gap is settled as option (b).
- **Undefined names.** The lint becomes its own first-release feature, **F-324** "undefined-name lint". It is checked against `nextflow lint` on the corpus, and F-321 depends on it. F-322 is taken by Migrate to typed (F-306 PR) and F-323 by the records, functions and includes forms (F-305 PR). F-324 is added in its own PR (`scope-change`) with an ADR.
- **Order.** F-321 starts after F-306 and F-324 merge.
- **ADR number.** Re-check it at landing.
