# 0085. Configure records, functions and includes, add `UpdateInclude`, and open them from the file details Declarations list

- Status: Accepted (agent)
- Date: 2026-12-03

## Context

ADR 0084 gave the Code tab to every kind of declaration and split the Configure forms for records, functions and includes into F-323: "for records, functions and includes the command works but there is no popup entry yet". This ADR amends that sentence: the popup now opens for all three, from an Edit button on their rows of a file's Declarations list (FI-31). They have no canvas node, so the file details pane is their only entry point.

Checked on Nextflow 26.10.7 with the pinned dist, in scratch trees and in the oracle cases `f323-*`:

- `docs/reference/syntax.mdx`: an include is `include { a ; b as c } from './x'`; records and enums can't be aliased ("Included types cannot be aliased" is a lint error); `params` and `workflow` entries must be aliased. A function is `def f(a: T, b: U) -> R { ... }`; a record is `record R { id: String ... }`. The grammar also allows `name: T = default`, legacy `def T x` parameters and `T f()` return types; the reference documents none of these.
- A typed function called with `null` for a new non-nullable parameter lints clean and runs, so "append `null` at every call" holds for functions as it does for processes (ADR 0066).
- Function overloads are legal (two `def greet` of different arity lint and run), and the model's `declarations` map holds one of them.
- A renamed record field: reads on an untyped `record(...)` value (`sample.id`) still lint clean, while a read on a value typed with the record (`s: Sample`, `${s.id}`) reports "Unrecognized property `id` for type Sample" (oracle case `f323-record-read-broken`). So lint doesn't report every break, and the form says so. This is Nextflow's documented type checking, not an upstream bug.
- `f323-forms-start` after one edit of each kind (`f323-forms`) lints clean and runs with `-stub`.

## Decision

- **Three forms** join the `DeclarationForm` union (clone-safe, with `origin`s as the other forms have):
  - `RecordForm {name, fields: {origin, name, type}[]}`: the type is the text with its `?`. Add, rename, retype, reorder and remove; unchanged fields keep their node and comments. An empty type, an invalid or repeated name is refused on its row. A field rename rewrites nothing else, and the form says "Renaming a field doesn't change the code that reads it. Lint reports reads of values typed as this record."
  - `FunctionForm {name, params, returnType, legacyReturn, body}`: a parameter is a named row (`name`, optional `: Type`) or a code row (`def`, a legacy type or a default value), kept as written and shown read-only. A legacy return type (`String f()`) is shown, not edited. The body is a plain text area, dedented as the process script is. The doc comment is kept as written (UX-46 and the nf-docs oracle don't cover functions), so there is no description field.
  - `IncludeForm {source, sourceReadOnly, entries: {origin, name, alias}[]}`.
- **Records and functions extend `UpdateDeclaration`** (no new command kind), picked by the declaration's kind in `update-declaration.ts`; a rename is `RenameDeclaration` in the same group. The web does not move a module folder for them (`moveParts` is for processes and workflows), and the undo step reads "Edit record Sample" or "Edit function greet".
- **Function parameters follow the call sites** with `callSiteEdits` (ADR 0039): a reordered or removed parameter moves or drops the argument, a new one gets `null`, in the file and in every includer, aliased or not. A parameter renamed while the body is unchanged is renamed in the body. The change is **refused, with nothing changed,** when the file declares another function of that name (an overload: "edit it in the Code tab"), when a call sits in the function itself (recursion would give two edits to one item), when a use is piped, or when a call has a trailing closure. A change to the body, the return type or only a type is not subject to these rules.
- **`UpdateInclude {path, index, form}`** is new (AR-21), the `index` being the include's place among the file's includes. The source must resolve to a project file that parses, and declare every entry. An alias change renames the old local name's uses in the file (the reference walk of `RenameDeclaration`, extracted to `edit/references.ts`; a swap of two names is applied at once). Refused: an alias on a record or enum ("Records and enums are included under their own name"), no alias on a `params` or `workflow` entry, a local name already bound in the file or twice in the include, an entry removed while its local name is still used (naming the line: "loud is still used on line 8"), and no entries left ("An include needs at least one entry. Delete it in the Code tab."). Unchanged entries keep their text; the include is reprinted. `rewriteInclude` is the pure rewrite without the project checks, which the Code tab shares.
- **A registry module reference or a `plugin/` source is read-only**: the source field is shown, disabled, with a note (a source that resolves to a registry module, `IncludeTarget.module !== null`, or a plugin). A module's aliases and entries stay editable and are checked against its `main.nf`; a plugin's entries can't be checked, so they are read-only too.
- **Entry point**: `OutlineItem` gains `at: FormAddress | null`: `{kind: "declaration"}` for a record or function that is the only declaration of its name, `{kind: "include", index}` for an include, null otherwise (enums, agents, params and output rows, overloaded functions). `FileDetailsView` renders an Edit button beside each row's reveal button when `at` is set, and none in read-only. There is no Edit on params and output rows (their forms open from the canvas nodes).
- **The Code tab** parses, formats and renders the three: a record or function is parsed alone and its form read back, a form is applied to the declaration alone (no call sites, as for processes), an include's form is rendered by `rewriteInclude`.
- No new dependency, package boundary, workflow, `features.json` scope or persisted format changes: commands, form addresses and `OutlineItem` live in memory and cross the worker only. The property harness gains `updateInclude` and record and function edits.

## Consequences

- A function library or record file can be edited without hand-writing code, and a renamed alias follows its uses. The form's rules are as strict as a process's: nothing is changed on a refusal.
- Overloaded functions, recursive ones and ones called with a closure can't have their parameters changed in the form; they are edited in the Code tab. A field rename can leave reads of a typed record broken, which lint reports only on typed values.
- Reprinting a function writes legacy-typed parameters in the printer's style (`String b` reads `b: String`, `def a` reads `a`); the nodes are kept. This is the layout `nextflow lint -format` gives, so after an edit those parameters read as named rows, not code rows.
- We'll check it with the unit, harness and end-to-end tests of F-323 and the oracle cases `f323-forms-start`, `f323-forms` and `f323-record-read-broken`.

## Alternatives

- Edit on params and output rows of the Declarations list: their forms already open from canvas nodes, and the feature's steps don't ask for it.
- Address an overloaded function by name and arity: it would change `FormAddress`; the Code tab remains.
- A form-read-only include for a registry source: loses the alias and entry edits that can be checked against the module.
- A description field for functions: no doc-comment oracle covers them; the comment is left as written.
