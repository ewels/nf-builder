# Plan: F-726, Docs site page as a preview you can edit

Seven tasks, run in order, with one builder run and one commit each. Nothing in the repo was changed while planning.

## 0. What I checked, and where it changes the brief

**How I checked**
- I ran nf-docs 0.4.0 offline on three small test projects (JSON, plus HTML for one) and read its source.
- I wrote a working prototype of the source-preserving Markdown model with marked 18.2.1 and prosemirror-model 1.26.0.
- I did not run `pnpm check`, build the app or measure the ProseMirror chunk.

**Prototype results.** It is at `/tmp/claude-0/s/326324041599/scratchpad/plan726/md.mjs` (about 460 lines of plain JS), with `corpus.mjs` and `fuzz.mjs` beside it. Copy `md.mjs` somewhere the task 3 builder can read before the scratchpad goes. The rules in task 3 stand without it.

| Check | Result |
|---|---|
| Parse then print without an edit, on 887 real Markdown files (41,375 blocks) | 0 differences |
| 9,802 single-block edits: bytes outside the edited block | 0 changed |
| The same edits: the printed file reads back as the edited document | all but 1 (a long nested list in `docs/plan/handoff/plan-F-716.md`, cause not found) |
| Generated documents, print then parse | 4,000 of 4,000, with the two marked quirks in task 3 kept out of the generator |
| Generated LF, CRLF and CR texts, parse then print | 20,000 of 20,000 |

**Where the code or nf-docs differs from the brief**

1. **`docsView()` can't hold file texts** (AR-30). It carries descriptions and targets. The README, Usage and Output editors read their own file with `readFile(path)` while mounted, as the code editor does, and save with the existing `replaceFileText`. The new command `editDocs` covers schema and doc-comment fields only.
2. **More is missing from the site than #17 and #19:**
   - Group descriptions, function `@param` texts and function `@return` texts are never shown.
   - Blank lines and code fences in doc-comment descriptions are lost, so paragraphs run together. The lost blank lines are bug 30; the lost fences are not recorded yet.
3. **README:**
   - Everything up to and including the first `# ` line or `<h1>` is dropped.
   - The badge and blank lines straight after it are dropped too.
   - With no such heading, the whole README is dropped. An underlined (setext) heading doesn't count.
4. **Many process inputs and outputs are missing from the site's tables.** Exact rules are in task 1. A sibling `meta.yml` with inputs or outputs replaces the matching table.
5. **`createRevisionViews().send` can't be used by the editors.** It calls `flushEdits()`, so a registered flush that used it would deadlock. Editors call `canvasStore.getState().apply(command, session, { group })` directly.
6. **No separate inline-only editor.** "One line" is the same model with Enter and the block buttons off.

## 1. `features.json` entry (after F-725; the PR needs the `scope-change` label)

```json
{
  "id": "F-726",
  "milestone": "M7",
  "description": "Turn the Docs site page into a preview of the site that you edit in place.",
  "spec": ["UX-01", "UX-80", "UX-81", "UX-82", "UX-83", "UX-84", "FI-42", "FI-43", "FI-45", "FI-46", "LA-50", "LA-51", "LA-52", "AR-21", "AR-23", "AR-30", "QA-01", "QA-10", "QA-14", "QA-31", "IO-41", "ADR-0139"],
  "depends_on": ["F-720"],
  "steps": [
    "With docs.yml in the project, the page shows Overview, Parameters, Workflows, Processes and Functions as the site does, and Usage, Output and Publishing apart from them",
    "Editing a rendered description changes only that text in the README, nextflow_schema.json or the doc comment, and each region opens its source",
    "Markdown the editor can't represent stays byte for byte, and what the site leaves out is editable and marked",
    "A burst of typing in one field is one undo step, a refused text stays in the field with the reason, and an outside change shows without losing the focus",
    "The editors work with the keyboard and pass axe, imported content runs no script and makes no request, and the initial bundle doesn't grow"
  ],
  "passes": false,
  "notes": "Scope change 2026-12-23 (maintainer request: the Docs site page becomes a preview and rich-text editor; ADR 0139)."
}
```

If the validator wants fewer spec IDs, drop from the end, keeping ADR-0139.

## 2. ADR 0139: "Edit the documentation in a preview of the site"

Status `Accepted (agent)`, date 2026-12-23. List it in `docs/adr/README.md`.

**Decisions**

1. When `.github/workflows/docs.yml` exists, the page is the preview. Without it, the page is unchanged.
2. The rendered text is the editor. There is no edit mode.
3. The preview copies nf-docs 0.4.0's structure in the app's own style. What the site leaves out is shown and marked, never hidden.
4. `docsView()` gives descriptions and targets. Whole files are read by the mounted editor (amends AR-30).
5. One new command, `EditDocs`. Whole files use `ReplaceFileText`.
6. ProseMirror is used directly, in a lazy chunk, with `marked` as the only Markdown parser.
7. The Markdown source is kept: only changed blocks are printed, and anything unrepresentable stays as raw text.
8. Ctrl+Z in a field undoes in that field. The header's Undo undoes the project.
9. A doc comment is rewritten under ADR 0072's rules, so editing one description writes the whole comment in tag style.

**Supersedes in part:** ADR 0132 point 7 (the file list is now the Publishing item). **Extends:** ADRs 0043, 0048, 0059, 0072 and 0095.

**Consequences:** nine new runtime packages; a lazy chunk whose size goes in the ADR once built; the preview tracks nf-docs 0.4.0 and needs a review when its pin moves.

**Alternatives**
- TipTap and Milkdown: a layer over ProseMirror that prints whole documents.
- prosemirror-markdown: brings markdown-it as a second parser and reprints everything.
- Preview beside a Markdown source pane: not what was asked for.
- Running nf-docs in the browser: it needs Java and Python.

## 3. Spec amendments

**`docs/spec/ux.md`, new section `## Docs site page`** (use the section's existing table header):

| ID | Requirement |
|---|---|
| UX-80 | When the project has `.github/workflows/docs.yml`, the Docs site page is a preview of the published site in the app's own style. A list at its left has Overview, Parameters, Workflows, Processes and Functions, each only when the site has that section, with the declarations under their section. A second group, "In the repository, not on the site", has Usage and Output. Publishing is last and has the files, the missing ones to add, and the GitHub Pages step (ADR 0139). |
| UX-81 | The rendered text is the editor: README, parameter, workflow, process and function descriptions are edited where they are shown, with no edit mode. Empty descriptions show a placeholder. A toolbar and shortcuts format headings, bold, italic, code, links, lists, quotes and code blocks. Typing Markdown (`# `, `- `, `1. `, `> `, three backticks, `**x**`, `*x*`, `` `x` ``) formats it. Names, types, defaults and patterns are read-only. |
| UX-82 | Each region names its source as path and line, and a button opens it there. Text the site leaves out is marked "Not on the site" and stays editable. |
| UX-83 | Edits reach the project 300 ms after typing stops, on blur, on leaving the page, and before undo, redo, export and push. A burst of typing in one field is one undo step. Ctrl+Z in a field undoes in that field. A refused text stays in the field with the reason. A change from elsewhere replaces the text of a field with no unsent edit and keeps its focus. |
| UX-84 | Each editor is a named text box, the toolbar is one tab stop with arrow keys, and Tab leaves an editor. Links don't open while editing; the link popover has Open. |

**`docs/spec/files.md`, Documentation publishing:**

| ID | Requirement |
|---|---|
| FI-45 | The Docs site page writes each edit to where nf-docs reads it: `README.md`, the schema's title, descriptions and help texts, or the doc comment above the declaration (LA-50 to LA-52). Text in a registry module and text from `meta.yml` is read-only there (ADR 0139). |
| FI-46 | Editing one block of a Markdown file changes only that block's bytes. Markdown the editor can't represent (HTML, alerts, task lists, reference definitions, front matter, images, footnotes) is shown rendered where possible, kept byte for byte, and edited in code. |

**Small amendments**
- UX-01: "Docs site" is a preview once set up (UX-80).
- FI-42 and FI-43: the Pages step and the Add button are under Publishing once `docs.yml` exists.
- AR-21: add `EditDocs` (a description in the schema or a doc comment, ADR 0139).
- AR-23: `docsView`.
- AR-30: "a mounted Code view, Markdown preview or docs editor holds its own file's text, never the stores; refused docs texts are kept as drafts until the project closes".

**`docs/research/upstream-bugs.md`** (last number is 51)
- **52:** nf-docs drops code-fence lines from doc comments (extend 30 instead if it fits better).
- **53:** function `@param` and `@return` descriptions are never shown.
- **54:** typed inputs and outputs whose type isn't one plain word are left out (`List<Path>`, `Path?` outputs), and every input after a record is lost. Bug 48 covers part of this.
- Each needs a minimal reproducer run on the pinned release. The test projects in the scratchpad (`p2/`, `p3/`) are a start.

---

## Task 1. Docs, and the engine's `docsView`

**Do section 1 to 3's docs edits first.** The coordinator may write them instead.

**Create** `packages/engine/src/docs-view/{types,view,on-site}.ts`. **Change** `packages/lang-core/src/edit.ts` (type `DocsTarget` only), `packages/engine/src/service/{types,service}.ts`, `packages/engine/src/index.ts`, `apps/web/src/workspace/{workspace,types}.ts`.

```ts
// lang-core/edit.ts
export type DocsTarget =
  | { readonly kind: "schema"; readonly field: "title" | "description" }
  | { readonly kind: "group"; readonly key: string; readonly field: "title" | "description" }
  | { readonly kind: "param"; readonly group: string | null; readonly name: string;
      readonly field: "description" | "helpText" }
  | { readonly kind: "declaration"; readonly path: string;
      readonly declaration: "process" | "workflow" | "function";
      readonly name: string | null;            // null: the entry workflow
      readonly field:
        | { readonly kind: "description" }
        | { readonly kind: "param"; readonly name: string }
        | { readonly kind: "return"; readonly name: string | null } };

// docs-view/types.ts
export interface DocsField {
  readonly target: DocsTarget;
  readonly text: string;
  readonly onSite: boolean;
  /** Why it can't be edited; null when it can. */
  readonly locked: string | null;
}
export interface DocsRow {
  readonly name: string;
  readonly type: string;                       // "" when unknown
  readonly field: DocsField | null;            // null: no tag can name this row
}
export interface DocsPlace { readonly path: string; readonly line: number; readonly range: Range }
export interface DocsDeclaration {
  readonly kind: "process" | "workflow" | "function";
  readonly name: string | null;
  readonly place: DocsPlace;
  readonly registry: boolean;
  /** Another file declares the same kind and name: the site shows only one. */
  readonly duplicate: boolean;
  readonly meta: { readonly path: string; readonly description: string } | null;
  readonly description: DocsField;
  readonly inputs: readonly DocsRow[];         // inputs, takes, function params
  readonly outputs: readonly DocsRow[];        // outputs, emits, the function's return
}
export interface DocsParam {
  readonly name: string; readonly type: string; readonly default: string | null;
  readonly pattern: string | null; readonly required: boolean; readonly hidden: boolean;
  readonly place: DocsPlace;
  readonly description: DocsField; readonly helpText: DocsField;
}
export interface DocsGroup {
  readonly key: string | null;                 // null: top-level properties, "Other"
  readonly heading: string;
  readonly title: DocsField | null; readonly description: DocsField | null;
  readonly params: readonly DocsParam[];
}
export interface DocsView {
  readonly heading: string;
  readonly title: DocsField | null;            // null: no readable schema
  readonly description: DocsField | null;
  readonly readme: string | null;              // the path nf-docs reads
  readonly schema: "missing" | "unreadable" | "ok";
  readonly groups: readonly DocsGroup[];
  readonly workflows: readonly DocsDeclaration[];
  readonly processes: readonly DocsDeclaration[];
  readonly functions: readonly DocsDeclaration[];
}
export function docsView(state: EditState): DocsView;
// EngineApi and PageEngineApi
docsView(): Promise<{ readonly revision: number; readonly view: DocsView } | EngineRefusal>;
```

`Range` is the offset range `revealCode` takes. Match the existing view result shape in `service.ts` (`schemaView`) if it differs.

**Rules**
- **Heading:** the schema's `title` with a trailing " pipeline parameters" removed (any case), else `manifestName(state)`, else `"Pipeline"` (nf-docs uses the folder name, which the app doesn't have).
- **readme:** first of `README.md`, `readme.md`. If only `README.rst` exists, return null.
- **Schema:** read `SCHEMA_PATH` with `readSchema`. Other than `ok`, `groups` is empty and `title` and `description` are null.
  - "Other" (top-level properties) comes first when it has params, then `$defs` or `definitions` in **file order**, not `allOf` order. Skip a definition named `manifest`.
  - Heading: title, else key. Hidden params are listed.
  - `onSite` is false for group descriptions and true for the other schema fields.
- **Declarations:** every parsed Nextflow file in `model.paths()`. Entry workflow first (only the first one is on the site), then by name with a plain string compare. Records, enums and agents are left out. A file that doesn't parse gives nothing.
- **Rows:** from `processForm`, `legacyProcessForm`, `workflowForm` and `functionForm`.
  - Record inputs give one row per field, tuple components one row per name.
  - A row gets a field only when `docRows` (`form/doc.ts`; export it) has an entry for it, or it is an unnamed output that is the only unnamed one. Any other row has `field: null`.
  - Function params come from `parseDocComment(...).params`, and the return row from `unnamedReturn(doc, [""])`.
- **locked:** in a registry folder (`registryFoldersOf`) every field gets "This is a registry module, so its text is read-only." A name declared twice in one file gets "Two declarations here are called X, so this can only be edited in code."
- **meta:** the sibling `meta.yml` through `readModuleSpec`; null when missing or unreadable, `description` "" when it has none. With inputs in it, the declaration's input rows are not on the site; the same for outputs.
- **onSite in `on-site.ts`:** takes, emits, function params and function returns are false. Descriptions are true. Process rows follow the table below. When a type is empty or unknown, use true.

| Row | On the site |
|---|---|
| Legacy input: `tuple …`, `path '<pattern>'`, `stdin` | yes |
| Other legacy inputs (`val a`, `path c`, `each`, `env`) | no |
| Typed input whose type is one word (`Integer`, `Path`) | yes, unless it follows a record input |
| Typed input with `?` or `<…>`, or a typed `tuple(...)` | no |
| Fields of a typed record input | one-word types only |
| Named input whose type is a record, and every input after any record | no |
| Legacy output | yes |
| Typed output with a one-word type (`Path`, `Record`) | yes |
| Typed output with `?` or `<…>` | no |

**Tests** in `packages/engine/test/docs-view/view.test.ts` and `on-site.test.ts`:
- `F-726 FI-45: groups follow the file's order, with Other first and hidden params listed`
- `F-726 UX-80: the heading drops "pipeline parameters", then falls back to manifest.name`
- `F-726 UX-82: takes, emits, group descriptions and function tags are marked not on the site`
- `F-726 UX-82: process rows match nf-docs 0.4.0`, against a recorded JSON fixture `test/docs-view/nf-docs-0.4.0.json` with its `.nf` source and the command that made it in a README
- `F-726 FI-45: registry modules and doubled names are locked, with the reason`
- `F-726 FI-45: meta.yml inputs replace the process's on the site`
- `F-726 UX-80: an unreadable schema is reported and a script that doesn't parse is left out`
- Update `packages/engine/test/index.test.ts` if it lists exports.

**Verify:** `pnpm --filter @nf-builder/engine test`, then `pnpm check`.

---

## Task 2. The `editDocs` command

**Change** `lang-core/src/edit.ts`, `engine/src/edit/apply.ts`, `engine/src/history/labels.ts`, `engine/test/edit/harness.ts`. **Create** `engine/src/edit/commands/edit-docs.ts`. Check `properties.test.ts` and `test/corpus/edit.corpus.ts` for per-kind lists.

```ts
// lang-core/edit.ts: add to the EditCommand union and to EDIT_COMMAND_KINDS
export interface EditDocs { readonly kind: "editDocs"; readonly target: DocsTarget; readonly text: string }
// exported from lang-core/doc-comment.ts and used by both engine and web
/** The text as a doc comment gives it back. */
export function normaliseDocText(text: string, field: "description" | "tag"): string;
```

`normaliseDocText`: line breaks to `\n`. For `tag`, join lines with one space and trim. For `description`, trim the end of each line and drop leading and trailing blank lines. Property: `parseDocComment(printDocComment(...))` returns exactly this.

**Schema targets**
- Find the member with `readSchema`. A missing group or param refuses `not-found`; an unreadable schema refuses `does-not-parse`.
- Existing key: replace only the value. New key: insert at its place in the order `schema/write.ts` uses. Empty text: remove the key.
- Keep the file's line endings and indentation. Any text is allowed, including `*/`.

**Declaration targets**
- Refuse with `docTextProblem(text, field.kind === "description")` as `invalid`. The registry guard runs as for other commands.
- Process and workflow: read the form, copy it with the one description changed, then `nextDoc(doc, original, changed)`. This gives ADR 0072's result, kept tags included.
- Function: build a `DocContent` from the parsed comment, change the one entry, keep every other entry and `other` tag, and print with `printDocComment`.
- Replace only the comment's range and trim with `diffText`. **Never reprint the declaration.**
- No comment yet: insert it on its own lines directly above the declaration, at the declaration's indentation. `null` result: delete the comment and its line break.
- Same text as now: no patches.
- Label: "Describe FASTQC", "Describe the entry workflow", "Describe --input", "Describe Input/output options" (group) or "Describe the pipeline" (schema).

**Tests** in `engine/test/edit/edit-docs.test.ts`:
- `F-726 FI-45: a parameter's description changes only that JSON value`
- `F-726 FI-45: help text is added after description, and empty text removes the key`
- `F-726 LA-51: a process description changes only the comment, and other tags stay`
- `F-726 LA-51: the first description adds a comment above the declaration; clearing it removes the comment`
- `F-726 LA-50: takes, emits, record fields, tuple components, a lone unnamed output and function params each round trip`
- `F-726 LA-52: a legacy process works the same`
- `F-726 UX-83: "*/", a line starting with @ and "Inputs:" are refused with the reason`
- `F-726 AR-21: a target that is gone is refused as not-found, and a registry module as read-only`
- `F-726 FI-45: CRLF files keep CRLF`
- Property: for any text `docTextProblem` accepts, `docsView` after the edit returns `normaliseDocText(text)`, and every byte outside the comment is unchanged.
- Harness: add a generator branch that picks a random unlocked field from `docsView`.

**Verify:** engine and lang-core tests, `pnpm check`. If the corpus is fetched, `pnpm test:corpus edit`.

---

## Task 3. The Markdown model (no DOM, no UI)

**Dependencies in `apps/web/package.json`, exact versions:** `prosemirror-model` 1.26.0, `-state` 1.4.4, `-view` 1.45.0, `-commands` 1.7.3, `-keymap` 1.2.3, `-history` 1.5.3, `-inputrules` 1.7.0, `-schema-list` 1.6.1, `-transform` 1.13.1, and dev `fast-check` 4.11.0. Add one ProseMirror row to `docs/licences.md` (MIT, lazy docs editor chunk, minified so F-704 carries the text; includes orderedmap, w3c-keyname and rope-sequence).

**Create** `apps/web/src/rich-text/{schema,parse,print,align,normalise}.ts`. Port the prototype to typed TypeScript; don't redesign it.

```ts
export const docSchema: Schema;
export interface MarkdownSource {
  readonly text: string; readonly body: string; readonly bom: string;
  readonly eol: "\n" | "\r\n" | "\r";
  /** Reference definitions, joined: candidates are read back with them. */
  readonly defs: string;
  readonly blocks: readonly { readonly node: Node; readonly start: number; readonly end: number }[];
}
export function parseMarkdown(text: string): { readonly doc: Node; readonly source: MarkdownSource };
/** `final` ends a document that had no blocks: "\n" for a file, "" for a field. */
export function printMarkdown(doc: Node, source: MarkdownSource, final: "\n" | ""): string;
export function normaliseDoc(doc: Node): Node;
```

**Document nodes**
- Blocks: paragraph, heading 1 to 6, code block (`lang`), quote, bullet and ordered list (`tight`, `start`), table (cells hold inline content only), rule, `raw_block{raw}`.
- Inline: text, `hard_break`, `raw_inline{raw}`.
- Marks: link (`href`, `title`), strong, em, del, code.

**Parse**
- Lex the text with line breaks as `\n` and map offsets back to the original. Trailing newlines belong to the gap after a block, not to the block.
- If the tokens' `raw` don't join to the input, the whole text is one `raw_block`. Front matter at the start is a `raw_block`.
- `raw_block`: HTML, alerts (a quote starting `[!WORD]`), task lists, definitions, and anything else without a node.
- `raw_inline`: images, reference links, `<url>` autolinks, entities, and inline HTML merged from its opening tag to the matching closing tag.
- Bare URLs stay plain text with no mark. Soft line breaks become spaces.
- marked adds an extra newline to a fence whose last line is blank: drop one.

**Print**
1. If every block equals the original, return the original text.
2. Match current blocks to original ones with `node.eq`: common prefix, common suffix, then longest common subsequence. A matched block prints its original bytes.
3. An unmatched run as long as the original run in the same place is paired one to one. Paired and matched neighbours keep the original gap. Any other gap is a blank line.
4. A paired paragraph or heading whose plain print equals its raw text is patched by common prefix and suffix, so hard wraps and `_` or `*` styles stay.
5. A paired list keeps the raw text of unchanged items, its marker and its gaps. Items that moved are renumbered. A paired table rewrites only the changed cells.
6. Otherwise print plainly. Try without escapes first, then with. **A candidate is accepted only if it reads back as the same node**, parsed with `defs` appended.
7. Read the whole result back. If it differs, use blank lines around changed blocks.
8. New text uses the file's main line ending. The BOM stays.

**Cases the prototype got wrong at first; keep them**
- Two neighbouring lists of the same kind need different markers, at top level and inside an item.
- A rule as the first block prints `***`, because `---` would open front matter.
- An item starting `[x] ` or `[ ] ` is escaped, or it becomes a task.
- In a tight list, only a second paragraph gets a blank line.

**Normalise** is what "the same document" means: spaces leave the edge of a mark, spaces beside a hard break and at a block's ends go, and empty paragraphs go.

**Tests** in `apps/web/test/rich-text/`:
- `F-726 FI-46: parse then print is byte-identical`: a property over line fragments joined with LF, CRLF and CR, plus every `.md` file in `docs/` and the templates
- `F-726 FI-46: editing block i changes only block i's bytes` (property)
- `F-726 FI-46: print then parse gives the same document` (property)
- `F-726 FI-46: undoing back to the start gives the original bytes`
- One named example for each case above, plus hard wraps, `__bold__`, `1. 1. 1.` numbering, a reference link beside an edit, a table cell with `|`, and a BOM.

Keep two things out of the generators, with a comment: a link whose text contains `](`, and a lone backtick in code inside a link. marked 18.2.1 can't read either back. The builder must not weaken a property in any other way; if one fails, report the counterexample.

**Verify:** `pnpm --filter @nf-builder/web test rich-text`, `pnpm check`.

---

## Task 4. The editor component and toolbar

**Create** in `apps/web/src/rich-text/`: `editor.tsx`, `plugins.ts`, `raw-view.ts`, `toolbar.tsx`, `link-popover.tsx`, `active-editor.ts`, `rich-text.css`. Add icon shapes to `ui/action-icons.tsx`. Nothing here may be imported eagerly.

```ts
export interface RichTextProps {
  readonly label: string;                      // "Description of FASTQC"
  readonly text: string;
  readonly format: "blocks" | "line" | "plain";
  readonly hardBreaks: boolean;                // false for doc comments
  readonly final: "\n" | "";
  readonly placeholder: string;
  readonly path: string;                       // resolves links and images
  readonly describedBy?: string;
  readonly readOnly?: boolean;
  /** Characters of `text` from the start that the site leaves out. */
  readonly offSite?: number;
  readonly onChange: (text: string) => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly onEditInCode?: (range: { start: number; end: number }) => void;
}
export function RichText(props: RichTextProps): JSX.Element;
export function RichTextToolbar(): JSX.Element;
```

**Formats**
- `line`: Enter does nothing and the block buttons are disabled. A block that isn't a paragraph still shows as it is.
- `plain`: no marks and no Markdown parsing. The text is taken as typed.

**`text` changing from outside**
- Ignore it when it equals the last text given to `onChange`.
- Otherwise build a new state, map the selection across the changed part (common prefix and suffix) and keep the focus. The field's undo history starts again.

**Keys**
- Ctrl/Cmd+B, I, E (code), K (link); Ctrl+Alt+1 to 4 for headings, Ctrl+Alt+0 for a paragraph.
- Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y undo in the field.
- Shift+Enter is a hard break only when `hardBreaks`.
- Tab and Shift+Tab **always leave the editor**. Lists indent with Ctrl+] and outdent with Ctrl+[.
- Alt+F10 goes to the toolbar; Escape returns.
- In a table cell, Enter does nothing. A `filterTransaction` refuses changes to the table's shape unless the whole table goes.

**Input rules:** those in UX-81, off in code. In `line`, only the inline ones.

**Raw atoms**
- Rendered with `renderMarkdown(raw + "\n\n" + defs, { path })`, never `innerHTML` with source text.
- Selectable and deletable, not editable or draggable. A selected `raw_block` shows an "Edit in code" button that calls `onEditInCode` with its range.
- Definitions show as one muted mono line each, because they render to nothing.

**Links**
- Render as `<a class="rt-link" data-href>` with **no `href`**.
- The popover has URL, Apply, Remove and Open. Open uses `classifyLink`; a scheme it refuses can't be opened or applied.

**Paste**
- HTML goes through the ProseMirror schema's own `parseDOM` rules only. There are none for raw atoms, images or `style`, and refused link schemes lose the link.
- Plain text is parsed as Markdown, except in a code block, or in `plain` and `line`, where line breaks become spaces.
- Raw atoms copied inside the app carry a random id looked up in memory. An unknown id is dropped.

**Accessibility**
- `role="textbox"`, `aria-label`, `aria-multiline` (true only for `blocks`), `aria-readonly` and `aria-describedby`.
- Toolbar: `role="toolbar"`, "Formatting", one tab stop, arrow keys, Home and End, `aria-pressed`. It acts on the last focused editor, and `mousedown` doesn't move the focus. With no editor used yet, all buttons are disabled.

**Tests** in `apps/web/test/rich-text/editor.test.tsx` (jsdom; drive the view by dispatching transactions, as jsdom has no layout):
- `F-726 UX-81: typing "## " makes a heading, and **x** makes bold`
- `F-726 UX-81: in a one-line field Enter does nothing and block buttons are disabled`
- `F-726 UX-83: an outside change keeps the focus and moves the selection`
- `F-726 UX-84: the box has its name, Tab isn't handled, and the toolbar is one tab stop`
- `F-726 QA-31: a script, an onerror and a javascript: link in the source reach no live element`
- `F-726 QA-31: pasted HTML keeps only schema content`
- `F-726 IO-41: an image makes no request`
- `F-726 UX-84: a link has no href, and Open refuses an unsafe scheme`

**Verify:** the web tests and `pnpm check` (`design-lint` covers the CSS).

---

## Task 5. Saving: store and field editors

**Create** `apps/web/src/docs/{docs-store,use-docs-sync,field-editor,file-editor,open-source,site-readme}.ts(x)`.

```ts
// docs-store.ts, on createRevisionViews as samplesheets-store.ts does it
interface DocsState {
  readonly result: DocsView | null | "refused";
  readonly nav: DocsNav;                       // kept while the project is open
  readonly drafts: ReadonlyMap<string, { readonly text: string; readonly message: string }>;
}
export type DocsNav =
  | { readonly page: "overview" | "parameters" | "usage" | "output" | "publishing" }
  | { readonly page: "workflows" | "processes" | "functions"; readonly item: string | null };
export const targetKey: (target: DocsTarget) => string;
export function FieldEditor(props: { field: DocsField; label: string; placeholder: string }): JSX.Element;
export function FileEditor(props: { path: string; label: string; offSite?: (text: string) => number }): JSX.Element;
/** Opens the code at a range, as problems-store's `describe()` does. */
export function openSource(place: { path: string; range: { start: number; end: number } }): Promise<void>;
// site-readme.ts
/** Characters before the first line the site shows; the text's length when it shows none. */
export function readmeStart(text: string): number;
```

**Sync, for both editors**
- One `createTextSync` each. `send` is `canvasStore.getState().apply(command, session, { group })`, with `editDocs` or `replaceFileText`. **Never `views.send`.**
- Group: `docs:<key>:<n>`. `n` goes up on focus, on blur, and when 2,000 ms (`BURST_MS`) pass without typing.
- `registerFlush(() => sync.flush())`. Flush on blur and on unmount. Dispose only when the session changes.
- Draft key: `<file path>/#<field key>`. The `/` makes `forgetDrafts(path)` drop it when the file goes. Mark while the state isn't `idle`.
- **Doc-comment fields** send `normaliseDocText(text)`, and the text that comes back equal to what was sent is not an outside change.
- **A refusal** (`refused` or `failed`) shows under the field, linked by `aria-describedby`, and the text stays. It goes in `drafts`, so it is there after leaving the page. Clear it on success and on a project change.
- **An outside change** is adopted only when the field has no unsent text and the view's revision isn't older than the field's last applied one. `FileEditor` follows `lastChange.paths.includes(path)` and reads the file again.
- If the target is gone (`not-found`), say "This was removed from the project." and keep the text to copy.

**Format per field**

| Field | Format | Hard breaks |
|---|---|---|
| Schema and group title | `plain` | no |
| Param and group description, schema description | `line` if the text has no line break, else `blocks` | yes |
| Help text | `blocks` | yes |
| Declaration description | `blocks` | no |
| `@param` and `@return` texts | `line` | no |
| README, Usage, Output | `blocks` | yes |

Fix the format when the editor mounts, so typing can't switch it.

**`readmeStart`** copies nf-docs line by line on the raw text, without looking at code fences:
1. Trim each line. Skip until a line starts with `# `, or an `<h1` … `</h1>` ends (any case, may span lines).
2. Then skip lines that are blank, start with `[![`, `![` or `[!`, or contain "badge" (any case).
3. The first other line is the start. With no heading, return `text.length`.

**Tests** in `apps/web/test/docs/`:
- `F-726 UX-83: typing sends one command after 300 ms, and blur sends at once`
- `F-726 UX-83: one burst has one group; a 2 s pause or a new focus starts another`
- `F-726 UX-83: a refused text stays with its reason, also after leaving the page`
- `F-726 UX-83: a flush sends pending text and doesn't deadlock` (through `flushEdits`)
- `F-726 UX-83: an outside change is adopted when clean and not when dirty`
- `F-726 FI-45: the normalised text coming back doesn't reset the editor`
- `F-726 AR-30: the store holds no file text`
- `F-726 UX-82: readmeStart follows nf-docs` (table: badges, HTML h1, setext, no heading, `# ` inside a fence, CRLF)

**Verify:** web tests, `pnpm check`.

---

## Task 6. The page

**Change** `shell/docs-page.tsx`, `project/docs-site.tsx`, `apps/web/test/docs-page.test.tsx`. **Create** `docs/{docs-preview,docs-nav,overview,parameters,declarations,source-link}.tsx` and `docs.css`.

- **Enabled** means `summary.files` has `PAGE_PATHS.docs`. If not, the page is as today.
- When enabled: `layout="fill"`, body `lazy(() => import("../docs/docs-preview"))`, badge "Set up", or "Files missing" when the plan creates files.
- **Nav:** the list pattern of `samplesheets.css` (300 px, 220 px below 1200 px, `aria-current="true"`), in a `nav` labelled "Documentation".
  - Overview always. Parameters when the schema has params or can't be read. The rest when not empty. Declarations are listed under the section that is open; choosing one scrolls to it and focuses its heading.
  - Group "In the repository, not on the site": Usage, Output. A missing file's page says so and links to Publishing.
  - Publishing, with "N missing" when files are missing.
- **Content:** toolbar on top and not scrolling, then one section at a time, text at most about 760 px wide.
- **Many declarations:** a field is an editor when it is near the viewport or focused, and rendered text before that (`renderMarkdown`, focusable, becoming the editor on focus or click). Without `IntersectionObserver`, mount at once.

**Sections**
- **Overview:** heading (the schema title field; without a schema, plain text with a link to Config), schema description, then the README in one editor with the first `readmeStart` characters dimmed.
- **Parameters:** per group its title, description and params, each with name, type, default, pattern, "Required" and "Hidden", then description and help text. An unreadable schema shows a note with Open code.
- **Workflows, Processes, Functions:** heading, source link, description, then tables for inputs and outputs. The entry workflow is "Entry workflow".
- **Publishing:** the current `DocsSetUpView` and `DocsAddView` content. With missing files, both the Add button and the Pages step show.

**Copy**

| Where | Text |
|---|---|
| Source link | "Defined in modules/local/fastqc/main.nf:11" |
| Marker | "Not on the site", with a tooltip giving the reason |
| README without a `# ` heading | "The site leaves out this README because it has no level 1 heading (a line starting with #)." |
| README, dimmed part | "The site leaves out the title and badges." |
| Usage and Output | "nf-docs doesn't publish this page yet. It is in the repository only." |
| Group description, takes and emits, function tags | "nf-docs doesn't show this text." |
| Description with two paragraphs or a code block | "The site runs these paragraphs together." / "The site shows this code as ordinary text." |
| `meta.yml` present | "The site also shows the description in meta.yml." with a link |
| Duplicate | "Another file also defines X. The site shows only one of them." |
| Row without a field | "–" |
| Placeholders | "Describe FASTQC…", "Describe input…", "Add help text…", "Describe this group…" |

**Existing tests in `docs-page.test.tsx`:** the "Files missing" and "Set up" cases now open Publishing first. Their assertions stay. The "Not created yet" cases must pass unchanged.

**New tests** in `apps/web/test/docs/preview.test.tsx`:
- `F-726 UX-80: the list shows only what the site has, then Usage, Output and Publishing`
- `F-726 UX-80: without docs.yml the page is as before`
- `F-726 FI-43: missing files are added from Publishing`
- `F-726 UX-82: a source link opens the file at the line`
- `F-726 UX-82: text the site leaves out is marked and editable`
- `F-726 FI-45: a registry module is read-only and says why`

**Verify:** web tests, `pnpm check`, and by hand with `pnpm dev` on the samplesheet template with docs publishing added.

---

## Task 7. End to end, budgets, docs

**Create `e2e/docs-preview.spec.ts`** (Chromium only, as the other page specs). Match strings exactly against `readFile`:
- `F-726 step 1 UX-80: …` the sections, the second group and Publishing
- `F-726 step 2 FI-45: …` edit a process description, a parameter description and a README paragraph; compare each file with the expected text; the source link opens the line
- `F-726 step 3 FI-46: …` a README with HTML, an alert, a task list, an image and front matter keeps every other byte
- `F-726 step 4 UX-83: …` one header Undo takes back a burst; `*/` is refused and stays; an undo from elsewhere shows in a focused field
- `F-726 step 5 QA-10 QA-14: …` axe in light and dark on Overview, Parameters, Processes and Publishing; keyboard only: into an editor, bold, to the toolbar and out with Tab
- `F-726 step 5 QA-31 IO-41: …` hostile README: no script runs, no request, no CSP violation (`watchForCspViolations`)
- `F-726 @visual: …` `f726-overview`, `f726-parameters`, `f726-processes`, light and dark

**Existing end-to-end tests that change**

| Test | Change |
|---|---|
| `editor-pages.spec.ts` F-720 step 4 (badge, Pages text, undo) | Open Publishing before the Pages text |
| `editor-pages.spec.ts` "a docs file opens from the page…" | Open Publishing first |
| `editor-pages.spec.ts` STATES `docs` | `ready` becomes the Overview editor |
| Baselines `f720-docs-{light,dark}` | New from CI: view the `-actual.png`, then commit (ADR 0021) |
| `docs-publishing.spec.ts` step 3 | Should pass unchanged |
| "load no Monaco", `markdown.spec.ts` chunk test, `f720-docs-missing-*` | Must pass unchanged |

**Budgets and hosts:** `BASE_PATH=/nf-builder/app/ pnpm build`, then `pnpm check:budget` and `pnpm check:hosts`. Compare the initial JavaScript with `main`: it may differ by a few hundred bytes from the page switch, and no ProseMirror file may be in it. A URL literal inside ProseMirror that fails the host scan gets an entry in `scripts/non-fetched-urls.ts` with its reason. Write the lazy chunk's size in ADR 0139.

**Docs**
- `apps/docs/src/content/docs/files/documentation.md`: a section on editing in the preview, what the site leaves out, and Publishing.
- `DESIGN.md`: Components entries for the rich-text field and its toolbar.
- Add a Docs site screen to `docs/design/screens/` and run `pnpm gen:design --pdf`.
- `progress.md`, and `passes: true` once every step passes.

**Verify:** `pnpm check`, `pnpm smoke`, `pnpm test:e2e -- --grep "F-726|F-720|F-606|F-605"`, then CI.

---

## Risks

- **Markdown printing** is the hardest part. The read-back check stops most damage, but if no candidate reads back, the escaped print is used and the text can show stray brackets. I only saw this with the two marked quirks.
- **Editing a list or heading inside a list item** reprints that item on single lines, so its hard wraps go. Other items keep their bytes.
- **Large files:** an edit averaged about 4 ms in the prototype on files up to 150 kB. Printing runs once per debounce, not per key press.
- **Doc comments are rewritten whole** (ADR 0072), so an `Inputs:` list turns into `@param` tags on the first edit.
- **The preview is a copy of nf-docs 0.4.0's behaviour.** The table rules come from three test projects and the source, so unusual inputs may be marked wrongly. The recorded JSON test makes a version change visible.
- **jsdom can't test typing, selection or IME input.** Those rest on the end-to-end tests, on Chromium only.

## Open points

Nothing needs the maintainer under autonomous mode. New dependencies, the API addition and the ADR 0132 change are recorded in ADR 0139. Two choices of mine you may want to overrule:

1. **Tab leaves the editor even inside a list**, so indenting is Ctrl+]. This follows your accessibility point, but people used to other editors may expect Tab to indent.
2. **The README's title and badges are dimmed in the same editor**, not split into a separate box, so the file reads as one document.
