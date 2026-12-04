Plan for F-606: docs publishing (ADR 0095). Built on top of F-602.

Context I checked: ADR 0013, 0047, 0057, 0071, 0072; FI-40..44 in `/home/user/nf-builder/docs/spec/files.md`; `/home/user/nf-builder/packages/lang-2610/upstream.json`, which already pins `nfDocs` 0.4.0 and the `languageServer` v26.10.2 jar URL and SHA-256; `scripts/gen-templates.ts`; `packages/engine/src/templates.ts`; `apps/web/src/workspace/workspace.ts` `createProject`, which receives `publishDocs` and ignores it; the oracle docs check; `ci.yml`; `pages.yml`.

**Checked by running it.** I copied the hello-world template into the scratchpad, made it a git repo, and ran `uvx nf-docs@0.4.0 generate . --format html --output _site --language-server <pinned jar>` with Java on the PATH. It wrote `_site/index.html` (89 KB) and read the 2020-12 `$defs` schema ("Parsed schema with 1 input parameters"). So the FI-41 command works as written, and step 2 can be run inside CI without a second repo.

## 1. Files

**Pack content (hand-edited).** New tree `/home/user/nf-builder/packages/lang-2610/docs-publishing/`:
- `files/docs/usage.md` and `files/docs/output.md`: the stubs.
- `files/.github/workflows/docs.yml`, which has:
  - triggers `push` and `workflow_dispatch`;
  - workflow permissions `contents: read`, `pages: write`, `id-token: write`;
  - `concurrency: pages`;
  - a `build` job with `if: github.ref_name == github.event.repository.default_branch`, whose steps are:
    1. checkout (same SHA as ci.yml);
    2. setup-java, temurin 17 (same SHA as ci.yml);
    3. `astral-sh/setup-uv`, pinned by SHA;
    4. a `run` step that curls the jar from `languageServer.url` into `$RUNNER_TEMP` and checks it with `echo "<sha256>  $RUNNER_TEMP/language-server-all.jar" | sha256sum -c -`;
    5. a `run` step: `uvx nf-docs@0.4.0 generate . --format html --output _site --language-server "$RUNNER_TEMP/language-server-all.jar"`;
    6. `actions/upload-pages-artifact` with `path: _site`.
  - a `deploy` job with `needs: build`, `environment: github-pages` and `actions/deploy-pages`, at the SHAs `pages.yml` uses.
  - No `${{ }}` expressions inside `run:` steps (the emulator needs this).
- `readme.md`: the section appended to README.md. It contains the FI-42 line "One-time setup: in the repository's Settings → Pages, set Source to GitHub Actions."

**`packages/lang-core/src/templates.ts`**
```ts
export interface DocsPublishing {
  /** docs/output.md, docs/usage.md, .github/workflows/docs.yml, sorted by path (FI-40). */
  readonly files: readonly TemplateFile[];
  /** Markdown appended to README.md; holds the Settings → Pages line (FI-42). */
  readonly readme: string;
}
export interface TemplateSet { /* existing */ readonly docsPublishing: DocsPublishing }
```

**`packages/lang-core/src/docs-publishing.ts`** (new, pure; scripts import it under Node)
```ts
export const README_PATH = "README.md";
/** The line of `docs.readme` that contains "Settings → Pages"; a README that already holds it is left alone. */
export function pagesSetupLine(docs: DocsPublishing): string;
export interface DocsPublishingPlan {
  readonly creates: readonly TemplateFile[];   // missing docs files, plus README.md when absent
  readonly readme: TemplateFile | null;        // README.md with the section appended (a blank line first)
  readonly kept: readonly string[];            // docs paths that already exist, left as they are
}
export function planDocsPublishing(read: (path: string) => string | undefined, docs: DocsPublishing): DocsPublishingPlan;
export function withDocsPublishing(files: readonly TemplateFile[], docs: DocsPublishing): TemplateFile[]; // sorted
```
Export both from `lang-core/src/index.ts`.

**`packages/lang-core/src/edit.ts`**: add `export interface AddDocsPublishing { readonly kind: "addDocsPublishing" }` to the `EditCommand` union. F-602 adds `UpdateSchema` here too, so expect a trivial rebase conflict.

**`scripts/gen-templates.ts`**
- `readTemplateTree(dir, options?: { dotDirs?: readonly string[] })`: only `.github` is allowed, and only for the docs-publishing tree.
- `templatesJson(yamlText, file, read, docs: DocsPublishing)` writes `docsPublishing` after `templates`.
- `templatePaths` gains `docs: string`.
- Regenerate `packages/lang-2610/templates.json`. It is generated, so never edit it by hand.

**`packages/engine/src/templates.ts`**
- `templateFiles(version, id, packs?, options?: { publishDocs?: boolean })`.
- `docsPublishingFor(version, packs?): Promise<DocsPublishing>`.
- F-602's branch touches this file too (4 lines).

**`packages/engine/src/edit/commands/add-docs-publishing.ts`** (new)
- `addDocsPublishing(state: EditState, command: AddDocsPublishing): TextPatch[]`.
- `EditState` gains `readonly docsPublishing?: DocsPublishing`. The service loads it (`docsPublishingFor`) before it applies this command kind.
- An empty plan is refused with "Docs publishing is already set up."
- Dispatch it in `edit/apply.ts`.

**Engine API** (`service/types.ts`, `service.ts`, `apps/web/src/engine/engine-client.ts`)
- `docsPublishingPreview(): Promise<{ revision: number; creates: readonly string[]; readme: boolean; kept: readonly string[] } | EngineRefusal>`. It returns paths only, no file text (AR-30).

**`apps/web/src/workspace/workspace.ts` `createProject`**
- With `publishDocs === true` and a template, pass `{ publishDocs: true }` to `templateFiles`. This covers Start blank (`BLANK_TEMPLATE`) too.
- Throw "Publish docs can't be combined with an import." when `import` is set and `publishDocs === true`.
- Update the `NewProject.publishDocs` comment in `workspace/types.ts`.

**Web UI**
- `apps/web/src/project/add-docs-dialog.tsx` (new): `export function AddDocsDialog(p: { preview: () => Promise<DocsPreview>; onAdd: () => Promise<void>; onClose: () => void }): JSX.Element`. A native `<dialog>` that lists the files it will add, the README change and the files it keeps.
- `project-switcher.tsx`: new prop `onAddDocs: () => void` and an "Add docs publishing…" button. Hidden in read-only and with no open project.
- `project-store.ts`: dialog kind `"add-docs"` and action `addDocsPublishing(): Promise<void>`. It applies the command through the same send/apply path other edit commands use, as one undo step labelled "Add docs publishing".
- `project-controls.tsx`: renders the dialog.

**`scripts/docs-workflow.ts`** (new) and a root script `"docs:workflow": "node scripts/docs-workflow.ts"`
```ts
export interface WorkflowStep { readonly name?: string; readonly uses?: string; readonly run?: string; readonly with?: Readonly<Record<string, string>> }
/** Template files plus docs publishing, exactly as createProject writes them (withDocsPublishing). */
export function templateProject(version: string, templateId: string, repoRoot?: string): TemplateFile[];
/** Writes the tree, then git init and commit: the "test repo". */
export function writeTestRepo(dir: string, files: readonly TemplateFile[]): void;
export function buildSteps(workflowYaml: string): WorkflowStep[];   // jobs.build.steps
/** Runs `run:` steps in order (bash -eo pipefail, cwd dir, GITHUB_WORKSPACE and RUNNER_TEMP set). `uses:` steps:
 *  checkout is a no-op; setup-java and setup-uv must already be provided by the job (checks `java -version` is 17, `uvx` is on the PATH);
 *  upload-pages-artifact stops the run and returns its `path`; any other action is refused. */
export function runDocsWorkflow(opts: { dir: string; env?: NodeJS.ProcessEnv; spawn?: typeof spawnSync }): { status: 0 | 1; site: string | null; message: string };
```
- CLI: `pnpm docs:workflow --template <id> [--version 26.10] [--dir <dir>]`. It writes `site=<abs path>` to `$GITHUB_OUTPUT` when that variable is set.
- Add a row to the AGENTS.md Commands table (`test/agents-md.test.ts` enforces it). F-602 also adds a row, so expect a trivial conflict.

**`.github/workflows/ci.yml`** (decide and record): new job `docs-workflow`.
- Matrix `template: [blank, hello-world, samplesheet-multiqc]`.
- Steps:
  1. checkout and setup;
  2. setup-java and setup-uv, identical to `docs.yml`'s steps;
  3. `pnpm docs:workflow --template ${{ matrix.template }} --dir .cache/docs-workflow/${{ matrix.template }}` (id `prep`);
  4. `actions/upload-pages-artifact@<docs.yml's SHA>` with `path: ${{ steps.prep.outputs.site }}` and `name: docs-site-${{ matrix.template }}`;
  5. `actions/download-artifact@<ci SHA>` for that name;
  6. `tar -tf <dir>/artifact.tar | grep -qx './index.html'`.
- The deploy job isn't run.

**`tools/oracle/cases/cases.yaml`**: add `docs: { expect: ok, known: [...] }` to `template-hello-world` and `template-samplesheet-multiqc`. All three template processes use an unnamed multi-word `@return`, so expect known bug 29 labels such as `"SAY_HELLO output The"`. Record whatever the oracle actually reports.

**Other files**
- `scripts/non-fetched-urls.ts`: add the narrowest entries if `check:hosts` flags the new URLs in the templates chunk (jar URL, nf-docs link).
- `renovate.json`: in the "GitHub Actions" group description, note "then run `pnpm gen:templates 26.10`".
- Docs, written by the main session: ADR 0095 and `docs/adr/README.md`; FI-41 and FI-43 spec wording (see open points); a `docs/licences.md` line saying the docs-publishing text is MIT-0, like the templates.

## 2. Tests (write first)

**Unit**
- `packages/lang-2610/test/docs-publishing.test.ts`:
  - "F-606 FI-41: docs.yml runs on push and workflow_dispatch, builds only on the default branch, with contents: read, pages: write, id-token: write"
  - "F-606 FI-41: build steps in order: checkout, setup-java temurin 17, setup-uv, jar download with sha256sum -c, uvx nf-docs@<pin> generate . --format html --output _site --language-server <jar>, upload-pages-artifact path _site; deploy needs build, environment github-pages, deploy-pages"
  - "F-606 FI-44: the nf-docs version, jar URL and SHA-256 equal upstream.json nfDocs and languageServer"
  - "F-606 FI-44: every uses: is pinned to a 40-hex commit with a # vX comment; an action also used in .github/workflows/ has the same commit there"
  - "F-606 FI-41: no run step contains ${{"
  - "F-606 FI-42: the README section has the Settings → Pages / GitHub Actions line"
- `test/gen-templates.test.ts`:
  - "F-606 FI-40: gen:templates bundles docsPublishing (three files sorted, readme) after the templates"
  - "F-606: a dot directory other than .github is refused"
  - The existing `--check` test covers whether the bundle is up to date.
- `packages/lang-core/test/docs-publishing.test.ts`:
  - "F-606 FI-40 FI-42: withDocsPublishing on a template adds the three files and appends the section after a blank line"
  - "F-606 FI-43: plan never overwrites an existing docs file (kept); leaves a README that has the setup line; creates README.md when absent"
  - "F-606: planning again after applying adds nothing"
- `packages/engine/test/templates.test.ts`: "F-606 FI-40: templateFiles with publishDocs adds the docs files and README line, for @blank too; without it the files are the template's"
- `packages/engine/test/edit/add-docs-publishing.test.ts`:
  - "F-606 FI-43: addDocsPublishing creates the missing files and edits README in one undo step; undo restores the project"
  - "refused when already set up"
  - "preview lists creates, readme and kept"
- `apps/web/test/workspace.test.ts`:
  - "F-606 FI-40: createProject with publishDocs writes docs/usage.md, docs/output.md, .github/workflows/docs.yml"
  - "without publishDocs it writes none"
  - "F-606 FI-43: an import with publishDocs true is refused; an import never gets docs files"
- `apps/web/test/project-switcher.test.tsx`: "F-606 FI-43: Add docs publishing… shows for an open project and not in read-only"
- `apps/web/test/add-docs-dialog.test.tsx`: "F-606 FI-43: lists the files to add and kept; Add calls onAdd; Cancel adds nothing"
- `test/docs-workflow.test.ts`:
  - "F-606 step 2: templateProject equals withDocsPublishing(template)"
  - "writeTestRepo makes a git repo with one commit"
  - "runs run steps in order with GITHUB_WORKSPACE/RUNNER_TEMP (stub spawn)"
  - "a failing run step fails"
  - "refuses an unknown uses:"
  - "stops at upload-pages-artifact and writes site= to GITHUB_OUTPUT"
- `test/workflows.test.ts`:
  - "F-606 step 2: docs-workflow job matrix equals templates.yaml ids; its setup-java and setup-uv steps deep-equal docs.yml's; it runs pnpm docs:workflow, uploads with upload-pages-artifact at docs.yml's commit and checks ./index.html in the downloaded artifact"

**Oracle**: cases `template-hello-world` and `template-samplesheet-multiqc` with `docs: {expect: ok}` (CI job `oracle`). This is the "CI docs oracle on templates" part of the description.

**End-to-end**, new file `e2e/docs-publishing.spec.ts`:
- "F-606 step 1: from a template with Publish docs on, Files shows docs/usage.md, docs/output.md and .github/workflows/docs.yml, and README.md has the Settings → Pages line"
- "F-606 step 1: with Publish docs off, none of them"
- "F-606 step 3: a zip import of the hello-world tree has no docs files; Add docs publishing… adds the three files and the README line; undo removes them"

Step 2 is shown by the CI `docs-workflow` job and `workflows.test.ts`. There's no e2e test for it.

## 3. Tasks (one builder run each)

1. **Pack content and bundle.** Write the docs-publishing tree; add `DocsPublishing` and `TemplateSet.docsPublishing`; extend `gen-templates`; regenerate. The setup-uv SHA must be confirmed first (open point 10).
   Proof: `pnpm gen:templates 26.10 && pnpm vitest run test/gen-templates.test.ts && pnpm --filter @nf-builder/lang-2610 test -- docs-publishing && pnpm check`
2. **lang-core planner.**
   Proof: `pnpm --filter @nf-builder/lang-core test -- docs-publishing && pnpm check`
3. **New projects.** `templateFiles` option, `docsPublishingFor`, and the `createProject` wiring and guard.
   Proof: `pnpm --filter @nf-builder/engine test -- templates && pnpm --filter @nf-builder/web test -- workspace && pnpm check`
4. **Engine command and preview.** `addDocsPublishing` command, `docsPublishingPreview`, client.
   Proof: `pnpm --filter @nf-builder/engine test -- add-docs-publishing && pnpm check`
5. **UI.** Switcher item, dialog, store action.
   Proof: `pnpm --filter @nf-builder/web test -- project-switcher add-docs-dialog && pnpm check`
6. **End-to-end spec.**
   Proof: `pnpm test:e2e -- --grep F-606`
7. **`scripts/docs-workflow.ts`**, the root script and the AGENTS.md row.
   Proof: `pnpm vitest run test/docs-workflow.test.ts test/agents-md.test.ts && pnpm docs:workflow --template hello-world --dir .cache/docs-workflow/hello-world && test -f .cache/docs-workflow/hello-world/_site/index.html` (local run needs Java 17+ and uv; both are present in the sandbox).
8. **ci.yml `docs-workflow` job, plus the renovate note.**
   Proof: `pnpm vitest run test/workflows.test.ts && pnpm check`, then the PR's CI job.
9. **Oracle docs on templates.**
   Proof: `pnpm oracle --case template-hello-world --case template-samplesheet-multiqc --nf-docs <venv>/bin/nf-docs` (venv per AGENTS.md).
10. **Host scan.**
    Proof: `pnpm build && pnpm check:hosts`
11. **Docs (main session).** ADR 0095, spec FI-41 and FI-43, licences, features.json notes, progress.md.
    Proof: `pnpm check`

## 4. Open points (each with a recommendation)

1. **Where the pinned docs.yml lives.** Recommend a real file in a pack tree, bundled into `templates.json` by `gen:templates`, with no placeholders (ADR 0047). Tests keep it in step with `upstream.json` and the repo's action SHAs. Renovate's github-actions manager probably also picks up `packages/lang-2610/docs-publishing/files/.github/workflows/docs.yml`, because its default file pattern matches any `/.github/workflows/` path; confirm before relying on it. `TemplateSet` gains a member: that is a lang-core interface change, but neither a stored nor an exported format (ADR 0047 calls templates.json a build input).
2. **"Default branch" trigger.** Recommend `on: push` plus the build job's `if: github.ref_name == github.event.repository.default_branch`, rather than `branches: [main]`. It's correct for `master` repos too; pushes to other branches show as skipped runs. Spell this out in FI-41.
3. **Installing Nextflow in docs.yml.** Recommend not to, and keep FI-41 as written. Without Nextflow, nf-docs warns "Config parsing will be skipped". With the pinned Nextflow I saw 0 config params and the same page title, so the step adds a download for nothing visible.
4. **Site title.** With no `manifest.name`, nf-docs titles the site with the schema's `title`, so every template site is titled "Pipeline parameters". Recommend leaving it for v0.1 and recording it in ADR 0095. Template schema titles are F-203/F-601 territory, not this feature.
5. **Floating transitive dependencies.** `uvx nf-docs@0.4.0` pins only nf-docs, so its dependencies float. Recommend keeping FI-41's command and recording the limit. The alternative is uv's `--exclude-newer`, a date pin, which would be a spec change.
6. **Placement and availability of Add docs publishing.** The spec doesn't say where it goes. Recommend the project switcher menu, for any open project (imported or not, so a project created with the box off can add it later), hidden in read-only. FI-43 says only "imported projects", so extend the wording.
7. **Existing files.** Recommend never overwriting: write only missing files, report the kept ones, append the README section only when the setup line is absent, and create `README.md` (section only) when there is none. FI-42 says "the generated README", which doesn't cover imports.
8. **Undo.** Recommend a new `AddDocsPublishing` edit command, applied as one undo step. `writeFiles` would clear history. The command carries no text; the worker loads the pack data.
9. **The step 2 CI job.** Recommend a new gating job, `docs-workflow`, over all three templates. It runs `docs.yml`'s `run:` steps verbatim in a local git repo, provisions the `uses:` steps with identical pinned steps (enforced by test), uploads a real Pages artifact under a non-default name, and checks `./index.html` in it.
   - No maintainer secret or second repository is needed.
   - Only the `deploy` job is untested, because it needs Pages enabled on a real repo. That's a maintainer setting, and step 2 doesn't ask for a deploy.
   - Hosts: `pypi.org`, `files.pythonhosted.org` and `github.com`, as already recorded by ADR 0017/0072.
   - New third-party action: `astral-sh/setup-uv`. This is a workflow edit to decide and record.
   - Have a researcher confirm that upload-pages-artifact tar members are named `./index.html` and that its `name` input exists in the pinned v5.
10. **setup-uv pin.** `git ls-remote` shows `refs/tags/v10.4.2` = `36300bab3f61b84e19f32b6bd26b7897f3c7e951` (a lightweight tag). Recommend a researcher confirm it's the release commit before task 1.
11. **`publishDocs: true` with an import.** Recommend throwing in the worker rather than ignoring it silently; the UI already sends `false`.
12. **Docs oracle on templates.** Recommend adding `docs: {expect: ok}` with `known` entries for bug 29, rather than editing the templates' `@return`. Editing them would touch F-203 baselines and goldens.
13. **Stub content.** nf-docs 0.4.0 doesn't publish `docs/usage.md` or `docs/output.md` (ewels/nf-docs#19, see `docs/research/2026-11-21-nf-docs.md`). Recommend the stubs carry nf-core-style headings and say they're read on GitHub; record the limit in ADR 0095.
14. **Metro map.** Leave it to F-607, which is M6 and not deferred. `docs.yml` needs nothing extra for it now.

**Interaction with F-602:**
- nf-docs reads `nextflow_schema.json` for parameters, and I saw it parse the hello-world 2020-12 `$defs` schema. So schemas F-602's builder writes feed the published site directly, and F-602 needs no extra format work.
- If the branch writes a schema without any `title`, the site title falls back further (see open point 4).
- Merge overlap with F-602: the `EditCommand` union, the AGENTS.md Commands table, `packages/engine/src/templates.ts` and `ci.yml` all change in both. Rebase after F-602 merges.

## Upstream observations (nf-docs 0.4.0, unnumbered)

Reproduce each with hello-world from `packages/lang-2610/templates/` in a git repo, running `uvx nf-docs@0.4.0 generate . --format html --output _site --language-server <v26.10.2 jar>`.
- **Page title.** With no `manifest.name`, the HTML `<title>` is the schema's `title` ("Pipeline parameters"), and passing the pinned Nextflow via `--nextflow-path` doesn't change it. It's more a doc gap than a bug, since `--title` is the documented override.
- **Tailwind from a CDN.** The generated `index.html` loads `https://cdn.tailwindcss.com` at runtime, so the published site depends on a third-party CDN that Tailwind doesn't recommend for production.
- **Cache location.** "Using cached extraction results" is reused across runs from a cache outside the pipeline directory; only `--no-cache` forces a fresh read. That's harmless on fresh runners but surprising locally.

None of these is confirmed as a bug yet. The main session should check each against the nf-docs docs before recording it in `docs/research/upstream-bugs.md`.

## 5. Decisions (main session, 2026-12-04)

- Open points 1 to 14: every recommendation accepted; recorded in ADR 0095 (Accepted (agent)).
- Points 9 and 10: a researcher confirms the setup-uv release commit, the upload-pages-artifact tar member naming and its `name` input before task 1/8.
- nf-docs observations: not recorded as upstream bugs unless confirmed; the CDN one is noted in ADR 0095.
- Build after F-602 merges, on a fresh worktree from main.
- Research (2026-12-04): `astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2` (latest). `actions/upload-pages-artifact@fc324d3547104276b827a68afc52ff2a11cc49c9 # v5.0.0` has a `name` input (default `github-pages`); tar members are `./` and `./index.html`; the artifact holds one `artifact.tar`. `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2` can download by name in the same job and extracts `X/artifact.tar`. Renovate's github-actions manager matches the nested `docs-publishing/files/.github/workflows/docs.yml`.
