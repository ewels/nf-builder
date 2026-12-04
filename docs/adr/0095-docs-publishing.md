# 0095. Ship docs publishing as a pinned pack tree, add it to any project as one command, and test the workflow in CI

- Status: Accepted (agent)
- Date: 2026-12-04

## Context

F-606 (FI-40 to FI-44, ADR 0013) gives new projects a GitHub Pages docs site built by nf-docs, and lets other projects add it later. ADR 0047 bundles project templates into `templates.json` at build time; `upstream.json` already pins nf-docs 0.4.0 and the language server jar (ADR 0072). The feature's second step asks CI to run the generated `docs.yml` on a template and find `index.html` in the Pages artifact. Plan: `docs/plan/handoff/plan-F-606.md` (deleted on merge).

## Decision

- **Pack tree.** `packages/lang-2610/docs-publishing/` holds `files/docs/usage.md`, `files/docs/output.md`, `files/.github/workflows/docs.yml` and `readme.md` (the section appended to README.md, with the FI-42 line). `pnpm gen:templates` bundles it into `templates.json` as `TemplateSet.docsPublishing` (a lang-core interface change; `templates.json` stays a build input, not a stored or exported format). The files are real, with no placeholders; unit tests keep the nf-docs version, jar URL and SHA-256 equal to `upstream.json`, and every `uses:` pinned to a commit with a `# vX` comment, at the same commit as the repository's own workflows where they share an action (FI-44).
- **docs.yml.** Triggers `push` and `workflow_dispatch`; the `build` job runs only when `github.ref_name == github.event.repository.default_branch`, which also suits `master` repositories (other branches show a skipped run). Top-level permissions `contents: read`; per job, `build` has `contents: read` and `deploy` has `pages: write` and `id-token: write`. `concurrency: pages` sits on the `deploy` job only, so pushes to other branches never queue behind or cancel a default-branch run. Steps as FI-41, with the jar checked by `sha256sum -c`, and no `${{ }}` inside `run:` steps. No Nextflow install: nf-docs only skips config parsing without it, and nothing visible changed with it.
- **New third-party action.** `astral-sh/setup-uv` v10.4.2 (`36300bab3f61b84e19f32b6bd26b7897f3c7e951`) is used in the generated `docs.yml` and in this repository's CI. Renovate's github-actions manager matches the nested `docs.yml` path; its "GitHub Actions" group notes that `pnpm gen:templates 26.10` must be run after such a bump, which the `--check` test enforces.
- **New projects.** With Publish docs on (default), `templateFiles` adds the three files and the README section, for `@blank` too. An import that asks for `publishDocs` is refused in the worker; the UI already sends `false`.
- **Add docs publishing.** A new edit command `addDocsPublishing` (AR-21, amends ADR 0043's command list) for any open project, imported or not, from the project switcher menu, hidden in read-only. A dialog lists the files it adds, the README change and the files it keeps. It never overwrites: only missing files are written, the README section is appended only when the setup line is absent, and `README.md` is created when there is none. One undo step; refused when nothing is missing.
- **CI job `docs-workflow`** (a workflow edit): a matrix over the three templates writes each template plus docs publishing into a fresh git repository (`pnpm docs:workflow`), runs `docs.yml`'s `run:` steps verbatim, provisions its `uses:` steps with identical pinned steps (a test deep-compares them), uploads the site with `upload-pages-artifact` under a per-template name; a second job, `docs-workflow-artifact` (`needs: docs-workflow`), downloads it and checks the tar holds `./index.html` (an artifact is not downloadable in the job that uploads it). Only `deploy` is untested; it needs Pages enabled on a real repository. Hosts are those ADRs 0017 and 0072 already record.
- **Oracle.** `template-hello-world` and `template-samplesheet-multiqc` gain `docs: {expect: ok}` with `known` entries for upstream bugs 29 and 48 rather than rewording the templates' doc comments (which would touch F-203 goldens).
- **Licence.** The docs-publishing text is MIT-0, like the templates (`docs/licences.md`).

## Consequences

- A new project can publish its docs with one setting change on GitHub; any other project can add the same files without losing its own.
- Limits recorded for v0.1:
  - `uvx nf-docs@0.4.0` pins only nf-docs; its Python dependencies float. A `--exclude-newer` date pin would be a spec change.
  - nf-docs 0.4.0 does not publish `docs/usage.md` or `docs/output.md` (ewels/nf-docs#19); the stubs say they are read on GitHub.
  - With no `manifest.name`, nf-docs titles the site with the schema's `title` ("Pipeline parameters" for the templates).
  - The generated page loads Tailwind from `cdn.tailwindcss.com` at view time; that is the published site's dependency, not the app's.
  - nf-docs drops record components typed `Path?` and `Bag<Path>` inputs (upstream bug 48), so those inputs have no entry on the site.
- Checked by `e2e/docs-publishing.spec.ts`, unit tests in lang-2610, lang-core, engine and web, `test/docs-workflow.test.ts`, `test/workflows.test.ts`, the `docs-workflow` CI job and the oracle docs checks.

## Alternatives

- `on: push: branches: [main]`: wrong for repositories whose default branch is not `main`.
- Generating `docs.yml` from code with placeholders: harder to read and to review than a real file checked by tests.
- A CI job that pushes to a second repository and deploys: needs a maintainer token and repository; the step asks for the artifact, not a deploy.
- Overwriting existing docs files on Add docs publishing: could discard the user's text.
- `writeFiles` for Add docs publishing: clears undo history.
