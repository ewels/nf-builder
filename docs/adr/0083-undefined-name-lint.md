# 0083. Report a name that is read but not defined as a pack lint, ported from nf-lang's name resolution

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

`nextflow lint` reports an error "`x` is not defined" for a variable read or an implicit call that resolves to nothing (`VariableScopeVisitor.java#L347` and `#L803`, `ScriptResolveVisitor.java#L326`). We had no code for it: the include codes cover the names an include gets wrong, and `agent-output` claims only `eval` and `env` in an agent output. F-321 (draft lints in the Code tab) needs it for its first step: a reference to an unknown name typed in the popup. F-108 already re-implements the scoping rules for workflow statements, to give code nodes their ports, but nothing more.

## Decision

- A new code `undefined-name` (error, LA-55, origin `lint`, `lintPattern` ``/^`[^`]+` is not defined$/``), computed by a pack rule (`packages/lang-2610/src/lints/undefined.ts`) over the file's AST. The rule needs one file, the catalogue and the include bindings that `LintContext` already carries, so it is not an engine pass like the `include-*` codes (which need other files' parses). Being a `lint`-origin code, it joins the F-112 fixture harness and the corpus lint comparison with no new plumbing. The message is nf-lang's wording plus advice: "check the spelling, or include or define it" for a call or an uppercase name, "check the spelling, or declare it with `def`" for another variable.
- The rule is a port of nf-lang's name resolution, not a reuse of F-108's `free-variables.ts`: that one stays in the engine and answers a different question (which variables a statement reads), and a pack cannot import the engine (AR-31). The port covers workflows (takes, then main, then emits, publishers, `onComplete`, `onError`), legacy and typed processes (inputs, `when`, script, stub, directives, outputs, topics, each under nf-lang's DSL scope and in its order), agents, functions, `output` blocks and closures (parameters, the implicit `it`, also for `{ -> it }`). Every rule below was checked against `nextflow lint` 26.10.7:
  - the DSL names come from the catalogue (`constants`, `functions`, `operators`, `directives`, `agentDirectives`, `processSections`); the three things it does not list are `task` and `template` (`ProcessDsl.java`) and the `stdin` and `stdout` variables of process input and output sections;
  - legacy workflows see the operators as values and calls, typed ones do not;
  - an assignment to an unknown name declares it at the workflow or process scope, also from inside a closure, and nowhere in a function (where the read is then reported); `x += 1` on a name reports nothing; `set` and `tap` with one bare-variable closure declare it;
  - a block's `def`s end with it, except that the main block's are visible to the workflow's emits, publishers and handlers;
  - a typed output `name: Type` needs a variable of that name, a bare name is a read, and `name = value` reads the value;
  - an implicit call is reported when it names no DSL function, declaration or include: a local closure called as `f(1)` is reported, and a function used as a value is too;
  - an included process, workflow or function is a value in workflow scope only, a call anywhere.
- The report is a range on the name; a bare `$name` interpolation is reported from its `$`, as nf-lang does.
- When the construct can't be decided reliably the rule reports nothing. **Not reported:**
  - the default of a function or closure parameter and `params` block values: nf-lang's scope visitor visits them, but its final pass that reports unresolved variables does not reach them (upstream bug 37); the value of a legacy `params.x =` is not visited at all;
  - top-level statements and `output` block calls (the directive names of an output block are not in the catalogue);
  - unknown classes and types (`new Foo()`, a qualified `a.b.C`), and a variable read whose name starts with an uppercase letter or with `groovy`, `java`, `javax`, `org`, `com`: it may be a class (the default imports are the whole of `java.lang`, `java.util`, `java.io`, `java.net`, `groovy.lang` and `groovy.util`, which the catalogue does not list). A name of a declared or included process, workflow or function, an unresolved include, or the object of `.out` (`FASTQC.out.zip` for a module never included) can't be a class and is reported;
  - a file the grammar rejects (nf-lang stops before name resolution; a builder error alone does not stop it);
  - a declaration the parser keeps as unparsed text because of a builder error (ADR 0004), such as a typed input in a legacy process: nf-lang keeps analysing it with the invalid part dropped, we cannot. This is the one place the corpus comparison allows a miss, and it holds the three errors of the malformed fixtures `typed-legacy-mixed.nf` and `typed-without-flag.nf`;
  - a name an include from a plugin or an external source brings (a name whose include target is a missing file, or a file without that name, is reported, as nf-lang leaves it undeclared);
  - the extra calls inside a mistyped `index` closure of an output block, and a name inside a module that a caller reads when nf-lang also fails the caller (seen once on a mutated rnaseq tree; not reproduced in isolation).
- The rule can disagree with lint's position in four places, where nf-lang puts the error one column early, at `(`, or on the label's line: a bare variable as an `if` condition or the only index of `x[i]`, a parenthesised map key, and a bare variable as a legacy `when:` expression (reported on the `when:` line). The range stays on the name (upstream bug 36).

## Consequences

- Any project with an unknown name now has an error diagnostic; Apply is unaffected (ADR 0069). F-321 builds its Code tab marker on this code.
- Checks: the pack's fixtures `undefined-name/{positive,negative}` (the oracle reproduces the positive one's recorded lint errors), `undefined.test.ts` for each rule above, and two corpus tests run by `pnpm test:corpus`. `undefined-names.corpus.ts` compares every "is not defined" error nf-lang recorded on the pinned pipelines and the malformed fixtures with ours by file, line and name, and requires that we report nothing extra. The pins carry no such errors, so their half is silence on large real code; the positive half is the malformed fixture `undefined-names.nf` (three errors, outside any unparsed item, which fails the test if the rule is off), plus the three errors in `typed-legacy-mixed.nf` and `typed-without-flag.nf` that sit in unparsed items. `undefined-names-mutated.corpus.ts` renames identifiers at random (seeded) in copies of every pin, runs the pinned `nextflow lint` on them and compares by file, line and name: on the committed seed about 660 errors, all reported by us and none extra.
- Upstream bugs 36 and 37 record what lint does not report or reports at another place.

## Alternatives

- An engine pass of origin `model` reusing `free-variables.ts` (the plan's first reading): it would cover workflow statements only and need processes, closures and typed outputs added in the engine, outside the fixture harness, with its own corpus comparison.
- Report uppercase names too, from a list of JDK and Groovy class names: a list that long can't be kept honest, and a missed unknown class is the safe error.
- Report every name inside an unparsed declaration by a text scan: it would report wrongly where nf-lang's own scoping differs.
