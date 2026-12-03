# Plan: F-323 record, function and include Configure (UX-41, UX-43, FI-31, AR-21)

Written by the planner on 2026-12-03 from `main` at `3a4be87` (F-305 merged). `feat/F-321` and `feat/F-322` are in flight in their own worktrees. Paths are relative to the repository root.

## 0. Scope and overlap

**In:** forms for a record, a function and an include; `UpdateDeclaration` for records and functions; a new `UpdateInclude`; the function call-site rule; an Edit button on record, function and include rows of the file details Declarations list; the Code tab for the three (the command already works, the popup can't open them yet).

**Out:** enums, agents, and Edit on params and output rows (open point 1); function doc comments (kept as written, open point 4); parameter defaults (kept as code rows); rewriting `x.field` reads on a field rename.

**Overlap with F-322:** both add a command kind to `packages/lang-core/src/edit.ts` (`EditCommand`, `EDIT_COMMAND_KINDS`), `packages/engine/src/edit/apply.ts`, `history/labels.ts`, the label, apply and harness tests, and touch `apps/web/src/popup/edit-popup.tsx` and `popup-store.ts`. Whichever lands second rebases; append the new kind at the end of the list in both. F-321 touches the Code tab only.

## 1. Findings (checked on 26.10.7 with the pinned dist, scratch trees only)

- `docs/reference/syntax.mdx` (v26.10.7): include `include { a ; b as c } from './x'`; **records and enums can't be aliased**; `params` and `workflow` entries **must** be aliased. Function `def f(a: T, b: U) -> R { ... }`; record `record R { id: String ... }`. The grammar also allows `name: T = default` and legacy `def T x` parameters, and `T f()` legacy return types; the reference documents neither.
- `include { Sample as Smp }` lints with "Included types cannot be aliased".
- A typed function called with `null` for a new non-nullable parameter (`greet('x', null)`) lints clean and runs. So "append `null`" holds for functions as for processes.
- **Function overloads are legal**: two `def greet` of different arity lint and run. `model.declarations.get(name)` sees one.
- A renamed record field: reads on an untyped `record(...)` value (`sample.id`) **still lint clean**; a read on a value typed with the record (`s: Sample`, `${s.id}`) gives "Unrecognized property `id` for type Sample". The form's note must say so, not promise lint catches every break.
- The scratch trees in section 4 (start and edited) lint clean and run (`run`, no processes, so `-stub` is the same).
- Code paths: `formAt` refuses `include` addresses and `declarationFormOf` returns null for records and functions, so the popup can't open them. `ReplaceDeclaration` already replaces records, functions and includes (an include by its index among the file's `Include` items). `renderCodeText` applies the form in a scratch copy holding one file, so an include's source can't resolve there: form-to-text for an include must be a pure rewrite (like `rewriteStatement`), not the command. `callSiteEdits` (`update-common.ts`) does the reorder, drop and `null` rule and refuses piped uses; a call **inside the function itself** (recursion) would give two edits to the same item. `renameDeclaration` already handles `Function` and `Record`. The web's `editDeclaration` calls `moveParts` (module folder move) on a rename; it must not for records and functions.

## 2. Types and commands

`packages/lang-core/src/declaration-form.ts`:
```ts
export type FormSection = ... | "fields" | "parameters" | "returnType" | "body" | "source" | "entries";

/** A record field: `name: Type`, the type with its `?`. A field with no type reads with type "" (refused on Apply). */
export interface RecordFieldRow { readonly origin: number | null; readonly name: string; readonly type: string }
export interface RecordForm { readonly kind: "record"; readonly name: string; readonly fields: readonly RecordFieldRow[] }

/** A parameter `name` or `name: Type` (type with `?`, "" for untyped); `def`, legacy-typed or defaulted parameters are code rows. */
export type FunctionParamRow =
  | { readonly origin: number | null; readonly kind: "named"; readonly name: string; readonly type: string }
  | CodeRow;
export interface FunctionForm {
  readonly kind: "function";
  readonly name: string;
  readonly params: readonly FunctionParamRow[];
  /** The `-> Type` text, "" for none. Read-only when the function has a legacy return type (`String f()`). */
  readonly returnType: string;
  readonly legacyReturn: boolean;
  /** The body between the braces, dedented as the process script is. */
  readonly body: string;
}

export interface IncludeEntryRow { readonly origin: number | null; readonly name: string; /** "" for none. */ readonly alias: string }
export interface IncludeForm {
  readonly kind: "include";
  readonly source: string;
  /** A registry module reference or a `plugin/` source: the source is shown, not edited (open point 2). */
  readonly sourceReadOnly: boolean;
  readonly entries: readonly IncludeEntryRow[];
}

export type DeclarationForm = ... | RecordForm | FunctionForm | IncludeForm;
// formName: also "record" and "function"
```

`packages/lang-core/src/edit.ts`:
```ts
/** Rewrite the include at `index` (among the file's includes) from its form (F-323, AR-21). */
export interface UpdateInclude { readonly kind: "updateInclude"; readonly path: string; readonly index: number; readonly form: IncludeForm }
```
Add to `EditCommand` and append `"updateInclude"` to `EDIT_COMMAND_KINDS`. Records and functions **extend `UpdateDeclaration`** (no new kinds): its doc comment and the dispatcher name them. A rename is `RenameDeclaration` in the same group, as for processes.

**Rules**
- **Record** (`update-record.ts`): fields add, rename, retype, reorder, remove; unchanged rows keep their node and comments (origin scheme). Refused on the row: empty or invalid name, duplicate, empty type. A rename rewrites nothing else (`x.field` reads stay; the form shows "Renaming a field doesn't change the code that reads it. Lint reports reads of values typed as this record."). At least one field? The grammar allows none; allow it.
- **Function** (`update-function.ts`): params as rows, `returnType`, `body`. Code rows are kept as written and keep their place. A param renamed while the body is unchanged renames its uses in the body (`renameUses`, as `updateProcess` does). The new text is parsed under the file's flags (`refuseParseProblems`, parts `parameters.N.type`, `returnType`, `body`). **Call sites:** `callSiteEdits(state, path, name, { origins, inputCount: params.length, outputs: new Map(), fix: "change its parameters in the Code tab" })` with `origins` from the rows' `origin` (code rows keep their index). Refused, with nothing changed, when the parameters changed and: the file declares another function of that name (overload: "greet has more than one definition in lib/x.nf; edit it in the Code tab"), a call sits in the function itself (recursion), or a use is piped (the existing refusal). A call with a trailing closure outside the parentheses: builder adds a test; if `remapArguments` would move the closure, refuse it the same way.
- **Include** (`update-include.ts`, exporting `rewriteInclude(file, include, form): Include` for the Code tab and `updateInclude(state, command): TextPatch[]`):
  - The new source must resolve (`rules.scriptInclude` gives a parsed `file`) and declare every entry; else refused on `source` or `entries.N.name`. A read-only source can't change (refused on `source`).
  - Alias change (including adding or clearing one): the old local name's uses in the file are renamed (the reference walk of `rename.ts`: bare calls, variables, type names; extract it to a shared helper). Refused: an alias on a record or enum entry ("Records and enums are included under their own name"); no alias on a `params` or `workflow` entry; a local name already bound in the file (declaration or other entry); a swap of two local names is applied at once.
  - Add an entry: the source must declare it and its local name must be free. Remove an entry: refused if its local name is used in the file, naming the line ("loud is still used on line 9"). No entries left: refused ("An include needs at least one entry. Delete it in the Code tab.").
  - Unchanged entries keep their text; the include is reprinted by the printer.
- **Addresses and entry point:** `OutlineItem` (`packages/engine/src/details/types.ts`) gains `readonly at: FormAddress | null`, set by `fileOutline` (`details/outline.ts`): `{kind:"declaration", path, name}` for a parsed record or function that is the only declaration of its name, `{kind:"include", path, index}` for an include; null otherwise. `formAt` reads the three forms (`read-declarations.ts`); `formCommand` maps an include address to `UpdateInclude`; `formTitle` gives "Edit record Sample", "Edit function greet", "Edit include".
- **Code tab:** `parseCodeText` and `renderCodeText` (`code-text.ts`) handle the three: a record or function is parsed alone and its form read back; form to text applies `UpdateDeclaration` to the declaration alone (no call sites, as for processes); an include uses `rewriteInclude` without the resolve checks (they run on Apply).

## 3. Files

**Create**
- `packages/engine/src/form/read-declarations.ts`: `recordForm(file, d: RecordDef): RecordForm`, `functionForm(file, d: FunctionDef): FunctionForm`, `includeForm(file, d: Include, target: IncludeTarget): IncludeForm`.
- `packages/engine/src/edit/commands/update-record.ts`: `updateRecord(state, path, file, d: RecordDef, form: RecordForm): TextPatch[]`.
- `packages/engine/src/edit/commands/update-function.ts`: `updateFunction(state, path, file, d: FunctionDef, form: FunctionForm): TextPatch[]`.
- `packages/engine/src/edit/commands/update-include.ts`: as above.
- `apps/web/src/popup/record-form.tsx`, `function-form.tsx` (body is a plain text area), `include-form.tsx`: `export function RecordForm(props: { form: RecordForm; onChange(f: RecordForm): void; problems: readonly FieldProblem[] }): JSX.Element`, same shape for the other two.
- `tools/oracle/cases/f323-forms-start/`, `f323-record-read-broken/`; `f323-forms/` written by the golden.
- `e2e/declaration-forms.spec.ts`.
- ADR `docs/adr/0085-record-function-include-configure.md` (or the next free number at landing; F-322 may take 0085), listed in `docs/adr/README.md`.

**Change**
- `packages/lang-core/src/declaration-form.ts`, `edit.ts` (section 2).
- `packages/engine/src/form/read-form.ts` (`declarationFormOf` for `Record` and `Function`; `formAt` for `include`), `form-command.ts`, `code-text.ts`, `edit/commands/update-declaration.ts` (dispatch), `edit/commands/rename.ts` (extract the reference walk), `edit/apply.ts`, `history/labels.ts` ("Edit include"), `details/outline.ts`, `details/types.ts`, `index.ts` exports.
- `apps/web/src/popup/configure-form.tsx` (three cases), `popup-store.ts` (`draftProblems` for the three), `apps/web/src/canvas/canvas-store.ts` (`editDeclaration`: no `moveParts` for records and functions), `apps/web/src/details/file-details.tsx` (an Edit button per row with `at`, beside the reveal button, not rendered in read-only; opens `openPopup({ at, opener })`).
- `docs/spec/ux.md` UX-41 (record, function, include clauses) and UX-43 (Code tab for them), `docs/spec/files.md` FI-31 (Edit button clause), `docs/spec/architecture.md` AR-21 (`UpdateInclude`; `UpdateDeclaration` covers records and functions).
- `packages/engine/test/edit/harness.ts`: generators for `updateInclude` (alias added to a function entry, or an entry removed when unused) and `updateDeclaration` on records and functions; `PRELUDE`: `updateInclude: ["createFunction", "addInclude"]` (or `addInclude` alone if it reaches a function), keep `updateDeclaration: ["createProcess"]` and add record and function picks from `createRecord`/`createFunction` trees.
- `docs/plan/features.json` (`passes`, notes), `progress.md`.

## 4. Oracle cases (`tools/oracle/cases/cases.yaml`, `sources`: `v26.10.7/docs/reference/syntax.mdx`)

| Case | Tree | `lint` | `run` |
|---|---|---|---|
| `f323-forms-start` (checked) | `lib/samples.nf`: enum `Kind`, record `Sample {id: String, kind: Kind}`, `greet(name: String) -> String`, `shout(text: String) -> String`, `whisper(text: String) -> String`; `main.nf`: `include { greet ; shout as loud ; Sample ; Kind } from './lib/samples.nf'`, an entry workflow with `sample = record(id: 'S1', kind: Kind.PAIRED)`, `println greet(sample.id)`, `println loud('hi')` | `{expect: ok, clean: true}` | `{expect: ok}` |
| `f323-forms` (golden; checked as the variant) | record `Sample {name: String, kind: Kind?, lanes: Integer}` (id renamed, kind retyped, lanes added); `greet(name: String?, excited: Boolean?) -> String?` with body `excited ? "Hello, ${name}!" : "Hello, ${name}."`, its call `greet(sample.id, null)`; include `{ greet ; shout as yell ; Kind ; whisper }` with `yell('hi')` (Sample removed and whisper added, both unused: an unused include entry isn't reported, as `Sample` in the start tree shows) | `{expect: ok, clean: true}` | `{expect: ok}` |
| `f323-record-read-broken` (checked) | the `f323-forms` lib plus a typed process `SHOW(s: Sample)` with `"echo ${s.id}"`, called with `record(name: 'S1', kind: Kind.PAIRED, lanes: 1)` | `{expect: error, errors: ["Unrecognized property `id` for type Sample"]}` | none |

The golden's exact layout comes from the printer; the builder reruns `pnpm oracle --case f323-forms` after writing it. (The checked variant also called `whisper('HI')`; it lints and runs either way.)

## 5. Tests (write first; each fails on `main`)

Engine (`pnpm --filter @nf-builder/engine test`):
- `test/form/read-declarations.test.ts`: "F-323 UX-41: a record reads as fields with types"; "F-323 step 2 UX-41: a function reads params, return type and body; legacy-typed, def and defaulted params are code rows; a legacy return type is read-only"; "F-323 step 3: an include reads source and entries; a registry module source is read-only".
- `test/edit/update-record.test.ts`: "F-323 step 1 UX-41 AR-21: adding a field, renaming another and changing a type keeps untouched fields' text and comments and doesn't rewrite `x.field` reads"; "F-323 step 1: an empty type or a duplicate name is refused on its row".
- `test/edit/update-function.test.ts`: "F-323 step 2 AR-21: a new parameter appends `null` at every call, in the file and in includers, aliased or not"; "F-323 step 2: reordering and removing parameters remaps and drops arguments"; "F-323 step 2: a renamed parameter is renamed in an unchanged body"; "F-323 step 2: return type and body change"; "F-323 step 2: legacy-typed parameters stay code rows and keep their text"; "F-323 step 2: a piped use, an overload and a recursive call refuse a parameter change and change nothing".
- `test/edit/update-include.test.ts`: "F-323 step 3 AR-21: changing an alias renames the uses in the file"; "F-323 step 3: adding an entry the source declares; removing an unused one"; "F-323 step 3: removing a used entry refuses naming its line"; "F-323 step 3: a source that doesn't resolve, or doesn't declare an entry, refuses on source or the entry"; "F-323 step 3: aliasing a record refuses; a params or workflow entry keeps an alias; a clashing local name refuses"; "F-323 step 3: a registry source can't change".
- `test/edit/oracle-goldens.test.ts`: "F-323 steps 1 to 3 UX-41: f323-forms-start plus one record, one function and one include edit equals oracle case f323-forms".
- `test/service/blocks-code.test.ts` (or a new `declarations-code.test.ts`): "F-323 step 4 UX-43: the Code tab parses, formats and renders a record, a function and an include; the wrong kind is refused".
- `test/details/outline.test.ts`: "F-323 FI-31: record, function and include items carry a form address; an overloaded function and other kinds carry none".
- `test/form/form-command.test.ts`: "F-323 step 4 AR-21: an include address gives UpdateInclude; record and function forms give UpdateDeclaration; titles".
- `test/history/labels.test.ts`, `test/edit/apply.test.ts`: the new kind's entries (their every-kind checks fail until added).
- Property harness (`pnpm test:corpus` runs `edit.corpus.ts`): `updateInclude` accepted at least once on the fixed examples.

Web (`pnpm --filter @nf-builder/web test`):
- `test/file-details.test.tsx`: "F-323 FI-31: record, function and include rows have an Edit button that opens the popup at their address; read-only renders none".
- `test/block-forms.test.tsx`: "F-323 UX-41: the record form adds, renames and retypes fields and shows the field-read note"; "F-323 UX-41: the function form edits params, return type and body; code rows are read-only"; "F-323 UX-41: the include form edits aliases and entries; a read-only source is disabled".
- `test/popup-store.test.ts`: "F-323 UX-44: draftProblems marks empty record types, invalid and duplicate names and aliases".

End to end (`e2e/declaration-forms.spec.ts`, from `f323-forms-start`, `pnpm test:e2e -- --grep F-323`):
- "F-323 step 1 UX-41 FI-31: a record edited from its Declarations row (field added, one renamed, a type changed) writes f323-forms' record, no lint-level problems";
- "F-323 step 2 UX-41: a function's new parameter, type, return type and body; the caller gets `null`";
- "F-323 step 3 UX-41: an alias change renames its use; an entry added and an unused one removed; removing Kind (used) is refused with the popup open"; after steps 1 to 3 the `.nf` files equal `f323-forms` and the problems count is zero;
- "F-323 step 4 AR-21 UX-43 FI-31: each edit is one undo step; the Code tab applies text for a record, a function and an include; read-only renders no Edit button".

## 6. Tasks (each ends with `pnpm format && pnpm check`)

| # | Work | Done when |
|---|---|---|
| 1 | Types (section 2), `read-declarations.ts`, `formAt`/`declarationFormOf`, `formCommand`/`formTitle`, outline `at`, `UpdateInclude` type, kind and label wired to a stub that refuses ("not yet"), apply/labels test entries. Read tests and outline test. | `pnpm --filter @nf-builder/engine test` |
| 2 | `update-record.ts` and `update-function.ts` through `UpdateDeclaration`, with the call-site rule and refusals; harness generators for records and functions. | engine tests, `pnpm test:corpus` (edit corpus) |
| 3 | `update-include.ts` (shared reference walk extracted from `rename.ts`), Code tab (`code-text.ts`) for the three kinds, harness `updateInclude`. | engine tests, `pnpm test:corpus` |
| 4 | Web: three forms, `configure-form.tsx`, `draftProblems`, no `moveParts` for records and functions, Edit buttons in `file-details.tsx`. | `pnpm --filter @nf-builder/web test` |
| 5 | Oracle cases and golden, `e2e/declaration-forms.spec.ts`, spec text (UX-41, UX-43, FI-31, AR-21), ADR, `features.json`, `progress.md`. | `pnpm oracle --case f323-forms-start --case f323-forms --case f323-record-read-broken`, `pnpm test:e2e -- --grep F-323`, `pnpm smoke`, `pnpm check` |

## 7. Open points (recommendation in brackets)

1. **Edit on params and output rows** of the Declarations list (the old plan's 2.4 had them; the feature's steps don't). [Leave out: their forms open from canvas nodes already.]
2. **What "a registry source is read-only" covers.** [The source field only, for a module reference (`IncludeTarget.module !== null`, outside `modules/local/`) or a `plugin/` source; aliases and entries stay editable and are checked against the module's `main.nf`. A plugin source's entries can't be checked, so its entries are read-only too.] The alternative is the whole include form read-only with "Edit it in the Code tab".
3. **Overloaded functions.** [No Edit button (`at: null`) and the parameter rule refuses; the Code tab through "Show in code" stays.] Addressing a function by name and arity would change `FormAddress`.
4. **Function description.** [Keep the doc comment as written; no field. UX-46 and the nf-docs oracle don't cover functions.]
5. **Removing the last include entry.** [Refuse; deleting an include is a Code tab edit.]
6. **Record field rename note.** The feature says "lint reports any break"; it reports breaks only on values typed as the record (section 1). [Word the note as in section 2 and record the finding in the ADR; not an upstream bug.]

**Decide and record (AGENTS.md):** an ADR `Accepted (agent)` is needed (user-visible spec: UX-41, UX-43, FI-31, AR-21; amends ADR 0084's "no popup entry yet"). No new dependency, package boundary, workflow or `features.json` scope change. No stored or exported format changes: commands, form addresses and `OutlineItem` live in memory and cross the worker only.

## Settled (orchestrator, 2026-12-03)

1. ADR 0085 is F-323's (F-322 takes 0086 if it needs one).
2. "A registry source is read-only" covers only the source field (a registry module reference or a `plugin/` source); a plugin's entries are read-only too. The rest of the include form stays editable.
3. No Edit buttons on params and output rows.
4. Overloaded functions: no Edit button, and parameter changes are refused.
5. A function's doc comment is kept as written; no description field.
6. Removing the last include entry is refused; delete the include in the Code tab.
