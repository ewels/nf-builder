# nf-docs recording

`nf-docs-0.4.0.json` is what nf-docs 0.4.0 makes of `project/` (F-726). `on-site.test.ts` checks `docsView`'s
"on the site" marks for process inputs and outputs against it. The project is also the oracle case `f726-docs-project`.

Made from the repository root with the Nextflow language server jar pinned in `packages/lang-2610/upstream.json`
(`languageServer`):

```bash
uvx nf-docs@0.4.0 generate packages/engine/test/docs-view/project --format json --no-cache \
  -o packages/engine/test/docs-view/nf-docs-0.4.0.json --language-server <jar>
pnpm format
```
