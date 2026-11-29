# 0072. Edit doc comments as per-row descriptions, rewrite them in tag style, keep tags in step on renames, and check them against nf-docs

- Status: Accepted (agent)
- Date: 2026-11-29

## Context

LA-50 to LA-52 and UX-46 ask for descriptions on processes and their ports, stored as a Groovydoc block in the format nf-docs reads (ADR 0013). ADR 0066 gave the Configure form one `description` (the comment's text before its first tag) and kept the tags verbatim in `docTags`. That leaves `@param` and `@return` lines stale after an input or output rename, and gives the user no way to describe a port.

nf-docs 0.4.0 (`nf_docs/extractor.py`, `_parse_groovydoc_comment`, read and run on 2026-11-29):
- `@param <name> <text>` and `@return <name> <text>`; an unnamed `@return <text>` is also read, and continuation lines are joined to the tag's text with a space.
- A comment may instead have `Inputs:` and `Outputs:` sections of bullets, `- name: text` or `- - name: text`.
- A tuple input's description joins its components as "`a`: x; `b`: y".
- Workflow takes and emits get no descriptions (ewels/nf-docs#17), so they can't be checked against nf-docs yet.
- It needs the Nextflow language server jar (ADR 0013 pins it) and, with Python 3.10 or later, 19 packages from PyPI (eight direct). Its JSON goes to a file with `-o`.

Nothing in the app can edit takes and emits yet: that is F-316 (workflow Configure form, removals and renames).

## Decision

**Form shape** (supersedes ADR 0066's "tags kept verbatim"; amends the form in ADR 0066):
- Each named input and output row of a typed process's form gains `description: string` (a one-line field, UX-46).
- `docTags` is replaced by `docKept: readonly string[]`: the lines of the comment that the form doesn't own. These are unknown tags, orphan `@param` or `@return` tags that name nothing in the process, and the tags of record and tuple inputs (code rows, which the form shows read-only).
- `description` stays the Markdown text before the first tag or `Inputs:` / `Outputs:` line.
- The parser and printer are one pure module in `lang-core` (`doc-comment.ts`), shared by the engine and, later, the pack's lints.

**Reading** (LA-51): both styles are read, tag style first. Descriptions of named inputs and outputs come from `@param` / `@return` entries or list bullets; a sole unnamed output takes an unnamed `@return`.

**Rewrite rules** (LA-50, LA-51, LA-52):
- A change to the Markdown description or any row description rewrites the whole comment in tag style: text, a blank line, a `@param` per input in input order, a `@return` per output in output order (`@return <text>` for an unnamed output), then the kept lines. A row with no description gets no tag. Multi-line tag text is joined to one line. With nothing to write, the comment is removed.
- Otherwise, a renamed or removed input or output renames or removes its tag in place, in either style, and every other byte of the comment stays.
- Otherwise the comment is untouched, so a list-style comment is only converted when its content is edited.
- Validation refuses `*/` in any description, and a Markdown line that starts with `@`, `Inputs:` or `Outputs:`, because nf-docs would read it as a tag or section. The refusal carries `fields` as for other form errors.

**Details pane** (UX-46): `DeclarationDetails` gains each port's description, built from the callee's comment with the port ids the projection assigns. A tuple port joins its components as nf-docs does. The parser replaces `docSummary`.

**Out of scope here.** Workflow takes and emits and legacy processes in Configure wait for F-316 and F-306. Parameter docs live in the schema (LA-53, F-602).

**Docs oracle** (extends ADR 0019; build-time tooling under ADR 0017):
- An oracle case with `docs: {expect: ok}` is run through `nf-docs generate <dir> --format json --no-cache -o <file> --language-server <pinned jar>` and the JSON is compared with the doc comments read by an independent copy of the parser in `tools/oracle` (tools stay standalone). Process descriptions and each input's and output's description must match. Cases `f311-doc-described` and `f311-doc-renamed` carry it. A recorded JSON file supports a unit test without Python.
- nf-docs 0.4.0 is pinned in `packages/lang-2610/upstream.json` (`nfDocs`, with the wheel's SHA-256). Its requirements, with every transitive package, are in `tools/oracle/nf-docs-requirements.txt` with `--hash` lines for every file of each release (from `uv pip compile --universal --python-version 3.12 --generate-hashes`; each hash was checked by downloading the file). They are installed with `pip install --require-hashes`.
- Build-time hosts: `pypi.org` and `files.pythonhosted.org` (ADR 0017's rule, not the app's ADR 0002 list). The language server jar comes from `github.com`, already used by the catalogue (ADR 0019).
- CI (`.github/workflows/ci.yml`, `oracle` job): `actions/setup-python` pinned by commit SHA, Python 3.12, a venv and `pip install --require-hashes`, then `pnpm oracle --nf-docs <venv>/bin/nf-docs`. Without `--nf-docs`, the docs check is skipped with a note, so a local `pnpm oracle` without Python still passes; CI always passes it.
- The docs check is a new check kind `docs` in the oracle report.

## Consequences

- Descriptions round-trip through nf-docs, and renames and deletes keep tags in step.
- Opening and applying a form that changes no description leaves a hand-written comment byte for byte; the first description edit normalises it to tag style (blank line, one line per tag).
- The `f303-configure-all` golden changes, by design: `left` is renamed, so its `@param` is renamed.
- Quirks of nf-docs the oracle reproduces are recorded in `docs/research/upstream-bugs.md`.
- F-316 must use the lang-core helpers for takes and emits (tag renames and removals, description fields). Until then workflows have no tag editing.
- A new Python-based CI step; no runtime dependency in the shipped app, no change to a stored format (the doc comment is plain Nextflow).

## Alternatives

- **Keep `docTags` verbatim and add only description fields:** renames would still leave stale tags, which LA-52 rules out.
- **Rewrite in the comment's existing style:** two printers to maintain, and nf-docs reads the tag style fully.
- **Import the lang-core parser in the oracle tool:** needs a dependency-cruiser rule change; an independent copy also makes the oracle a real second reader.
- **A new CI job:** repeats the Java, Node and Nextflow setup; the `oracle` job already has them.
- **Pin only the nf-docs wheel (`--no-deps`):** it imports rich-click, httpx, jinja2 and others at start, so the run would fail without them.
- **Pin hashes for the CI platform only:** smaller file, but breaks a local install on another platform for no gain.
