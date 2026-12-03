# 0086. Migrate a legacy process to typed as one command, with a narrow availability rule

- Status: Accepted (agent)
- Date: 2026-12-03

## Context

UX-45 asks for a "Migrate to typed" action on legacy processes. ADR 0081 moved it out of F-306 into F-322, because it needs a migrator and a rule for when one is available, and the vendored `migrate-nextflow-code` skill says a migration needs judgement (`Path` or `List<Path>`, records, the order of callers and callees). ADR 0043 lists the engine API and ADR 0007 requires a diff and a confirmation before anything migrates.

Checked on Nextflow 26.10.7 (oracle cases `f322-*`):

- Two typed outputs lint with the LA-37 warning "several outputs"; one `record(...)` output lints clean and runs, and a typed caller reads its fields with `x.map { r -> r.name }`.
- A legacy caller of the migrated process lints and runs with `P.out.map { r -> r.name }` (LA-14). A legacy `P.out.a` on a record output, or `.out` read whole, does not keep its meaning.
- A sole typed output written `a = file('a.txt')` keeps `P.out.a` working for legacy callers; written as a bare `file('a.txt')` it fails at run time ("No such property: a"). A typed caller reads such a process through the call itself (`r.view()`), as for any sole output.

## Decision

- **Command.** `MigrateProcess {path, name, types}` (`kind: "migrateProcess"`, label "Migrate NAME to typed") is added to `EditCommand` and `EDIT_COMMAND_KINDS`. It is one patch set, so one undo step. History keeps labels, not commands, so this is not a stored format.
- **API.** `DeclarationFormResult.migration` (`{inputs}` or null) and `EngineApi.migrationPreview({at, types})` (read-only; the legacy text, the typed text and the files whose readers change) amend ADR 0043's list. A form read before the project changed is refused as stale, as for every popup edit.
- **Inputs.** The user picks the type of each declared input name; a `path` starts as `Path`, a `val` has to be given one. An empty type, or text that doesn't parse as typed, is refused. Type names are not validated beyond parsing: lint reports the rest.
- **Outputs.** Outputs are written without types. `val x` becomes `x`; `path p` becomes `file(p)`; a `tuple` becomes `tuple(...)`. Two or more outputs, each with an `emit:`, become one `record(name: value, ...)` output; a sole output is its value, and named (`name = value`) when it has an `emit:`.
- **Readers.** With a record output, a typed `x.name` and a legacy `P.out.name` become `x.map { r -> r.name }` and `P.out.map { r -> r.name }`. With a sole emit output a read through the call or a variable holding it becomes `x`; a legacy `P.out.name` stays.
- **Flag.** The file gains `nextflow.enable.types = true` before its first item, after the comments above it (a doc comment stays on its process). A file that already has the flag gets no second one; `= false` is switched to `true`.
- **Availability.** The action is offered only when none of these holds: another legacy process or workflow in the file (`file-mixed`, LA-13); a `when:` section; a `shell:` section, a deprecated `file` line, a closure argument or a comment inside an input or output line (`code-row`); an input that is not a `val` or `path` (`input-qualifier`), declares no name (`input-unnamed`) or has options (`input-options`); an output that is not a `val` or `path`, including inside a `tuple` (`output-qualifier`), has options other than `emit:`, `topic:` or `optional:` (`output-options`), is a glob `path` (an argument with `*`, `?`, `[` or `{` outside `${...}`, `output-glob`), or has no `emit:` among several (`output-unnamed`); a pipe-fed call (`piped-call`); with several outputs, any caller use of the result other than `.<emit>`: `.out` whole or by position, a whole call result, or a holder used whole (`whole-read`).
- **LA-14.** A process that legacy code calls is offered the action; oracle cases `f322-migrated`, `f322-legacy-callers-migrated` and `f322-sole-legacy-callers-migrated` lint and run.
- **UI.** The popup's button is not rendered in read-only mode or while the draft has unapplied edits. The dialog shows a Monaco diff editor in a lazy chunk (no new dependency, QA-01), a type field per input, the files whose readers change, Confirm and Cancel; Cancel changes nothing.
- **Not done.** No quick fix on the LA-35 suggestion, no migration of workflows, params or whole files, no records for tuple inputs, no topic channels for versions outputs.

## Consequences

The action is rare on purpose: an nf-core module with a topic, `optional:` or glob output stays legacy until the user edits it in the Code tab. A multi-output process is migrated only when its callers read it by name. The rule is tested by one process per reason (`form/migrate.test.ts`), the property harness checks that no other command makes a legacy process typed, and the oracle cases check the code.

## Alternatives

- One typed output per `emit:`: lints with the LA-37 warning, so UX-45's "lint clean" would not hold.
- A bare value for a sole emit output: breaks a legacy caller's `.out.name` at run time.
- Rewriting legacy `.out.name` of a sole output to `.out`: more rewriting for the same result as keeping the name.
- Guessing `files(...)` for globs: a judgement the user makes in the Code tab.
