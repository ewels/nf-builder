# 0093. Edit `meta.yml` in a form and regenerate its inputs and outputs from `main.nf` in the engine

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-604 (FI-20, FI-21) asks for a `meta.yml` form and "Update from process", which regenerates inputs and outputs from the module's `main.nf` "as `nextflow module spec` does", shown as a diff to confirm. ADR 0059 opened `meta.yml` in Monaco as YAML and left its validation to F-604. The pinned Nextflow 26.10.7 has `nextflow module spec` (`ModuleSpec`, `ModuleSpecVisitorV1`/`V2`, `ModuleValidator`); running it showed three defects (upstream bugs 42 to 44) and a crash (41). Registry folders are read-only (ADR 0091). `yaml` 2.9.1 is in ADR 0003's stack but was only a dev dependency of the engine. Plan: `docs/plan/handoff/plan-F-604.md` (deleted on merge).

## Decision

- **Port in the engine.** `packages/engine/src/module-spec/` ports `fromYaml` (v1 and nf-core forms) and the V1, V2 and workflow visitors onto our AST, with the output naming and type rules observed in the real tool; the module spec schema is the registry's, not a language version's, so no pack interface. `yaml` 2.9.1 becomes a runtime dependency of `@nf-builder/engine`, loaded only in the worker (outside QA-01); the engine package declares `"sideEffects": false` so the page's value imports from the engine index don't pull `yaml` into the initial bundle.
- **What Update rewrites.** Only the `input`, `output` and `topics` pairs, spliced in place; every other byte (comments, header, `$schema`, `name`, key order, `requires`) stays. This narrows "as `nextflow module spec` does" to FI-21's "inputs and outputs".
- **Matching old descriptions.** By name first, then by position when no new entry uses the old name; tuples match tuples. Equal to `module spec` on renames and appends, and fixes bug 43 on removals. Code types win; an old type fills a null; old placeholders count as null.
- **Parity kept** for bug 42 (a tuple output loses its emit name). **Not kept** for bug 44: an old entry's name is carried to an unnamed generated entry only when it is a valid identifier (`^[a-zA-Z_][a-zA-Z0-9_]*$`), so nf-core component keys such as `'*.html'` are not copied into `name`. Other keys on an old entry (such as nf-core's `ontologies`) are carried through, as `module spec` does. An engine test compares our update of `f506-local-copy`'s fastqc with real `module spec` output, apart from that `name` deviation. A typed workflow emit with no declared type gets no type, where `module spec` infers `channel`: a known narrowing.
- **Commands.** `updateModuleSpec {path}` and `setModuleSpecField {path, field, value}` (AR-21, amends ADR 0043's command list); one undo step each. `EngineApi` gains `moduleSpecView` and `moduleSpecUpdatePreview` (amends ADR 0043). The form edits name, description, keywords, authors, maintainers, tools, and each input's, output's and topic's type, description and pattern; adding, removing or reordering ports only through Update or Code; version and licence through Code. A field edit replaces existing scalars in place and reprints a top-level pair otherwise.
- **Tabs.** A file whose basename is exactly `meta.yml` opens in Form, Split and Code (amends ADR 0059's code-only YAML). The form is read-only behind a banner while the YAML has errors or the root isn't a map, in registry folders (Update disabled with the FI-22 reason), and below 1024 px (F-703). Update needs a sibling `main.nf` with exactly one process or named workflow; otherwise it is disabled with the reason. The diff reuses the lazy Monaco diff, generalised to `code/text-diff.tsx`.
- **Validation.** Outside registry folders: YAML syntax errors (`module-spec-yaml`, error), count mismatches and placeholders in `ModuleValidator`'s wording (`module-spec-count`, `module-spec-placeholder`, warnings). No schema `required` or type-enum checks in v0.1: every nf-core-format `meta.yml` would be flagged.
- **Oracle.** A case key `moduleSpec: {module, namespace, expected, known}` runs `nextflow module spec -dry-run` and compares `input`, `output` and `topics` with the expected file (no workflow change; CI's `oracle` job runs it). Cases `f604-start`, `f604-inputs`, `f604-updated` (idempotence), `f604-typed`, `f604-typed-record`, `f604-workflow`, and a check on `f506-local-copy`.
- **Not done:** creating a `meta.yml` for a module that has none.

## Consequences

- A local module's `meta.yml` follows its process with one click and a reviewed diff, without losing the rest of the file.
- Our output differs from `module spec` only where recorded (bug 43, the narrowed rewrite, the workflow emit type); the oracle check holds us to the rest.
- Adding or removing a tool in the form reprints the `tools` pair, so its formatting is normalised.
- Checked by `e2e/module-spec.spec.ts` (F-604), engine unit tests against fixtures taken from real `module spec` output, a corpus test over every corpus `meta.yml` (read without throwing, preview idempotent), the property harness, and the oracle `moduleSpec` checks.

## Alternatives

- Running `nextflow module spec` itself: needs Java in the browser.
- Rewriting the whole file as `module spec` does: drops comments and reorders keys the user wrote.
- Strict v1 schema validation: flags every nf-core `meta.yml` (`eval`, map-form outputs).
- A YAML library other than `yaml`: it is already pinned and in ADR 0003's stack.
