# Plan: F-317, hover help in the Code tab

Written by the planner on 2026-11-28 from `main` at `f837314`, for the state after `feat/F-318` and `feat/F-319` merge (neither touches `apps/web/src/code/` or `popup/declaration-editor.tsx`). I changed nothing except this file. Paths are relative to the repository root.

## 0. Scope

**Steps:** (1) hover a directive in the popup's Code tab: its catalogue description and signature show; (2) hover an operator, a standard-library function and a type: each shows its catalogue entry; (3) hover help works with the keyboard and inside the modal dialog.

**In scope:** one Monaco hover provider for the `nextflow` language, so the popup's declaration model (`nf-builder-popup:`), its whole-file model (`nf-builder-popup-file:`) and the Code view's file models (`nf-builder:`, F-208) all get it; resolution in the engine worker from the pack's `catalogue/script.json`; only the hover's text crosses to the page.

**Out of scope:** lints of the unapplied draft (ADR 0069 deferred them; open point 1); completions and signature help; hover for config files (open point 5); syntax keywords with no catalogue entry (open point 2).

## 1. Findings

- **UX-43:** the Code tab has "Nextflow highlighting, inline diagnostics and hover help". **ADR 0069** moved hover help to F-317 and deferred draft lints. **ADR 0043:** the page can't load the language pack; the engine runs behind `EngineApi` (new methods amend its list). **ADR 0048:** Monaco is lazy (`apps/web/src/code/monaco.ts` already imports `hover/browser/hoverContribution.js`); **QA-01** budget; **QA-11** keyboard; **QA-30** CSP.
- **Editors:** `apps/web/src/popup/declaration-editor.tsx` creates `nf-builder-popup:/<path>#<name>` and `nf-builder-popup-file:/<path>` models, `fixedOverflowWidgets: true`, no `overflowWidgetsDomNode`, so content widgets already render inside the editor's DOM in the `<dialog>`; `apps/web/src/code/code-editor.tsx` uses `nf-builder:/<path>` models (`code/models.ts`). `code/languages.ts` `registerNextflowLanguage` runs once: the place to register one provider. The F-304 e2e already proves the find widget and context menu work inside the modal and that Esc closes a widget first, then the popup (`e2e/popup-code.spec.ts`).
- **Catalogue** (`packages/lang-2610/catalogue/script.json`, generated, ScriptCatalogue in lang-core): `directives` (41, with `signatures`), `operators` (37, `receiver` "Channel" or "Value"; `combine`, `flatMap`, `map`, `mix`, `subscribe`, `view` appear twice with different receivers), `factories` (`channel.of` …), `functions` (`file`, `files`, `tuple`, `record`, …), `constants`, `namespaces` (`log`, `workflow`, … with `members`), `types` (`Channel`, `Value`, `shim.Path`, `shim.String`, … with members), `processSections` (input, output, typed-output and stage qualifiers), `featureFlags`. Descriptions are Markdown with "[Read more](https://docs.seqera.io/…)" or nextflow.io links. No entries for syntax keywords (`process`, `workflow`, `input:`, `emit:`).
- **Context matters:** `file` is a legacy output qualifier (`processSections.outputs`) and a function (`file('x')` in a typed output); `collect` is a Channel operator and a List member. Resolution therefore uses the parsed AST, not the word alone.
- **Parsing a draft alone:** `packages/engine/src/form/declaration-text.ts` `flagPrefix(file, declaration)` and `parseDeclarationText` parse the popup's text under the file's flags (F-304).
- **e2e targets** in the `samplesheet-multiqc` template: FASTQC has `tag id` (directive) and `Path` inputs (type); MULTIQC has `reports: Bag<Path>` and `file('multiqc_report.html')` in a typed output (function); `main.nf` has `fastqc.flatMap { … }.collect()` (operators, Code view). All five names are in the catalogue (checked).

## 2. Design

- **Engine, pure:** `hoverAt(parsed, catalogue, offset)` finds the innermost AST node at `offset` and maps it, first match wins:
  1. a directive statement in a process's directive section → `directives` (agent directives in an agent);
  2. a qualifier in a legacy input/output/stage section → `processSections`;
  3. a method call or property on `channel`/`Channel` → `factories`; on a namespace (`log.info`, `workflow.projectDir`) → that namespace's `members`;
  4. a method call on a receiver → `operators` when the receiver's inferred type is a channel or value, else the member of the receiver's type; unknown receiver → every matching entry, at most three, each titled by its owner ("Channel.collect", "List.collect") (open point 3);
  5. a call with no receiver → `functions`; a bare name → `constants`;
  6. a type reference (`Path`, `Bag<Path>`, `Channel<String>`) → `types`, matching `shim.<Name>` by its short name;
  7. a feature flag (`nextflow.enable.types`) → `featureFlags`.
  When the text doesn't parse (mid-edit), a lexical fallback uses the word at the offset and the word before a `.`, and only answers when the word has one catalogue entry.
- **Result** (structured, formatted by the page): `{start, end, entries: [{title, kind, signatures: string[], description, deprecated}]}`; a signature is printed `cpus(value: Integer)`, `map(closure: Closure) -> Channel<R>` from the catalogue's parameter and return types.
- **Worker API:** `EngineApi.hover(request)`; `scope: "declaration"` parses `text` with the declaration's flag prefix from the open project's `path`; `scope: "file"` parses `text` as the file at `path`. No open project → null. Answers at most once per request; the page drops stale replies by model version.
- **Page:** `apps/web/src/code/hover.ts` registers one `monaco.languages.registerHoverProvider("nextflow", …)` from `registerNextflowLanguage`, mapping the model's URI scheme to `{path, scope}` and the result to `IMarkdownString`s (a fenced `nextflow` block per signature, then the description; deprecated entries say so). Markdown is untrusted (`isTrusted: false`, no command links); links open as Monaco does. The provider honours the cancellation token.
- **Keyboard and modal:** Monaco's Show Hover (Ctrl+K Ctrl+I; pressed again it focuses the hover) and Escape to hide it; the popup's Esc handling must close the hover first, as for the find widget. The Code tab shows a one-line hint "Ctrl+K then Ctrl+I shows help for the code at the cursor." (⌘K ⌘I on Apple platforms) (open point 4). Widgets stay in the editor's DOM (no `overflowWidgetsDomNode`).

## 3. Files

| Path | Change |
|---|---|
| `packages/engine/src/hover/hover.ts` (new) | `export interface HoverEntry { readonly title: string; readonly kind: "directive" \| "qualifier" \| "factory" \| "operator" \| "function" \| "constant" \| "namespace" \| "member" \| "type" \| "featureFlag"; readonly signatures: readonly string[]; readonly description: string; readonly deprecated: boolean }`; `export interface HoverResult { readonly start: number; readonly end: number; readonly entries: readonly HoverEntry[] }`; `export function hoverAt(file: ScriptSourceFile, catalogue: ScriptCatalogue, offset: number): HoverResult \| null`; `export function lexicalHover(text: string, catalogue: ScriptCatalogue, offset: number): HoverResult \| null`; `export function formatSignature(name: string, signature: Signature): string` (`Signature` from `@nf-builder/lang-core` `catalogue.ts`) |
| `packages/engine/src/service/types.ts`, `service/service.ts` | `export interface HoverRequest { readonly path: string; readonly text: string; readonly offset: number; readonly scope: "declaration" \| "file" }`; `EngineApi.hover(request: HoverRequest): Promise<HoverResult \| null>` |
| `packages/engine/src/index.ts` | export the types |
| `apps/web/src/engine/engine-client.ts` | `hover: (request) => race(remote.hover(request))` |
| `apps/web/src/code/hover.ts` (new) | `export function hoverTarget(uri: monaco.Uri): { path: string; scope: "declaration" \| "file" } \| null`; `export function hoverMarkdown(result: HoverResult): monaco.IMarkdownString[]`; `export function registerNextflowHover(engine: () => Pick<EngineApi, "hover">): monaco.IDisposable` |
| `apps/web/src/code/languages.ts` | call `registerNextflowHover(getEngine)` once in `registerNextflowLanguage` |
| `apps/web/src/popup/code-tab.tsx` | the keyboard hint; Esc order checked (no change expected in `declaration-editor.tsx`) |
| `e2e/popup-hover.spec.ts` (new), `e2e/popup.ts` | helper `hoverWord(page, editor, word)` |
| Docs | UX-43 sentence on keyboard access (if open point 4 lands), new ADR amending ADR 0043's API list, `docs/adr/README.md` |

## 4. Tests (write first)

### 4.1 Engine (`pnpm --filter @nf-builder/engine test`), `test/hover/hover.test.ts` (samplesheet-multiqc and hello-world sources)
- "F-317 step 1 UX-43: `tag` in FASTQC's directives gives the directive's description and `tag(value: …)` signatures".
- "F-317 step 2: `flatMap` and `collect` on the fastqc channel give the Channel operator entries".
- "F-317 step 2: `file` in a typed output is the function; `file` in a legacy output is the qualifier".
- "F-317 step 2: `Path`, `Bag` in `Bag<Path>` and `Channel` give their type entries (`shim.` names shortened)".
- "F-317: `channel.of` is the factory; `log.info` the namespace member; `projectDir` the constant; `nextflow.enable.types` the feature flag".
- "F-317: a receiver of unknown type lists each matching entry with its owner, at most three".
- "F-317: whitespace, comments, strings, local variables and keywords give null".
- "F-317: an unparseable draft falls back to the word; an ambiguous word gives null".
- `test/service/hover.test.ts`: "F-317 ADR-0043: `hover` with scope declaration uses the file's flags; scope file parses the sent text; no project gives null".

### 4.2 Web (`pnpm --filter @nf-builder/web test`)
- `test/code-hover.test.ts`: "F-317: `hoverTarget` maps nf-builder, nf-builder-popup and nf-builder-popup-file URIs; other schemes give null"; "F-317 UX-43: `hoverMarkdown` gives one fenced nextflow block per signature, then the description, untrusted"; "F-317: a cancelled request or a changed model version returns null".

### 4.3 End-to-end (`pnpm test:e2e -- --grep F-317`), `e2e/popup-hover.spec.ts` (Chromium; one test tagged for Firefox and WebKit if the smoke budget allows)
- "F-317 step 1 UX-43: hovering `tag` in FASTQC's Code tab shows its description and signature": from samplesheet-multiqc; open FASTQC's popup on Code; move the mouse over `tag`; `.monaco-hover` contains the catalogue's first sentence and `tag(`.
- "F-317 step 2 UX-43: `file` and `Path` in MULTIQC's Code tab, and `flatMap` in main.nf's Code view, show their entries".
- "F-317 step 3 QA-11 UX-43: with the cursor on `tag`, Ctrl+K Ctrl+I shows the hover; Esc hides it and the popup stays open; a second Esc follows the popup's usual Esc": inside the modal, `document.elementFromPoint` at the hover's centre is inside `.monaco-hover` (top layer, not clipped).
- "F-317 QA-30: hover logs no CSP violation and no console error".

## 5. Tasks

Branch `feat/F-317`, after F-318 and F-319 merge (can start before: no overlap with them). `pnpm format && pnpm check` before each commit.

1. **Resolver.** `hover.ts`, `formatSignature`, tests 4.1 (resolver part). Done: `pnpm --filter @nf-builder/engine test && pnpm check`.
2. **Worker method.** `EngineApi.hover`, service test, `engine-client.ts`. Done: `pnpm --filter @nf-builder/engine test && pnpm --filter @nf-builder/web test`.
3. **Provider.** `code/hover.ts`, registration, hint, web tests. Done: `pnpm --filter @nf-builder/web test`, `pnpm test:e2e -- --grep "F-304|F-208"`.
4. **End-to-end.** Done: `pnpm test:e2e -- --grep F-317`, `pnpm smoke`, `pnpm build && pnpm check:budget && pnpm check:hosts` (QA-01; the docs links are links, not fetches, IO-41).
5. **Records:** ADR, UX-43 if changed, `features.json`, `progress.md`, delete this plan. Done: `pnpm check`.

## 6. Open points

1. **Draft lints** (ADR 0069 deferred them; the F-317 note invites planning them here). They need a what-if model in the worker. Recommend a separate feature (M3, depends on F-304; `scope-change`), not this branch. Alternative: add it here (larger branch, touches the model).
2. **Keywords.** The feature text says "or keyword" but the catalogue has no keyword entries and the steps don't test them. Recommend: keywords answer only where the catalogue covers them (process section qualifiers, feature flags, namespaces such as `workflow`); plain syntax keywords show nothing; record it in the ADR. Alternative: a hand-written keyword table in the pack (new content to keep in step with docs.seqera.io).
3. **Ambiguous members.** Recommend AST plus the projection's inferred channel/value type, else up to three owner-titled entries. Alternative: always show only the Channel operator.
4. **Keyboard access.** Monaco's chord Ctrl+K Ctrl+I is not discoverable. Recommend the chord plus the one-line hint in the Code tab (and the Code view's existing help, if any). Alternative: an extra single-key binding (risks clashing with browser and screen-reader keys).
5. **Config files.** The provider is registered for `nextflow` only; config models use another language id. Recommend leaving config hovers to a later feature (the config editor already shows option docs, F-601).
6. **Code view share.** Recommend in scope (one provider, no extra cost), tested by the operator e2e. Alternative: popup only, by scheme filter.

**Decide and record (AGENTS.md):** a new `EngineApi` method amends ADR 0043's API list, so a new ADR `Accepted (agent)`. Spec: UX-43 unchanged unless open point 4 adds the shortcut (then also UX-70). No new dependency, no package-boundary change (Monaco and the engine are already where they are), no stored or exported format, no workflow change. A new feature for draft lints (open point 1) is a `features.json` addition (`scope-change` label).

## Settled (orchestrator, 2026-11-28)

Every recommendation in the open points is accepted. Each feature takes the next free ADR number when it lands.
Draft lints (deferred by ADR 0069) become a new feature in v0.1, added in F-317's PR (`scope-change`), not part of F-317. Plain syntax keywords show no hover; record it in F-317's ADR.
