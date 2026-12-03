# 0082. Check the Code tab's draft in a what-if copy of the project in the worker

- Status: Accepted (agent)
- Date: 2026-12-03

## Context

ADR 0069 deferred lints of the unapplied draft: the Code tab shows parse problems only, and Apply applies the text as written. F-321 (UX-43, UX-44) asks for the problems the draft would cause before Apply: unknown names in the draft, and the call sites it would break. The pack's lints need a whole project (the include codes and the type checks read other files), so the draft has to be put into a copy of the project. A new `ProjectModel` per check would re-parse every file, which is too slow for a large project (QA-04). ADR 0083 supplies the `undefined-name` code. ADR 0043 lists the engine's API and ADR 0073 keeps lints out of hover.

## Decision

- **A new engine method** `draftDiagnostics({ at, text })` amends ADR 0043's list. It is read-only: it runs in the service's serial queue, changes no revision, file, history entry or memo, and is refused as `parseDeclaration` is (`does-not-parse` with the problems on the text's own lines, `no-project`).
- **`ProjectModel.fork()`** copies the maps and the file tree and shares the parsed files and file models, which are never mutated after they are built. Editing the fork re-parses one file and re-models its dependants, as an edit does, so the cost is that of one edit.
- **The what-if** (`packages/engine/src/diagnostics/draft.ts`) applies the draft to the fork as Apply would: `RenameDeclaration` when the text's name differs, then `ReplaceDeclaration`, each committed to the fork. A refusal (for example a pipe-fed call after an input change) comes back as `refused` with Apply's message. The later Configure rename and the module `moveFile` are not applied: they don't change what the lints find. A fresh projector and diagnoser run over the fork.
- **The result** has `draft`, the fork's diagnostics inside the draft's new span (suggestions included, ranges relative to the draft text), and `calls`, the errors and warnings that are new in the top-level items holding a call of the declaration, in any file. New means not in the live project's diagnostics for the same item, compared by code and message, with the new name read as the old one after a rename, so a call that was already broken is not blamed on the draft. Text equal to the project's gives an empty result.
- **The page** asks only after a parse check that is valid and touched, once per check, off the typing path; a result for older text or another popup is dropped, text equal to the original clears the lints without a worker call, and Apply never waits for or depends on them (ADR 0069). Markers use their own owner (`nf-builder-popup-lints`) beside the parse markers; errors and warnings are errors and warnings, suggestions are information. The status line reads "Apply would break the call in main.nf, line 6: ..." (with " (and N more)") when `calls` has entries, else "Line 3: ..." for the draft's first error or warning, and a parse message wins over both. Suggestions don't reach the line.
- The lints chunk stays worker-only; an end-to-end check reads the build manifest.

## Consequences

- Unknown names and broken call sites show before Apply with no page-side lint code and no pack on the page.
- One extra worker call after each valid check. It shares the serial queue with hover and parse checks; the fork makes it as costly as one edit plus a diagnosis of the draft's file and the files that call it. If `pnpm bench` shows the edit p95 (QA-04) moving, add a row there.
- The draft's own file is diagnosed in full, but only the diagnostics inside the draft and in call-holding items are reported, so unrelated problems elsewhere are not shown.
- Configure-only edits (an untouched Code tab) get no draft lints; the form is rendered into the text and checked only once the code is touched.

## Alternatives

- Re-open the project per check: re-parses every file; too slow on large projects.
- Run the lints on the page: loads the pack on the main thread (ADR 0043).
- Block Apply on lint errors: contradicts ADR 0069.
- Report every diagnostic of the call sites: blames the draft for problems the project already had.
