# 0088. Insert a registry module as Nextflow installs it, with `.module-info`, and treat registry subworkflows as registry folders

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-504 inserts a registry module (IO-32, LA-14, LA-23). The registry snapshot (ADR 0058, F-501) holds each bundle's files, include name, pinned requires and tar.gz checksum. ADR 0009's spike result left `.module-info` unwritten until its checksum was verified with the oracle. ADR 0055 and ADR 0063 count only `modules/<ns>/<name>/` as registry folders, so vendored nf-core subworkflows were listed with the project's own files. F-504 needs F-302's connection targets and `tuple-arity` lint (ADR 0064) for inserted modules. Plan: `docs/plan/handoff/plan-F-504.md` (deleted on merge).

A researcher read `io.seqera.npr.client.ModuleChecksum.computeDirectory` and `nextflow.module.ModuleStorage` in the pinned 26.10.7 jars:

- The checksum is one SHA-256 over every regular file in the module folder except `.module-info`, at any depth, sorted by the bytes of the relative path (`/` separators); each file feeds its relative path's UTF-8 bytes then its raw bytes, with no delimiter; the result is lowercase hex.
- `.module-info` is a Java properties file: an optional `#<date>` comment, `checksum=<hex>`, `registryUrl=https\://registry.nextflow.io/api`.
- Install skips archive entries under the bundle's top-level `tests/` and `modules/` (`isExcludedEntry`), and refreshes the checksum after vendoring a workflow module's requires.
- `nextflow module list` reports OK for folders written this way; the F-102 fixture's `.module-info` matches its original release, not its edited files (MODIFIED).

## Decision

- **Insert** is one engine command, `insertRegistryModule` (AR-21), planned by `EngineApi.registryInsertPlan` and fed the bundle the page fetched from the snapshot (`RegistryClient.bundle`). It writes the bundle at `modules/<ns>/<name>/` without its top-level `tests/**` and `modules/**`, vendors each pinned require at `<folder>/modules/<req>/`, adds the include and the call, and writes a `.module-info` (no date line, so output is deterministic) in every vendored folder, using a small synchronous SHA-256 in the engine (no new dependency).
- **Reuse:** a folder already present is reused whatever its version and never overwritten; the message says so. Version checks wait for F-506. Calling an included module again offers an alias (`include { X as X_2 }`), as F-111's note asks.
- **Refusals:** bundle paths that are absolute, contain `.` or `..` segments, `\` or NUL, name `.module-info`, or repeat are refused, as are bundles with binary (base64) files until a follow-up (F-407 stores binaries), modules with `version: null`, and any insert in read-only mode (ADR 0056).
- **Registry subworkflows** (`subworkflows/<ns>/<name>/`, `local` excluded) are registry folders (amends ADRs 0055 and 0063): read-only parts, the Registry modules group and the workflow summary include them. rnaseq's summary goes from 9 to 18 registry entries.
- **Lint-only connection step.** The Hello world connection lints clean; its stub run fails on tuple arity ("Input tuple does not match tuple declaration"), recorded as `expect: error` in oracle cases `f504-insert-fastqc` and `f504-insert-twice`. Widening `tuple-arity` is a follow-up note.
- `biome.json` ignores `tools/oracle/cases/f504-*` so the vendored trees stay byte-exact.
- F-302 joins F-504's `depends_on` (`scope-change`).

## Consequences

- An inserted module matches what `nextflow module install` would leave, so `nextflow module list` shows it as OK and a later update can compare checksums.
- The engine owns a SHA-256 implementation, covered by known-answer tests. The CI `oracle` job lints and stub-runs the `f504-*` cases but does not run `nextflow module list`; the `.module-info` checksum is pinned by a unit golden (fastqc matches the checksum Nextflow wrote for the same release) and was checked with `nextflow module list` locally.
- Checked by `e2e/registry-insert.spec.ts` (F-504 steps 1 and 2), oracle cases `f504-*`, and engine and web unit tests.

## Alternatives

- No `.module-info`: `nextflow module list` would not know the module; rejected once the algorithm was verified.
- Copy every bundle file: differs from install and breaks the checksum.
- WebCrypto SHA-256: async, so the pure engine command couldn't compute it.
- Overwrite a present folder with the snapshot's version: loses local edits; F-506 handles updates.
