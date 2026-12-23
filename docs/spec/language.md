# Language support

## Versions

| ID | Requirement |
|---|---|
| LA-01 | Each project has a `languageVersion`. At launch the only pack is `26.10` (ADR 0006). |
| LA-02 | All version-specific behaviour comes from the pack: grammar, catalogue, palette, printer, lints, templates, defaults. Code outside `packages/lang-*` contains no Nextflow version literals. |
| LA-03 | New projects set `manifest.nextflowVersion` to the pack's recommended floor. For 26.10 that is `>=26.10.6` (released 2026-11-12; spike S1 confirmed it and found 26.10.7, released 2026-11-20, as the latest patch), per nf-core's guidance on record hashing and the `stage` block. |
| LA-04 | A pack may provide upgrade steps from the previous pack. "Upgrade project" runs them, then lints, and shows a diff before applying. |

## Typed and legacy code

| ID | Requirement |
|---|---|
| LA-10 | Parsing, projection, editing and export work for both typed and legacy processes and workflows (ADR 0007); the Configure form edits each in its own style and never changes it (ADR 0081). |
| LA-11 | Anything created from the palette or a template is typed and follows the best practices in LA-40. |
| LA-12 | A new process or named workflow is written to its own file, with `nextflow.enable.types = true` at the top: `modules/local/<name>/main.nf` or `subworkflows/local/<name>/main.nf`. The app adds the `include` to the calling script. The directory is the name in lower case and the include path is explicit (ADR 0039). Renaming a process in the popup moves `modules/local/<old>/` to the new name's folder when that file declares only the process, and renaming a named workflow moves `subworkflows/local/<old>/` the same way; the include paths follow. A rename that only changes case, or one whose target folder exists, leaves the folder where it is (ADRs 0066, 0078). |
| LA-13 | The app never puts typed and legacy process or workflow definitions in the same script, because Nextflow forbids it. An edit that would do so is refused with an explanation. Nextflow 26.10.7's lint misses some mixing that depends on position, so the app checks this itself (ADR 0039). |
| LA-14 | A typed workflow may call a legacy process or workflow included from another file, and a legacy workflow may call a typed one (spike S1, Nextflow 26.10.7, ADR 0007). Inserting a legacy registry module into a typed workflow needs no warning. The typed workflow passes a legacy `tuple` input as `tuple(...)`, one argument per declared component (a mixed list literal fails `nextflow lint`), and reads the module's outputs by assignment and name, never through `.out`. `nextflow lint` doesn't check a legacy input's shape, so the connection check compares the tuple's arity with the legacy declaration: the pack's `tuple-arity` error, which also dims a connection target as a mismatch (ADR 0064). A legacy workflow may keep calling a legacy process that is migrated to typed (F-322): it reads the record output as `NAME.out.map { r -> r.name }` (ADR 0086). |

## Ports and types

| ID | Requirement |
|---|---|
| LA-20 | **Typed process:** one input port per `input:` declaration, typed as declared. One output port per named output; a single unnamed output gives one port named `out`. Topic emissions are not ports; they are listed in details. |
| LA-21 | **Legacy process:** one input port per input line. A `tuple` is one port whose label lists its components. One output port per output line, named by `emit:`, else `out` when it is the only output, else by index (ADR 0038). Renaming an `emit:` in the popup renames its readers: `P.out.name` in legacy callers, and `r.name` in typed callers when the process has two or more outputs; dropping an `emit:` a caller reads refuses (ADR 0081). |
| LA-22 | **Workflow (either style):** ports from `take:` and `emit:`. Typed workflows carry declared types. |
| LA-23 | **Registry module not yet in the project:** ports from `meta.yml` until inserted. After insertion, from its parsed source. |
| LA-24 | **Operator chain:** input ports for the receiver and each channel argument, and one for each `params.x` its closures read (a dashed read edge, ADR 0070). One output. |
| LA-25 | **Channel factory:** one input per argument that reads a graph value (`params.x`, a channel or variable); literal arguments live in the popup and get no port. One output (ADR 0070). |
| LA-26 | **`params` block:** one output per parameter. **`output` block:** one input per declared output. |
| LA-27 | **Code node:** inputs are free variables it reads that resolve to graph values; outputs are variables it assigns. |
| LA-28 | Edges carry `Channel<T>` or `Value<T>` where known. For legacy code, queue vs value is inferred where possible and `T` may be unknown. |
| LA-29 | Connecting two ports with incompatible known types is allowed but produces an error diagnostic. Unknown types never block a connection. |

## Lints

Severity levels: **error** (Nextflow would reject it), **warning** (deprecated or likely wrong), **suggestion** (works, but a modern form exists).

| ID | Rule | Severity |
|---|---|---|
| LA-30 | Syntax errors from the parser | error |
| LA-31 | Construct not valid for the project's language version, including feature flags, pipeline include typing, agent outputs and `includeConfig` placement (ADR 0042) | error |
| LA-32 | Type mismatch on an edge or call argument | error |
| LA-33 | Unconnected required input, or a call with the wrong number of arguments (error, as nf-lang rejects it); unused output of a process with no topic or publish use (warning) (ADR 0042) | error / warning |
| LA-34 | Deprecated constructs: `when:`, `storeDir`, `shell:`, `Channel.` factories, implicit `it` | warning |
| LA-35 | Legacy process or workflow (offer "Migrate to typed" when available) | suggestion |
| LA-36 | `tuple` where a record would fit; `publishDir` where workflow outputs would fit; legacy `params.x =` assignments; `params` used outside the entry workflow and `output` block | suggestion |
| LA-37 | Typed-code warnings that `nextflow lint` reports: missing type annotations, several typed process outputs, a type in `publish:` (ADR 0042) | warning |
| LA-55 | A name that is read but not defined in scope, as nf-lang's "`x` is not defined": a variable read or an implicit call in a workflow, process, function, closure or output that resolves to no variable, DSL name, declaration or include; undecidable constructs are left alone (ADR 0083) | error |

Every lint message says what to do. Mechanical fixes are offered as quick fixes.

## Documentation

| ID | Requirement |
|---|---|
| LA-50 | Descriptions are stored as a Groovydoc `/** … */` block before the process, workflow or function, in the format nf-docs reads (ADR 0013): Markdown text, then `@param <name> <text>` per input or take, then `@return <name> <text>` per named output or emit (`@return <text>` when unnamed). A row with no description gets no tag, and a comment with nothing to say is removed (ADR 0072). |
| LA-51 | Existing doc comments are parsed in both styles nf-docs accepts: tags, or `Inputs:` / `Outputs:` bullet lists. A comment is rewritten, in tag style, only when the user edits its content (the text or a row's description), and its multi-line tag text is then joined to one line. Unknown tags, and tags that name no input or output, are kept (ADR 0072). A comment with text that fits neither style is not rewritten: only the edited entry's lines change, or the edit is refused with the reason (ADR 0140). |
| LA-52 | Renaming an input, output, take or emit through the app renames its tag. Deleting one removes its tag. The tag is edited in place, in either style, leaving the rest of the comment byte for byte (ADR 0072). |
| LA-53 | Pipeline parameters are documented in `nextflow_schema.json` (`description`, `help_text`), not in comments. |
| LA-54 | Suggestion-level lints: a process or workflow with no doc comment; an input, output, take or emit with no description; a parameter with no schema description. Each carries a Describe… action, hidden in read-only, that opens the field in the popup (a workflow, a legacy process or an uncalled process: its code; a parameter: its entry in the schema builder, or Create `nextflow_schema.json` without that file, ADR 0092); a declaration with no comment gets one suggestion, not one per port, and registry modules are skipped (ADR 0079). |

## Best-practice defaults for new code (26.10)

| ID | Default |
|---|---|
| LA-40 | Pipelines use a typed `params` block and an `output` block. No `publishDir`. The blank template has an empty `output` block if that lints clean on the pinned release; otherwise the first output added creates it (F-314, ADR 0071). Nextflow needs a statement in `main:` before `publish:`, so in a workflow with none the first output also writes `<name> = channel.empty()` in `main:` and publishes `<name> = <name>`; with statements it publishes `<name> = null` (ADR 0076). |
| LA-41 | Structured data uses `record` types; processes take and emit records where there is more than one related value. |
| LA-42 | Tool versions go to the `versions` topic from a `topic:` section. |
| LA-43 | Channel factories use lower-case `channel.`; closures name their parameters. |
| LA-44 | Operators come from the set recommended for static typing; `mix` takes one argument per call. |
| LA-45 | Code is formatted as `nextflow lint -format` would (ADR 0005), apart from the known differences listed in ADR 0032. New and edited declarations are formatted; declarations an edit didn't touch are printed from their source text (ADR 0032, F-104). This applies to form edits: text from a code editor is applied as written, and the popup's Format button formats a declaration on request (ADRs 0048, 0069). |
