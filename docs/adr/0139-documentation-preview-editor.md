# 0139. Edit the documentation in a preview of the site

- Status: Accepted (agent)
- Date: 2026-12-23

## Context

The Docs site page listed four files and the GitHub Pages step (ADR 0132 point 7). The maintainer found that not useful, and asked for a preview of the documentation, once publishing is set up, that is also a rich-text editor: edit the rendered text, and the right place in the code changes.

nf-docs 0.4.0 builds the site from the README, `nextflow_schema.json` and doc comments (ADRs 0013, 0072, 0095). It needs Java and Python, so it can't run in the browser. Its source and its output for three test projects were read on 2026-12-23. The site leaves out some text that a pipeline documents: workflow takes and emits, group descriptions, function tags, some process inputs and outputs, `docs/usage.md` and `docs/output.md`.

## Decision

1. **When `.github/workflows/docs.yml` exists, the page is the preview.** Without it, the page is unchanged.
2. **The rendered text is the editor.** There is no edit mode. Empty descriptions show a placeholder to click.
3. **The preview copies nf-docs 0.4.0's structure in the app's own style.** Text the site leaves out is shown and marked, never hidden.
4. **`docsView()` gives the descriptions and where each one is written.** Whole files (README, usage, output) are read by the editor that shows them, as the Code view does (amends AR-30).
5. **One new command, `EditDocs`**, writes one description in the schema or a doc comment. Whole files use `ReplaceFileText`.
6. **ProseMirror is used directly**, in a lazy chunk, with `marked` as the only Markdown parser.
7. **The Markdown source is kept.** Only the blocks that changed are printed; every other block keeps its bytes. What the editor can't represent (HTML, alerts, task lists, images and so on) stays as raw text and is edited in code. A printed block is used only if it reads back as the same content, with the same bare URLs and email addresses as links. If no printed form can keep such a link, the text is kept and the link is lost.
8. **Ctrl+Z in a field undoes in that field.** The header's Undo undoes the project, one step per burst of typing.
9. **A doc comment is rewritten under ADR 0072's rules**, so editing one description writes the whole comment in tag style. The exception is a comment with text those rules can't place, such as a plain line under `Inputs:` or a second tag for one name: only the edited entry's lines change, in this page and in the Configure form (amends ADR 0072). If that can't be done safely, the field is read-only or the edit is refused, with the reason. No edit drops text the user didn't touch. One case stays as ADR 0072 has it: renaming an input or output to a name that a leftover tag already uses replaces that tag.
10. **Tab leaves an editor**, inside a list too, so the keyboard is never trapped. Ctrl+] and Ctrl+[ change a list item's level.
11. **Split shows where an edit lands** (maintainer request). The code beside the preview follows the field in use and highlights the place it writes. The page has one view mode, Preview or Split; there is no Code mode, as the page has no single file. Source links open Split on the page instead of leaving it. The page bar names the file shown, and long lines wrap in this code pane only.
12. **A field and the code can hold unsent changes to one file.** Each merges what the other wrote when the changes don't touch. When they do, the unsent text wins, and undo has the other.

Supersedes in part ADR 0132 point 7: the file list and the Pages step are now under Publishing. Extends ADRs 0043, 0048, 0059, 0072 and 0095.

## Consequences

- Nine new runtime packages, all MIT: `prosemirror-model`, `-state`, `-view`, `-transform`, `-commands`, `-keymap`, `-history`, `-inputrules` and `-schema-list`. They load with the page, so the initial bundle grows by under 1 kB; the lazy chunk is about 85 kB gzipped.
- The preview follows nf-docs 0.4.0. When its pin moves, a recorded nf-docs result in the engine's tests shows what changed.
- An `Inputs:` list in a doc comment becomes `@param` tags on the first edit, unless the comment has text that can't be placed.

## Alternatives

- TipTap or Milkdown: layers over ProseMirror that print the whole document again, so a one-word edit would reformat a README.
- prosemirror-markdown: brings a second Markdown parser and also prints everything again.
- Only a preview beside its source, with no editing in the preview: not what was asked for.
- Running nf-docs in the browser: it needs Java and Python.
