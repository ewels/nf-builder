# 0073. Resolve hover help in the engine worker and register one hover provider for every Nextflow editor

- Status: Accepted (agent)
- Date: 2026-11-28

## Context

UX-43 gives the popup's Code tab hover help; ADR 0069 built the tab without it and left it to F-317. The documentation lives in the language pack's `catalogue/script.json` (directives, operators, factories, functions, constants, namespaces, types, process sections, feature flags), and the page can't load the pack (ADR 0043), so the lookup has to run in the engine worker. Monaco is lazy (ADR 0048) and its hover widgets must render in the editor's own DOM to work inside the modal dialog (QA-11, ADR 0069).

The words are ambiguous without the syntax tree: `file` is a legacy output qualifier and a function, `collect` is a Channel operator and a List member, and `flatMap` and `map` exist on both Channel and Value.

## Decision

- **The worker resolves.** `EngineApi.hover(request)` takes `{ path, text, offset, scope }` and returns `{ start, end, entries } | null`. `scope: "declaration"` parses the popup's text under every feature flag of the file at `path` (as ADR 0069 does for the Code tab); `scope: "file"` parses the text as that file. With no open project the answer is null. This amends ADR 0043's list of API methods. Only plain data crosses to the page; the page turns it into Markdown.
- **The syntax tree decides.** The innermost node at the offset maps to one catalogue entry, first match wins: a directive of a process or agent; a qualifier in a legacy input, output or stage section (typed outputs: only the qualifiers the pack lists for them, else the function); a channel factory; a namespace member; an operator or a member of the receiver's type; a function or constant; a type reference (`shim.` names shortened, so `Path` and `Bag<Path>` work); a feature flag. The receiver's type is inferred only from what the text shows (factories, operator results, local assignments, typed names, literals). When it is unknown, every entry that could be meant is listed, at most three, each titled by its owner (`Channel.collect`, `Iterable.collect`).
- **Text that doesn't parse** falls back to the word under the cursor (and the word before a `.`) and answers only when the catalogue has exactly one entry for it.
- **Plain syntax keywords show no hover** (`process`, `workflow`, `input:`, `emit:`, `def`, `if`): the catalogue has no entries for them, and a hand-written table would have to be kept in step with docs.seqera.io. Keywords answer only where the catalogue covers them: process section qualifiers, namespaces such as `workflow`, and feature flags. Local variables, strings and comments show nothing.
- **One provider, every Nextflow model.** `registerNextflowHover` registers a single Monaco hover provider for the `nextflow` language from `registerNextflowLanguage`. A model's URI scheme says what it is: `nf-builder-popup:` (declaration), `nf-builder-popup-file:` and `nf-builder:` (whole files). The Code view (F-208) therefore gets hover help at no extra cost. Config files use another language id and are not covered here (the config editor documents its options, F-601).
- **Safe Markdown.** The description is the catalogue's Markdown, shown untrusted (no command links, no HTML); a signature is a fenced `nextflow` block per overload. The provider drops a reply when the request was cancelled or the model changed meanwhile.
- **Keyboard access.** Monaco's Show Hover chord (Ctrl+K then Ctrl+I; ⌘K ⌘I on Apple platforms) works as is, and the Code tab says so in one line. Escape hides an open hover without also closing the dialog: the editor host cancels the Escape keydown the browser would turn into a dialog close while a hover is shown.
- **Lints of the unapplied draft** stay out of this feature (ADR 0069 deferred them): they need a what-if model in the worker. They become F-321.

## Consequences

Hover costs one worker round trip per pause, answered from the parsed text; no new dependency, package boundary, stored or exported format. The catalogue's descriptions appear as written, links included (links are not fetched, IO-41). The receiver inference is shallow by design: a process call's result is unknown, so `fastqc.flatMap` lists both the Channel and the Value entry. Checked by `packages/engine/test/hover/`, `test/service/hover.test.ts`, `apps/web/test/code-hover.test.ts` and `e2e/popup-hover.spec.ts`.

## Alternatives

- Load the catalogue on the page: breaks ADR 0043 and the QA-01 budget.
- Resolve by the word alone: wrong for `file`, `collect` and `map`.
- A keyword table in the pack: new content to keep in step with the docs, for little value.
- A single-key shortcut for Show Hover: risks clashing with browser and screen-reader keys.
