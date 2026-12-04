# 0092. Build `nextflow_schema.json` in a form, validate it with a precompiled Ajv 2020-12 validator, and keep it in step with the params block

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-602 (FI-10 to FI-12) asks for a schema builder with groups and every parameter property, Ajv validation, and sync with the `params` block. ADR 0003 names Ajv; the research note `docs/research/2026-11-21-schema-builder-and-stagenest.md` (Q9) found nf-schema-builder unlicensed, so we build our own form, and found that runtime Ajv compiles with `new Function`, which QA-30 forbids. nf-schema v2 expects JSON Schema 2020-12 with `$defs` groups joined by `allOf` (vendored `nextflow-schema` skill). ADR 0084 left schema and config updates on a param rename to F-602; ADR 0079 left the `undocumented-param` action and Create to F-602; ADR 0061 left the config `params` card's relation to the schema to F-602. Nextflow itself never reads `nextflow_schema.json`; only the nf-schema plugin does. Plan: `docs/plan/handoff/plan-F-602.md` (deleted on merge).

## Decision

- **Dependency.** `ajv` 8.20.0, pinned exactly: a root dev dependency for the generator and an engine runtime dependency for its small `ajv/dist/runtime/*` helpers. `pnpm gen:schema-validator` precompiles the official 2020-12 meta-schema with Ajv's standalone code into `packages/engine/src/generated/json-schema-2020-12.js` (generated; `--check` runs in `pnpm check`); the generator rewrites Ajv's one CommonJS `require` of `ajv/dist/runtime/equal` into an ESM import and fails on any other `require`, `eval` or `new Function`. The validator runs in the engine worker (outside QA-01); the engine's `"sideEffects": false` (ADR 0093) keeps it out of the page's bundle.
- **Draft.** FI-12's draft is confirmed as 2020-12. A draft-07 `$schema` warns (`schema-draft`); `definitions` groups are still read. nf-schema's own meta-schema is not used.
- **Our checks** beside the meta-schema: `schema-group-unused` (a `$defs` group missing from `allOf`, with a fix), `schema-default` (a default that doesn't match its type, enum or pattern, checked by our code, since compiling the user's schema with Ajv would need eval), `schema-duplicate`. `schema-json` and `schema-invalid` are errors, the rest warnings. An empty `allOf: []`, as the blank template ships, is not reported, although the 2020-12 meta-schema asks for at least one item.
- **Form and writing.** The root `nextflow_schema.json` opens in a schema tab with Form, Split and Code (other JSON files keep Monaco, ADR 0059). One command, `updateSchema {path, form}` (AR-21, amends ADR 0043's command list), splices only the entries that changed: unknown keys and untouched bytes are kept, indentation is read from the file, new objects are expanded and short scalar arrays inline, and new keys follow type, format, pattern, enum, default, description, help_text, hidden. A missing file is created (`$schema` 2020-12, `title`, `type: object`, `$defs`, `allOf`). A new group's key is the snake_case of its title. Reordering by native drag and drop and by keyboard Move up, Move down and Move to group. Read-only below 1024 px (F-703) and while the JSON doesn't parse. `EngineApi.schemaView` added.
- **Sync (FI-11)** covers the entry script's typed `params` block only: `schema-missing-param` (fix adds the entry), `schema-extra-param` (fix adds the param), `schema-param-type` and `schema-param-default` (fixes change the params block). The type table, checked against Nextflow 26.10.7's conversion code and runs: Boolean–`boolean`; Integer–`integer` (`number` is loose); Float–`number` or `integer`; String–`string` with any format; Duration, MemoryUnit and VersionNumber–`string`; Path–`string` with `file-path`, `directory-path` or `path`; List, Set and Bag of scalars–`array`; Map–`object`; `Value<V>` as V; channels, records, tuples and iterables are not compared. A type fix is offered only when the default still fits (`times: Float = 2` lints clean). Projects with `params.x =` assignments or config-only params get no sync diagnostics; config `params` values are not compared.
- **Renames follow.** A param rename from the params form or the Code tab (ADR 0084) also renames its schema entry and `required` entries and the `params.old` reads and assignments in the root `nextflow.config` and its static `includeConfig` closure, outside registry folders. Renaming an entry in the builder renames the param too when the params block declares it; one undo step either way. This amends ADR 0084; the `f305-forms` and `f305-output-removed` oracle trees' schemas follow the rename.
- **`undocumented-param`** (amends ADR 0079) no longer fires for params absent from the schema (`schema-missing-param` covers them) and always opens the builder at the entry; with no file, its action creates `nextflow_schema.json` from the params block in one undo step.
- **Host scan.** The worker bundle carries `https://json-schema.org/draft/2020-12/` identifiers, listed as never fetched.

## Consequences

- The schema stays valid and in step with the params block without hand-editing JSON, and published docs (nf-docs reads the schema) follow.
- The meta-schema validator is a generated file to regenerate when Ajv is bumped; Renovate's Ajv update must be followed by `pnpm gen:schema-validator`.
- Our own default checks can drift from nf-schema's; they cover type, enum and pattern only.
- Checked by `e2e/schema-builder.spec.ts` (F-602), engine unit tests (JSON tree, writer, sync, validation, renames), goldens for oracle cases `f602-start`, `f602-param-added`, `f602-type-fixed` and `f602-renamed`, the property harness, and `test/gen-schema-validator.test.ts`.

## Alternatives

- Runtime Ajv in the worker: works only because a meta CSP doesn't govern workers (ADR 0040); fragile.
- Embedding nf-schema-builder: no licence.
- Validating with nf-schema's meta-schema: a third-party file on no host list.
- Rewriting the whole file on each edit: loses the user's formatting and unknown keys.
- Changing the blank template's empty `allOf`: touches many oracle copies for a check nf-schema doesn't fail on in practice.
