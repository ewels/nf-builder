# Upstream bugs

Bugs and doc gaps found in Nextflow, nf-lang, the language server or the Nextflow docs while building nf-builder, kept so the maintainer can file them upstream. Every entry was reproduced with the pinned release (`packages/lang-2610/upstream.json`: Nextflow 26.10.7, commit `0ad848ef`) unless it says otherwise.

To add one: give it the next number, a minimal reproducer that runs as written, what happens, what should happen, the upstream source line where known, and how nf-builder handles it. Set **Filed** to the issue link once it exists.

To reproduce with the pinned dist: `NXF_OFFLINE=true .cache/nextflow/26.10.7/nextflow-26.10.7-dist lint .` (or `lint -format .`) in a directory holding the file.

## Summary

| # | Component | Bug | Found in | Filed |
|---|---|---|---|---|
| 1 | nf-lang `ScriptAstBuilder` | `nextflow lint` crashes on a legacy `params.x =` assignment when typed syntax is enabled | F-102 | no |
| 2 | nf-lang `ScriptAstBuilder` | "Typed output is not allowed in legacy workflow" is reported at -1:-1 | F-102 | no |
| 3 | nf-lang `ScriptAstBuilder` | "Named workflow cannot have an onError section" is reported at -1:-1 | F-102 | no |
| 4 | nf-lang formatter | `lint -format` renames types (`new ArrayList<String>()` becomes `new List<String>()`, `Long` becomes `Integer`) | F-110 plan | no |
| 5 | nf-lang formatter | `lint -format` drops the package from `catch` types, so the result fails lint | F-110 plan | no |
| 6 | nf-lang formatter | `lint -format` prints `adder(1)(2)` as a wrapped `adder(1).call(...)`, and a second pass changes it again | F-110 plan | no |
| 7 | nf-lang formatter | `lint -format` prints a double comma, or a comma inside a comment, before named arguments | F-110 | no |
| 8 | nf-lang lint | Lint doesn't check the arity of a legacy tuple input called from typed code; the run fails instead | F-005 (spike S1) | no |
| 9 | Nextflow docs | `nextflow.preview.recursion` is modelled by nf-lang but missing from `feature-flags.mdx` | F-006 (spike S2) | no |
| 10 | Nextflow docs | `groupBy` is documented as a typed operator but missing from the legacy `operator.mdx` | F-006 (spike S2) | no |
| 11 | nf-lang formatter | `lint -format` drops a directive's parentheses when a comment wraps its arguments, so the result fails lint | F-110 | no |
| 12 | Nextflow lint | An invalid registry module reference aborts lint instead of giving a diagnostic at the include | F-105 plan | no |
| 13 | Nextflow lint | A registry module missing `meta.yml` aborts lint ("corrupted") instead of giving a diagnostic | F-105 plan | no |
| 14 | nf-lang config resolver | `includeConfig` of a directory passes lint; `nextflow run` then fails to parse the config | F-105 plan | no |
| 15 | Nextflow lint | Lint downloads a missing registry module into the project even with `NXF_OFFLINE=true` (may be intended) | F-105 plan | no |
| 16 | nf-lang lexer | A stray top-level `}`, `)` or `]` is silently accepted by lint and run | F-104 review | no |
| 17 | Nextflow registry | `nf-core/tiara/tiara` returns HTTP 500 on its module and releases endpoints | F-501 plan | no |
| 18 | Nextflow registry | Module metadata lists outputs in a different order from `meta.yml` and `main.nf` | F-501 plan | no |
| 19 | Nextflow registry | `nf-core/fasta_clean_faidx` is listed as a process but declares a workflow; `nextflow-io/hello` has no `componentName` | F-501 plan | no |
| 20 | nf-lang lint | A legacy process before `nextflow.enable.types = true` and a typed one after it in the same script pass lint and run, although the docs say a script can't mix them | F-111 plan | no |
| 21 | Nextflow registry | The download endpoint for `nf-core/cooler/digest` 0.0.0-6d1763b returns HTTP 401 | F-501 live build | no |
| 22 | nf-lang lint | Errors on a bare variable that is an `if` condition or the only index in `x[i]` point one column early, at the `(` or `[` | F-108 | no |
| 23 | nf-lang formatter | `lint -format` re-indents multi-line string content, changing the string's value | F-111 | no |
| 27 | nf-lang lint | A workflow emit named `log` passes lint, but `nextflow run` fails with "No such variable: log" | F-307 | no |
| 29 | nf-docs | An unnamed `@return` with more than one word is read as an output name, so the output has no description | F-311 | no |
| 30 | nf-docs | The `docstring` of a process loses the blank lines between its paragraphs | F-311 | no |
| 31 | Nextflow | `record()` with no arguments passes lint but fails at run time | F-314 | no |
| 32 | Nextflow | A pipeline whose params all have defaults can't be called with no arguments (`NAME()` is a lint error) | F-314 | no |
| 33 | Nextflow | `enum X {}` and `def f() {}` pass lint though the docs ask for one or more items | F-314 | no |
| 34 | nf-lang lint | A typed caller reading `s.sorted` from a legacy workflow with one emit passes lint, but `nextflow run` fails with "No such variable: sorted" | F-316 | no |
| 35 | nf-lang lint | A call that passes `null` for a legacy `val` input passes lint, but `nextflow run` fails with "A process input channel evaluates to null" | F-306 | no |
| 36 | nf-lang lint | The "`x` is not defined" error is reported one column early (at `(` or `[`) for a bare `if` condition, a bare single index and a parenthesised map key, and at the `$` of a bare `$x` interpolation, and a bare `when:` expression on the label's line | F-324 | no |
| 37 | nf-lang lint | An undefined name in a function parameter default, a closure parameter default or a `params` block default passes lint, but `nextflow run` fails with "No such variable" | F-324 | no |
| 38 | nf-lang lint | A typed caller of a legacy process with a sole `emit:` output that reads the call itself (`out.view`) fails lint ("Unrecognized method `view` for type Record"), but `nextflow run` succeeds | F-322 | no |
| 39 | Nextflow runtime | A `Map<K, V>` param's values are neither converted nor checked: `{"k": 1}` from a params file stays an Integer under `Map<String, String>`, while `List<String>` converts its elements | F-602 | no |
| 40 | nf-lang lint | A list literal default for a `Set<E>` param fails lint ("cannot be assigned to default value with type List<E>"), although the run would convert it | F-602 | no |
| 41 | Nextflow `module spec` | A bare `stdin` inside a `tuple(...)` input crashes `nextflow module spec` with a cast error; lint accepts the file | F-604 | no |
| 42 | Nextflow `module spec` | A legacy tuple output loses its `emit:` name, and the keys of an nf-core output map are dropped; the v1 schema has nowhere to put either | F-604 | no |
| 43 | Nextflow `module spec` | Old and new meta.yml entries are paired by position, so removing a middle input puts its description and type on the next one | F-604 | no |
| 44 | Nextflow `module spec` | nf-core keys (`'*.html'`, `${task.process}`) are copied into `name`, and the file it writes then fails `nextflow module validate -schema <v1>` | F-604 | no |
| 45 | Nextflow runtime | A `Channel<R>` samplesheet param can't read a `Duration` or `MemoryUnit` field from CSV or JSON: the run fails with "Cannot cast object '1h' with class 'java.lang.String'" | F-603 | no |
| 46 | Nextflow runtime | A `List<String>` record field read from the CSV cell `x;y` becomes `[x, ;, y]`, the string split into characters, with no error | F-603 | no |
| 47 | Nextflow docs | Typed parameters doesn't say that an empty samplesheet cell reads as null (so a non-nullable field fails), that a missing column is allowed for a `T?` field, or that extra columns are kept | F-603 | no |
| 48 | nf-docs | A record input component typed `Path?` and a `Bag<Path>` input are left out of the process inputs | F-606 | no |
| 49 | nf-lang lexer | A script that starts with a UTF-8 byte order mark fails to parse ("Unexpected character" at 1:1), although Groovy accepts one | F-414 | no |
| 50 | nf-metro | A map where one station has seven or more branches, each on its own line, can't be rendered ("planned fan member route drifted") | F-723 | no |

## Details

### 1. Lint crashes on a legacy parameter with typed syntax enabled

```nextflow
nextflow.enable.types = true

params.input = 'x'
```

- **What happens:** `nextflow lint .` prints `ERROR ~ Cannot read field "value" because "node" is null` and stops.
- **Expected:** the builder's own error at 3:1, "Legacy parameter is not allowed with `nextflow.enable.types = true` -- use the `params` block instead" (`ScriptAstBuilder.java#L446`).
- **nf-builder:** reports the expected message at 3:1 (`packages/lang-2610/test/ast/errors.test.ts`); the input is kept out of the oracle-linted inputs because lint crashes on it.

### 2. Typed workflow output error at -1:-1

```nextflow
workflow hello {
    main:
    x = channel.of('a')

    emit:
    x: Channel<String>
}
```

- **What happens:** lint reports "Typed output is not allowed in legacy workflow -- set `nextflow.enable.types = true` to use typed workflows in this script" at -1:-1.
- **Cause:** the emit is passed to the error before it is given a position (`ScriptAstBuilder.java#L1015-L1022`).
- **Expected:** the error at the emit, 6:5.
- **nf-builder:** reports it at the emit (`packages/lang-2610/test/ast/errors.json`, `workflow-legacy-typed-emit.nf`).

### 3. Named workflow onError error at -1:-1

```nextflow
workflow hello {
    main:
    println 'hello'

    onError:
    println 'failed'
}
```

- **What happens:** lint reports "Named workflow cannot have an onError section" at -1:-1.
- **Cause:** the `onComplete` block is passed instead of `onError` (`ScriptAstBuilder.java#L942`); with no `onComplete` it has no position.
- **Expected:** the error at the first `onError` statement, 6:5, as for `publish:` and `onComplete:`.
- **nf-builder:** reports it there (`errors.json`, `workflow-named-onerror.nf`).

### 4. The formatter renames types

```nextflow
def f() {
    def xs = new ArrayList<String>()
    def big = Long.MAX_VALUE
    def d = Double.parseDouble('1.0')
    return [xs, big, d]
}
```

- **What happens:** `lint -format` prints `new List<String>()` (which then fails lint: "`java.util.List` is an abstract type and cannot be constructed directly"), `Integer.MAX_VALUE` and `Float.parseDouble('1.0')`. It prints resolved types through `Types.getName`, which normalises them through the Java class hierarchy: `int` and `Long` become `Integer`, `Double` becomes `Float`, `ArrayList` becomes `List`, `LinkedHashMap` becomes `Map`, `Tuple2<A,B>` becomes `List<A, B>`. This applies to annotations, `new`, casts, `instanceof` and class receivers.
- **Why it matters:** some results fail lint (`new List<String>()`; nf-core/rnaseq `subworkflows/local/multiqc_rnaseq/main.nf` L472-L473 with `new LinkedHashMap(...)`), and some pass lint but change meaning (`Long.MAX_VALUE` to `Integer.MAX_VALUE`). Type annotations are not erased at run time: a function parameter typed `TreeMap` rejects a `LinkedHashMap` argument, so renaming an annotation can change behaviour.
- **Expected:** type names printed as written.
- **nf-builder:** prints type names as written; known difference `type-rename` (F-110).

### 5. The formatter drops the package from catch types

```nextflow
def f() {
    try {
        println 'x'
    }
    catch (java.nio.file.AccessDeniedException e) {
        println 'denied'
    }
}
```

- **What happens:** `lint -format` prints `catch (e: AccessDeniedException)` (via `getNameWithoutPackage()`), which fails lint: "`AccessDeniedException` is not defined".
- **Expected:** keep the package unless the class is default-imported.
- **nf-builder:** keeps it; known difference `catch-package` (F-110).

### 6. The formatter wraps a call on a call's result, and isn't idempotent

```nextflow
def adder(x) {
    return { y -> x + y }
}

workflow {
    println adder(1)(2)
}
```

- **What happens:** the first `lint -format` pass prints `println(adder(1).call(` with `2` on its own line and `))` on the next. The synthetic `call` method has no position (line -1 is less than the arguments' last line), so the formatter wraps it. A second pass changes the text again: it wraps the outer `println(` argument as well. (On its own, `return f(1)(2)` is wrapped the same way but is stable on the second pass.)
- **Expected:** `println(adder(1).call(2))` on one line, and formatting twice gives the same text.
- **nf-builder:** prints `adder(1).call(2)`; known difference `call-wrap` (F-110, fixture `packages/lang-2610/test/ast/fixtures/expr-call-value.nf`).

### 7. The formatter's comma before named arguments

```nextflow
def paths() {
    def a = file(
        'a',
        'b',
        checkIfExists: true
    )
    def b = file(
        'c', // the path
        checkIfExists: true // checked
    )
    return [a, b]
}
```

- **What happens:** `lint -format` prints `'b',,` (a double comma) and `'c' // the path,` (the comma inside the comment). Neither result parses. `Formatter.arguments` appends `,` after the positional arguments even when `positionalArgs` has already written a trailing comma or a trailing comment.
- **Expected:** one comma, before any trailing comment.
- **nf-builder:** prints valid code; known difference `named-args-comma` (F-110, fixture `packages/lang-2610/test/printer/input/known/named-args.nf`).

### 8. Lint doesn't check a legacy tuple input's arity from typed code

From spike S1 ([report](2026-11-22-spike-s1-typed-legacy-interop.md), oracle case `s1-typed-legacy-tuple-arity`): typed code passing a one-component `tuple([id: x])` to a legacy process whose input is a two-component `tuple` passes `nextflow lint`; `nextflow run` then fails with "Input tuple does not match tuple declaration in process `LEGACY_COUNT`".

- **Expected:** lint reports the arity mismatch.
- **nf-builder:** the connection check compares arity itself (F-302).

### 9. `nextflow.preview.recursion` is undocumented

nf-lang 26.10 models the `nextflow.preview.recursion` feature flag, but `docs/reference/feature-flags.mdx` at the pinned commit doesn't list it (spike S2, [report](2026-11-22-spike-s2-parser.md)).

### 10. `groupBy` is missing from the legacy operator docs

`groupBy` is documented as a typed operator (`docs/reference/stdlib-types/channel.mdx:72`) but not in the legacy `docs/reference/operator.mdx` (spike S2). Worth checking whether it is meant to be typed-only and, if so, saying so.

### 11. The formatter drops a directive's parentheses around a comment

```nextflow
process HELLO {
    memory(
        // enough for the index
        2.GB
    )

    script:
    """
    echo hello
    """
}
```

- **What happens:** the input passes `nextflow lint`; `lint -format` prints `memory`, the comment and `2.GB` on separate lines without the parentheses, plus a whitespace-only line, and the result fails lint.
- **Expected:** keep the parentheses when the arguments wrap.
- **nf-builder:** keeps them; known difference `directive-comment` (F-110).

### 12. An invalid module reference aborts lint

```nextflow
include { X } from 'Bad'

workflow {
    X()
}
```

- **What happens:** `nextflow lint .` stops with `ERROR ~ Failed to resolve remote module Bad: Invalid module reference: 'Bad'. Expected format: ...` and lints nothing else.
- **Expected:** an error diagnostic at the include (1:1) with that message, and the rest of the project linted.
- **nf-builder:** reports nf-lang's `ModuleReference` message at the include (F-105).

### 13. A registry module without `meta.yml` aborts lint

`main.nf`:

```nextflow
include { NOMETA } from 'nf-core/nometa'

workflow {
    NOMETA()
}
```

with `modules/nf-core/nometa/main.nf` holding a process `NOMETA` and no `meta.yml`.

- **What happens:** lint stops with `ERROR ~ Failed to resolve remote module nf-core/nometa: Module nf-core/nometa is corrupted (missing required files). Please remove and reinstall.`
- **Expected:** a diagnostic at the include naming the missing `meta.yml`.
- **nf-builder:** reports one (F-105).

### 14. `includeConfig` of a directory passes lint but fails at run time

`nextflow.config`: `includeConfig 'conf/sub'`, where `conf/sub/` is a directory; `main.nf` has `workflow { println('hi') }`.

- **What happens:** `nextflow lint .` reports no errors; `nextflow run main.nf` fails with `ERROR ~ Unable to parse config file: '.../nextflow.config'`.
- **Expected:** lint reports "Invalid include source" for a target that isn't a file (`config/control/ResolveIncludeVisitor.java` checks existence only).
- **nf-builder:** treats a directory as a missing target (F-105).

### 15. Lint installs a missing registry module even when offline

`main.nf`: `include { FASTQC } from 'nf-core/fastqc'` and a workflow calling it, with no `modules/` directory.

- **What happens:** with `NXF_OFFLINE=true`, `nextflow lint .` downloads the module into `modules/nf-core/fastqc/` and reports only a warning. Linting changes the project, and the offline setting is ignored.
- **Expected:** possibly intended (lint resolves modules as `run` does), but offline mode should not reach the registry, and a read-only check arguably shouldn't write files. Raise as a question rather than a bug.
- **nf-builder:** reports a missing registry module as a diagnostic naming `modules/nf-core/fastqc/main.nf` (F-105).

### 16. A stray closing brace is silently accepted

```nextflow
workflow {
    println('hi')
}
}
```

- **What happens:** `nextflow lint .` reports no errors and `nextflow run main.nf` succeeds. The last `}` pops a lexer mode with nothing left to pop (`ScriptLexer.g4` L737); the ANTLR runtime's empty-stack exception is not reported as a syntax error.
- **Expected:** a syntax error at 4:1 (`Unexpected input: '}'`), as for any other unexpected token.
- **Also:** several stray closers are accepted, `)` and `]` behave the same, errors after a stray closer are reported at the same positions as without it, and a config file behaves the same.
- **nf-builder:** drops the stray token as upstream does, so lint-clean files stay fully modelled (F-104).

### 17. A registry module that always fails

- **What happens:** on 2026-11-22, `GET https://registry.nextflow.io/api/v1/modules/nf-core%2Ftiara%2Ftiara` and its `/releases` endpoint return HTTP 500 on every attempt; the other 2,321 modules respond.
- **Expected:** the module's details, or a 404 if it shouldn't be listed.
- **nf-builder:** the snapshot build keeps the previous entry or leaves the module out and reports it (F-501).

### 18. Registry output order differs from `meta.yml`

- **What happens:** for `nf-core/fastqc` the registry's `metadata.output` lists `zip, html, versions_fastqc`; the module's `meta.yml` and `main.nf` list `html, zip, versions_fastqc`. The order is the same across endpoints, so it looks like a map sorted or re-keyed on the server.
- **Expected:** outputs in `meta.yml` order, which is the process's emit order and what users see.
- **nf-builder:** reorders outputs by the bundle's `meta.yml` (F-501).

### 19. Registry metadata disagrees with the module source

- **What happens:** `nf-core/fasta_clean_faidx` is listed with `kind: Process`, but its `main.nf` declares a workflow; `nextflow-io/hello` has no `metadata.componentName`, although its `main.nf` declares process `HELLO`.
- **Expected:** `kind` and `componentName` that match `main.nf`.
- **nf-builder:** takes kind and component from the parsed `main.nf` and reports disagreements (F-501).

### 20. Typed and legacy processes can be mixed in one script by position

```nextflow
process LEGACY_GOODBYE {
    input:
    val x

    script:
    """
    echo goodbye ${x}
    """

    stub:
    """
    echo goodbye ${x}
    """
}

nextflow.enable.types = true

process TYPED_HELLO {
    input:
    x: String

    script:
    """
    echo hello ${x}
    """

    stub:
    """
    echo hello ${x}
    """
}

workflow {
    LEGACY_GOODBYE(channel.of('a'))
    TYPED_HELLO('b')
}
```

- **What happens:** `nextflow lint .` reports no errors and `nextflow run main.nf -stub` runs both processes. The typed/legacy split depends on where the feature flag appears; lint only rejects a legacy definition after the flag or a typed one without it.
- **Expected:** the static-types docs (`docs/static-typing.mdx` L50 at the pinned commit) say a script can't mix typed and legacy definitions, so lint should report the legacy process here, or the docs should describe the positional rule.
- **nf-builder:** refuses edits that would mix the two in one script (LA-13, F-111), and keeps scripts that are already mixed editable.
- **Reproducer:** the oracle case `f111-mixed-after-flag` (added with F-111) records this file.

### 21. A registry bundle that can't be downloaded

- **What happens:** on 2026-11-22, `GET https://registry.nextflow.io/api/v1/modules/nf-core%2Fcooler%2Fdigest/0.0.0-6d1763b/download` returned HTTP 401, while the module's details endpoint and every other module's download worked anonymously.
- **Expected:** a redirect to the bundle, as for the other 2,320 modules.
- **nf-builder:** the snapshot build reports it and leaves the module out (F-501).

### 22. Some variable errors point at the delimiter, one column early

```nextflow
workflow {
    if (flag) {
        println('x')
    }
    xs = [1, 2]
    println(xs[idx])
    println(other)
}
```

- **What happens:** `nextflow lint -o json .` reports "`flag` is not defined" at 2:8 (the `(`; `flag` starts at 2:9) and "`idx` is not defined" at 6:15 (the `[`; `idx` starts at 6:16). "`other` is not defined" is at 7:13, which is right.
- **Expected:** the position of the variable itself. The parenthesised condition and the index expression seem to take the position of their enclosing delimiter.
- **nf-builder:** reports the variable's own position; the F-108 free-variable oracle test allows for the one-column difference in these two shapes.

### 23. The formatter changes the value of multi-line strings

```nextflow
workflow {
        msg = """
  first
    second
"""
    println(msg)
}
```

- **What happens:** `nextflow run main.nf` prints `  first` and `    second`. After `nextflow lint -format .`, the string's lines are re-indented (here to column 1, losing even their relative indentation), and the same run prints `first` and `second`. Formatting changed what the program does.
- **Expected:** the formatter leaves string content alone, or re-indents only strings whose value can't change (for example those passed through `stripIndent()` or `stripMargin()`).
- **nf-builder:** the printer keeps multi-line string content verbatim, a known difference `string-reindent` (ADR 0039, amending ADR 0032), so reprinting a declaration never changes a string's value.

### 24. Lint accepts a process called twice in one workflow

```nextflow
nextflow.enable.types = true

process HELLO {
    input:
    x: String

    output:
    y: String = x

    script:
    """
    echo ${x}
    """
}

workflow {
    a = HELLO('one')
    b = HELLO('two')
    a.view()
    b.view()
}
```

- **What happens:** `nextflow lint .` reports no errors. `nextflow run main.nf -stub` fails with "Process 'HELLO' was called twice -- include it with a different alias or call it in a different workflow".
- **Expected:** lint reports the second call, as it reports other errors the runtime would raise.
- **nf-builder:** AddCall refuses a second call of the same callee in one workflow (F-111, ADR 0039), and F-112 can report it in imported code.

### 25. The config formatter drops the type of a closure parameter

`nextflow.config`:

```nextflow
process {
    ext.args = {
        'a b'.split(' ').collect { String token -> token }
    }
}
```

- **What happens:** `nextflow lint -format .` (26.10.7) rewrites the closure to `{ token -> token }`: the result parses, but the type is lost. In a script the formatter keeps a closure parameter's type.
- **Expected:** the type stays, or the formatter says why a config closure differs from a script one.
- **nf-builder:** the config printer keeps the type in the form a config accepts, `{ String token -> token }` (a config rejects the script form `token: String`). Three rnaseq configs differ for this reason alone, listed in `packages/lang-2610/test/corpus/known-config-format-differences.json` (F-601, ADR 0032).

### 26. The config formatter drops the quotes of a quoted option name

`nextflow.config`:

```nextflow
ext.'my-key' = 1
```

- **What happens:** `nextflow lint` accepts it, but `nextflow lint -format .` (26.10.7) rewrites it to `ext.my-key = 1`, which no longer parses ("Unexpected input: '-'"). The same happens inside `process { ext.'a-b' = 2 }`.
- **Expected:** the quotes stay when the name isn't an identifier.
- **What else:** `ext.'a.b' = 1` becomes `ext.a.b = 1`, which parses but is a different option (a nested `ext.a.b`).
- **nf-builder:** the config printer keeps the quotes when a name isn't an identifier (F-601), a deliberate deviation from `lint -format` that no corpus config reaches.

### 27. An emit named `log` passes lint but fails at run time

`main.nf`:

```nextflow
nextflow.enable.types = true

workflow SUB {
    take:
    reads: Channel<String>

    emit:
    log: Channel<String> = reads
}

workflow {
    main:
    ch = channel.of('a')
    out = SUB(ch)
    out.view()
}
```

- **What happens:** `nextflow lint .` (26.10.7) reports no errors, but `nextflow run main.nf -stub` fails with `ERROR ~ No such variable: log` at the line of the emit. `log` is the script's built-in logger, which the emit's name seems to collide with.
- **Expected:** lint reports the name, or the run accepts it like any other emit name (`report` works).
- **nf-builder:** the F-307 fixture names its second emit `report` for this reason, and AddEmit refuses the name `log`, saying it clashes with the built-in log and the run fails (ADR 0068).

### 28. An undeclared `params.x` is a lint error only when the typed `params` block declares something else

`main.nf`, once with the `params` block below and once with `params {\n}`:

```nextflow
nextflow.enable.types = true

params {
    greeting: String = 'Hello'
}

workflow {
    main:
    ch = channel.of(params.loud)
    ch.view()
}
```

- **What happens:** `nextflow lint -o json main.nf` (26.10.7) reports the error "Unrecognized parameter `loud`" (line 9) with this block. With an empty `params {}` block it reports nothing, and a run only warns ("Access to undefined parameter").
- **Expected:** the docs for the typed `params` block (`docs/typed-parameters.mdx`) say nothing about undeclared reads; either both cases are errors or neither is.
- **nf-builder:** pasting a node that reads `params.x` into a typed project refuses the paste, naming the parameter, when the target's `params` block doesn't declare it (F-315, ADR 0074); a target with an empty block, or none, takes the text as written.

### 29. nf-docs reads an unnamed multi-word `@return` as an output name

Reproduced with nf-docs 0.4.0 (`pip install nf-docs==0.4.0`) and the pinned language server (`languageServer` in `upstream.json`). `main.nf`:

```nextflow
nextflow.enable.types = true

/**
 * Writes a greeting.
 *
 * @param name Who to greet
 * @return The greeting file
 */
process ONE {
    input:
    name: String

    output:
    text: Path = file('a.txt')

    script:
    'x'
}

workflow {
    ONE('a')
}
```

`nf-docs generate . --format json -o out.json --language-server language-server-all.jar`, then read `processes[0].outputs[0].description`.

- **What happens:** the description is `""`. `_parse_groovydoc_comment` tries `@returns?\s+(\w+)\s+(.*)` first, so `@return The greeting file` becomes the entry for an output called `The`, and the unnamed-return fallback never sees it. `@return Done` (one word) is the unnamed form and gives every output the text `Done`.
- **Expected:** an unnamed `@return <text>` documents the output whatever its length, or the docs say a name is required.
- **nf-builder:** LA-50 writes an unnamed output's `@return <text>` as the spec says and reads it the same way nf-docs does (ADR 0072). The form reads such a tag as the text of a process's unnamed output so the description round-trips, and oracle case `f311-doc-unnamed` records the misread (`docs.known`); the other docs cases name their outputs.

### 30. nf-docs drops the blank lines of a process description

Same setup. `main.nf`:

```nextflow
nextflow.enable.types = true

/**
 * First paragraph.
 *
 * Second paragraph with `code`.
 *
 * @param name Who
 */
process ONE {
    input:
    name: String

    output:
    text: Path = file('a.txt')

    script:
    'x'
}

workflow {
    ONE('a')
}
```

- **What happens:** `processes[0].docstring` is `"First paragraph.\nSecond paragraph with `code`."`: the blank line is gone. `parse_hover_content` (`lsp_client.py`) rebuilds the docstring from the language server's hover text line by line and keeps only the lines that aren't empty and don't start with `@`.
- **Expected:** the paragraph break stays, because a description is Markdown text and a blank line separates its paragraphs.
- **nf-builder:** the docs oracle compares descriptions with blank lines ignored (F-311). The comment itself keeps its blank lines.

### 31. `record()` with no arguments passes lint but fails at run time

`pipelines/greet/main.nf`:

```nextflow
nextflow.enable.types = true

params {
    name: String = 'world'
}

workflow {
    main:
    channel.of(params.name).view()
}
```

`main.nf`:

```nextflow
nextflow.enable.types = true

include { workflow as GREET } from './pipelines/greet/main.nf'

workflow {
    main:
    GREET(record())
}
```

- **What happens:** `nextflow lint -o json .` (26.10.7) reports no errors, but `nextflow run main.nf` fails with `ERROR ~ Missing process or function record()` at the call. `GREET(record(name: 'world'))`, which omits nothing the pipeline needs, runs.
- **Expected:** an empty `record()` builds an empty record, so the call runs with every parameter at its default (`docs/workflow-typed.mdx` says a pipeline's parameters with defaults can be omitted), or lint rejects it.
- **nf-builder:** Include pipeline writes `record(<first param>: <its default>)` when every parameter has a default, never `record()` (F-314, ADR 0076).

### 32. A pipeline whose parameters all have defaults can't be called with no arguments

Same `pipelines/greet/main.nf` as in 31, and:

```nextflow
nextflow.enable.types = true

include { workflow as GREET } from './pipelines/greet/main.nf'

workflow {
    main:
    GREET()
}
```

- **What happens:** `nextflow lint -o json .` (26.10.7) reports the error "Pipeline `GREET` should be called with a record" (line 7), though `name` has a default. A pipeline with no `params` block is called as `GREET()` without complaint.
- **Expected:** `docs/workflow-typed.mdx` says parameters with defaults can be omitted from the record; together with 31 there is then no way to call such a pipeline with its defaults only.
- **nf-builder:** the call Include pipeline writes depends on the pipeline's params: none, `record(<required>: null)` or `record(<first>: <default>)` (F-314, ADR 0076).

### 33. `enum X {}` and `def f() {}` pass lint though the docs ask for one or more items

`main.nf`:

```nextflow
nextflow.enable.types = true

enum Empty {
}

def nothing() {
}

workflow {
    main:
    channel.of(1).view()
}
```

- **What happens:** `nextflow lint -o json .` (26.10.7) reports nothing. `record Empty {\n}` in the same place is a syntax error ("Missing record body").
- **Expected:** `docs/reference/syntax.mdx` describes an enum as one or more constants and a function as having a body of one or more statements; either the grammar and lint reject the empty forms like the record, or the docs allow them.
- **nf-builder:** the palette's Function item writes `def new_function() {}`, which lints clean, and its Enum item an enum with one constant, as `lint -format` prints it; its Record item writes a record with one field, as an empty one is a syntax error (F-314, ADR 0076).

### 34. A typed caller reading a legacy workflow's only emit by name passes lint but fails at run time

`legacy.nf` (no `nextflow.enable.types`):

```nextflow
workflow SORT {
    take:
    reads

    main:
    sorted = reads.map { r -> r.toUpperCase() }

    emit:
    sorted = sorted
}
```

`main.nf`:

```nextflow
nextflow.enable.types = true

include { SORT } from './legacy.nf'

workflow {
    main:
    reads = channel.of('a', 'b')
    s = SORT(reads)
    s.sorted.view()
}
```

- **What happens:** `nextflow lint .` (26.10.7) reports no errors, but `nextflow run main.nf -stub` fails with `ERROR ~ No such variable: sorted` at the line of `s.sorted.view()`. A legacy workflow with one emit gives its caller the emitted channel itself, so `s` is the channel and has no property `sorted`. A legacy caller can read it as `SORT.out.sorted` (or `SORT.out`), and both lint and run accept that.
- **Expected:** lint reports the read, or the run accepts `s.sorted` as it does for a typed workflow with two emits.
- **nf-builder:** `RemoveEmit` and the workflow form keep a legacy caller's `WF.out.<name>` when one emit is left, and rewrite only typed readers to the call result (ADR 0078). The oracle cases `f316-*` use typed workflows.

### 35. A legacy input called with `null` passes lint but fails at run time

`greet.nf` (no `nextflow.enable.types`):

```nextflow
process GREET {
    input:
    val name
    val greeting

    output:
    stdout

    script:
    """
    echo ${greeting} ${name}
    """

    stub:
    """
    echo stub
    """
}
```

`main.nf`:

```nextflow
include { GREET } from './greet.nf'

workflow {
    GREET(channel.of('a', 'b'), null)
}
```

- **What happens:** `nextflow lint .` (26.10.7) reports no errors and no warnings, but `nextflow run main.nf -stub` fails with `ERROR ~ A process input channel evaluates to null -- Invalid declaration `val greeting``. The same happens when `main.nf` starts with `nextflow.enable.types = true` (a typed caller). Passing `'hi'` instead of `null` runs. A typed process accepts `null` for a nullable input (`greeting: String?`), so the same call is valid there.
- **Expected:** lint reports the `null` argument for a legacy input, or the run treats it as an empty value.
- **nf-builder:** when the Configure form adds an input to a legacy process, calls get `null` for it, as for a typed process (ADR 0066), so the project lints clean while the run fails until the user connects or replaces the argument. The oracle case `f306-legacy-inputs` records the run error (ADR 0081).
### 36. "`x` is not defined" is reported at the wrong position for some bare variables

```nextflow
process P {
    when:
    flag

    script:
    "x"
}

workflow {
    if (typo) { println(1) }
    println(items[idx])
    println([(key): 1])
    println("$name")
}
```

- **What happens:** `nextflow lint .` (26.10.7) reports six errors, not at the variables: 2:5 for `flag` (the line of the `when:` label, not line 3), 10:8 for `typo` (the `(`, not 10:9), 11:13 for `items` (correct) and 11:18 for `idx` (the `[`, not 11:19), 12:14 for `key` (the `(`, not 12:15) and 13:14 for `name` (the `$`, not 13:15). A variable that is not alone in its condition, brackets, parentheses or interpolation (`when: a && b`, `if (a && b)`, `x[i + 1]`, `$name.size()`, `${name}`) is reported at its own position.
- **Expected:** the error at the variable's own position, as for every other read.
- **nf-builder:** `undefined-name` (ADR 0083) ranges the name itself, or the whole `$name` interpolation; the corpus comparisons match by line and name, and the fixtures avoid the first four forms.

### 37. An undefined name in a parameter default passes lint

```nextflow
def greet(name, suffix = typo) {
    return "${name}${suffix}"
}

workflow {
    println(greet('a'))
}
```

- **What happens:** `nextflow lint .` (26.10.7) reports no error, but `nextflow run main.nf` fails with `ERROR ~ No such variable: typo` at the call. The same holds for a closure parameter default (`ch.map { v = typo -> v }`) and a `params` block default (`other: Integer = typo`): lint reports nothing for them (the run was checked for the function only). `VariableScopeVisitor` visits these defaults, but the final pass that reports unresolved variables (`ScriptResolveVisitor`'s `DynamicVariablesVisitor`) doesn't reach them, so the variable is never reported. A legacy `params.x = typo` value is not visited at all.
- **Expected:** lint reports `typo` is not defined.
- **nf-builder:** `undefined-name` reports nothing there, as lint doesn't (ADR 0083).

### 38. A typed caller can't read a legacy sole output, yet the run works

```nextflow
// modules/local/legacy_sole/main.nf
process LEGACY_SOLE {
    input:
    path reads

    output:
    path 'versions.txt', emit: versions

    script:
    """
    wc -l < ${reads} > versions.txt
    """
}
```

```nextflow
// main.nf
nextflow.enable.types = true

include { LEGACY_SOLE } from './modules/local/legacy_sole/main.nf'

workflow {
    legacy_out = LEGACY_SOLE(channel.fromPath("${projectDir}/data/*.txt"))
    legacy_out.view { v -> "versions: ${v}" }
}
```

- **What happens:** `nextflow lint .` (26.10.7) reports ``main.nf:10:16: Unrecognized method `view` for type Record { versions: ? }``, but `nextflow run main.nf -stub` succeeds and prints the file. Reading `legacy_out.versions` instead passes lint but fails at run time with "No such variable: versions" (bug 34). So a typed caller has no lint-clean way to read a legacy process's sole named output.
- **Expected:** lint types the call of a legacy process with one output as that output's channel, as the run does.
- **nf-builder:** oracle case `f322-sole-typed-caller` records the lint error (`expect: error`) and the successful run; Migrate to typed (ADR 0086) gives a lint-clean typed caller.

### 39. `Map<K, V>` params are not converted or checked

`main.nf`, with `p.json` holding `{"opts": {"k": 1}}`:

```nextflow
nextflow.enable.types = true

params {
    opts: Map<String, String> = [:]
}

workflow {
    println "values are strings: ${params.opts.values().every { v -> v instanceof String }}"
}
```

- **What happens:** `nextflow run main.nf -params-file p.json` (26.10.7) succeeds and prints `values are strings: false`: the value stays an Integer. A `List<String>` param converts `2` to `"2"`. `TypeHelper.asType` converts elements only for collection types and casts a map as a whole.
- **Expected:** map values are converted to `V`, or the run fails as it does for a scalar of the wrong type.
- **nf-builder:** the schema builder maps `Map` to `object` and doesn't compare value types (F-602, ADR 0092).

### 40. A list literal default for a `Set<E>` param fails lint

```nextflow
nextflow.enable.types = true

params {
    nums: Set<Integer> = [1]
}

workflow {
    println params.nums
}
```

- **What happens:** `nextflow lint .` (26.10.7) reports that the parameter "cannot be assigned to default value with type List<E>"; `[1].toSet()` lints clean. The runtime converts a list to a set for values given on the command line or in a params file.
- **Expected:** a list literal is accepted as a `Set<E>` default, as the runtime accepts a list value.
- **nf-builder:** found while checking the schema builder's type table (F-602, ADR 0092); nothing depends on it.
### 41. `nextflow module spec` crashes on `stdin` inside a tuple input

`modules/local/c/main.nf`:

```nextflow
process C {
    input:
    tuple val(a), stdin

    output:
    path "x"

    script:
    "true"
}
```

- **What happens:** `nextflow module spec -dry-run -namespace local modules/local/c` (26.10.7) prints `ERROR ~ Cannot cast object 'org.codehaus.groovy.ast.expr.VariableExpression@...[variable: stdin]' with class 'org.codehaus.groovy.ast.expr.VariableExpression' to class 'org.codehaus.groovy.ast.expr.MethodCallExpression'`. `nextflow lint` accepts the file, and a `stdin` input outside a tuple works (it gives an unnamed `string` entry).
- **Expected:** the component is an unnamed `string` entry, as for a top-level `stdin`.
- **nf-builder:** Update from process (F-604, FI-21) reads the component as an unnamed `string`.

### 42. `nextflow module spec` drops the `emit:` name of a tuple output

`modules/local/t/main.nf`:

```nextflow
process T {
    input:
    val meta

    output:
    tuple val(meta), path("*.bam"), emit: bam

    script:
    "true"
}
```

- **What happens:** `nextflow module spec -dry-run -namespace local modules/local/t` (26.10.7) writes the output as a list of two entries (`meta` and an unnamed `file`) with no name for the tuple. The same happens to the emit keys of an nf-core output map (`output: {html: [...]}`) read from an old meta.yml: they are dropped. The v1 schema has no field for them, although the registry API keys outputs by name. A non-tuple output keeps its `emit:` name.
- **Expected:** the tuple's emit name is kept, or the schema gives it a place.
- **nf-builder:** the same sections are written (the oracle check compares them, ADR 0093); the form labels such outputs by position.

### 43. `nextflow module spec` pairs old and new entries by position

`modules/local/p/main.nf` declares `val a` and `val c`; its old `meta.yml` is:

```yaml
name: local/p
input:
  - name: a
    type: string
    description: Description of a
  - name: b
    type: string
    description: Description of b
  - name: c
    type: string
    description: Description of c
```

- **What happens:** `nextflow module spec -dry-run -namespace local modules/local/p` (26.10.7) writes `c` with `description: Description of b` (and `b`'s type): the second old entry is paired with the second new one, though `c` has its own entry. A renamed input keeps its description by the same rule, which is the intent.
- **Expected:** an entry is paired with the old entry of the same name first, and only then by position.
- **nf-builder:** pairs by name first and by position only when that old entry's name is unused (`packages/engine/src/module-spec/merge.ts`); the oracle cases compare only renames and appends, where both agree.

### 44. `nextflow module spec` copies nf-core keys into `name`, and its output fails `module validate`

`modules/local/h/main.nf`:

```nextflow
process H {
    input:
    val meta

    output:
    tuple val(meta), path("*.html"), emit: html

    script:
    "true"
}
```

`modules/local/h/meta.yml` (the nf-core form):

```yaml
name: local/h
output:
  html:
    - - meta:
          type: map
          description: Sample
      - "*.html":
          type: file
          description: The report
```

- **What happens:** `nextflow module spec -dry-run -namespace local modules/local/h` (26.10.7) writes the second component as `name: '*.html'`: an unnamed component takes the old key as its name. With a `version`, `license`, `description` and a README added, `nextflow module validate -schema <module/v1/schema.json> modules/local/h` fails with ``$.output[0][1].name: does not match the regex pattern ^[a-zA-Z_][a-zA-Z0-9_]*$``. The same happens to `${task.process}` and the `eval` command strings of the nf-core fastqc module.
- **Expected:** the old key is not copied into `name` unless it is an identifier.
- **nf-builder:** the same names are written (parity, so the oracle check stays exact; case `f506-local-copy` records it); no v1 schema check is run, since every nf-core meta.yml would fail it (ADR 0093).

### 45. A samplesheet can't fill a `Duration` or `MemoryUnit` record field

`main.nf`, with `dur.csv` holding `id,v` and `a,1h` (the same with `MemoryUnit` and `a,2 GB`, or with a JSON file `[{"id": "a", "v": "1h"}]`):

```nextflow
nextflow.enable.types = true

record R {
    id: String
    v: Duration
}

params {
    input: Channel<R>
}

workflow {
    params.input.view { r -> "v=${r.v}" }
}
```

- **What happens:** `nextflow run main.nf --input dur.csv` (26.10.7) fails with ``Invalid record in samplesheet 'dur.csv' for parameter `input` -- Cannot cast object '1h' with class 'java.lang.String' to class 'nextflow.util.Duration'``. A `Duration` param given as `--t 1h` converts the same text.
- **Expected:** each row is converted to the declared type, as the Typed parameters page says, so the cell is converted like a command-line value.
- **nf-builder:** the samplesheet schema builder compares only Boolean, Integer, Float, String and Path columns with the record's fields (F-603, ADR 0096).

### 46. A `List<String>` record field from a samplesheet is split into characters

`main.nf`, with `list.csv` holding `id,tags` and `a,x;y`:

```nextflow
nextflow.enable.types = true

record R {
    id: String
    tags: List<String>
}

params {
    input: Channel<R>
}

workflow {
    params.input.view { r -> "tags=${r.tags}" }
}
```

- **What happens:** `nextflow run main.nf --input list.csv` (26.10.7) prints `tags=[x, ;, y]`: the cell text is converted as a collection of its characters, with no error.
- **Expected:** an error, or a conversion that splits on a documented separator.
- **nf-builder:** collections are not compared with samplesheet columns (F-603, ADR 0096).

### 47. Typed parameters leaves out how samplesheet cells map to record fields

Using the record from bug 45 with a `note: String?` field, in `main.nf`, `nextflow run main.nf --input x.csv` (26.10.7):

- **What happens:** with `id,note,extra` and `a,,e` the run prints a record with `note` null and the extra column `extra` kept; with `id,extra` and `a,e` the missing `note` column is accepted (null); with `id,note` and `,n` the run fails with ``Input record [id:null, note:n] is missing field 'id' required by record type 'R'``.
- **Expected:** the page (https://docs.seqera.io/nextflow/typed-parameters) says that an empty cell is null, that a column may be missing for a nullable field and must not be for a non-nullable one, and that extra columns are kept in the record.
- **nf-builder:** a field is required exactly when its column is in the samplesheet schema's `items.required` (F-603, ADR 0096); oracle case `f603-empty-required-cell` records the failure.

### 48. nf-docs leaves `Path?` record components and `Bag<Path>` inputs out of a process's inputs

Reproduced with nf-docs 0.4.0 and the pinned language server (`languageServer` in `upstream.json`, SHA-256 checked). `main.nf`, which passes `nextflow lint` on 26.10.7:

```nextflow
nextflow.enable.types = true

/**
 * One.
 *
 * @param id The id.
 * @param a The first file.
 * @param b The optional file.
 */
process ONE {
    input:
    record(
        id: String,
        a: Path,
        b: Path?
    )

    output:
    stdout()

    script:
    'echo x'
}

/**
 * Two.
 *
 * @param reports All the files.
 */
process TWO {
    input:
    reports: Bag<Path>

    output:
    stdout()

    script:
    'echo x'
}

workflow {
    ONE(record(id: 'a', a: file('a'), b: null))
    TWO(channel.of(file('a')).collect())
}
```

In a git repository holding it: `nf-docs generate . --format json -o out.json --language-server language-server-all.jar --no-cache`, then read each process's `inputs`.

- **What happens:** `ONE` lists `id` (`val`) and `a` (`path`) only; `b` is missing. `TWO` has no inputs. The `@param` text for `b` and `reports` is not shown anywhere.
- **Expected:** every input is listed with its type and description.
- **nf-builder:** the samplesheet-multiqc template uses both shapes (`FASTQC` `fastq_2`, `MULTIQC` `reports`); its oracle case records them as `docs.known` (ADR 0095). The published site of a project built from it lacks those two inputs until nf-docs is fixed.

### 49. A UTF-8 byte order mark at the start of a script fails to parse

Reproduced with the pinned 26.10.7 dist. Write `main.nf` as the bytes `EF BB BF` followed by:

```nextflow
nextflow.enable.types = true

workflow {
    main:
    println 'hello'
}
```

For example, save the script as `plain.nf`, then `printf '\xef\xbb\xbf' | cat - plain.nf > main.nf`.

What happens: `nextflow lint .` reports "Unexpected character" at 1:1 and "Module could not be parsed"; `nextflow run main.nf -stub` fails with "Script compilation failed". The same file without the three bytes lints clean and runs.

What should happen: the byte order mark is skipped, as Groovy and most editors do; files saved by some Windows editors start with one.

How nf-builder handles it: our lexer agrees ("Unexpected character"). Import keeps the bytes as they are (ADR 0057). Include pipeline's GitHub route refuses such an entry script with that reason instead of the static typing one (F-414, ADR 0128).

### 50. nf-metro can't render a station with seven or more branches

Reproduced with nf-metro 2.1.0 (`tools/oracle/nf-metro-requirements.txt`). `fan7.mmd`:

```text
%%metro line: main | L0 | #4f7cff
%%metro line: l2 | L1 | #d95f02
%%metro line: l3 | L2 | #1b9e77
%%metro line: l4 | L3 | #e7298a
%%metro line: l5 | L4 | #7570b3
%%metro line: l6 | L5 | #a6761d
%%metro line: l7 | L6 | #00838f
graph LR
    a[FETCH]
    t0[STEP_NUMBER_0]
    t1[STEP_NUMBER_1]
    t2[STEP_NUMBER_2]
    t3[STEP_NUMBER_3]
    t4[STEP_NUMBER_4]
    t5[STEP_NUMBER_5]
    t6[STEP_NUMBER_6]
    a -->|main| t0
    a -->|l2| t1
    a -->|l3| t2
    a -->|l4| t3
    a -->|l5| t4
    a -->|l6| t5
    a -->|l7| t6
```

`nf-metro render fan7.mmd -o fan7.svg`

- **What happens:** `RuntimeError: planned fan member route drifted`. Fans of 7, 8, 9, 10 and 12 fail; the same map with six branches renders.
- **Expected:** the map renders, or an error names the limit.
- **nf-builder:** a workflow where one step feeds seven or more final steps makes such a map. The `.mmd` is still written, and the Metro map page says it couldn't be drawn.

### 51. nf-metro can't read a map that ends in a space or a tab

- **Component:** nf-metro 2.1.0
- **Checked:** 2026-12-23, nf-metro 2.1.0 in plain Python, no nf-builder code

The file below, with one space after the last newline (`printf ' ' >> space.mmd`):

```text
%%metro line: main | Main | #4f7cff
graph LR
    a[A]
    b[B]
    a -->|main| b
```

`nf-metro render space.mmd -o space.svg`

- **What happens:** `unexpected error: Earley should not generate multiple start symbol items! Please report this bug.` A tab does the same. The map renders without the space, with extra newlines, or with a line that holds only spaces.
- **Expected:** the map renders.
- **nf-builder:** a code editor that indents the last line leaves such a file. The Metro map page then says the map couldn't be drawn (issue 139).

### 52. nf-docs drops the fences of a code block in a description

- **Component:** nf-docs 0.4.0
- **Checked:** 2026-12-23, with the pinned language server; `main.nf` passes `nextflow lint` on 26.10.7

```nextflow
nextflow.enable.types = true

/**
 * Run it like this:
 *
 * ```bash
 * nextflow run .
 * ```
 */
process ONE {
    output:
    stdout()

    script:
    'echo x'
}

workflow {
    ONE()
}
```

`nf-docs generate . --format json --no-cache -o out.json --language-server <pinned jar>`

- **What happens:** `processes[0].docstring` is `"Run it like this:\nnextflow run ."`: the fence lines are gone with the blank lines (bug 30), so the site shows the command as part of the sentence.
- **Expected:** the code block stays, as descriptions are Markdown.
- **nf-builder:** the Docs site page says that the site shows this code as ordinary text (F-726).

### 53. nf-docs never shows a function's `@param` and `@return` texts

- **Component:** nf-docs 0.4.0
- **Checked:** 2026-12-23, with the pinned language server; `main.nf` passes `nextflow lint` on 26.10.7

```nextflow
nextflow.enable.types = true

/**
 * Doubles a number.
 *
 * @param n The number to double
 * @return Twice the number
 */
def twice(n: Integer) -> Integer {
    return n * 2
}

workflow {
    println(twice(2))
}
```

`nf-docs generate . --format json --no-cache -o out.json --language-server <pinned jar>`

- **What happens:** in `functions[0]` the description of `n` and `return_description` are empty, and `return_type` is empty too.
- **Expected:** `The number to double`, `Twice the number` and `Integer`.
- **nf-builder:** the Docs site page marks both texts as not on the site (F-726).

### 54. nf-docs leaves out every input after a record input, and outputs with an optional or generic type

- **Component:** nf-docs 0.4.0
- **Checked:** 2026-12-23, with the pinned language server; `main.nf` passes `nextflow lint` on 26.10.7

```nextflow
nextflow.enable.types = true

/**
 * One.
 *
 * @param id The sample name
 * @param count How many times
 * @return copy The copy
 */
process ONE {
    input:
    record(id: String)
    count: Integer

    output:
    copy: Path? = file('a.txt', optional: true)

    script:
    'touch a.txt'
}

workflow {
    ONE(record(id: 'a'), 1)
}
```

`nf-docs generate . --format json --no-cache -o out.json --language-server <pinned jar>`

- **What happens:** `processes[0].inputs` has only `id`; `count` is missing. `outputs` is empty: `Path?` is left out, as is `List<Path>`. The inputs of bug 48 have the same cause.
- **Expected:** `count: Integer` is listed with its description, and so is `copy: Path?`.
- **nf-builder:** the Docs site page marks these rows as not on the site (F-726).
