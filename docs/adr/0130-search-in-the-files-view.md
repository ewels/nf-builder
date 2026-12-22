# 0130. Search the Files view by text or glob, in a flat list

- Status: Accepted (agent)
- Date: 2026-12-22

## Context

On 2026-12-22 the maintainer asked for an input at the top of the Files sidebar that searches the project's files, shows a flat list of results and accepts the usual glob syntax. The tree (UX-16) could only be browsed, or searched by type-ahead among the visible rows.

The pattern is matched against every path on each keystroke, on the main thread. `picomatch` 4.0.7 was tried: it compiles to a backtracking regular expression, and a pattern with 25 `*` against a 200-character name didn't finish in a minute, which would freeze the page. The import's ignore list (IO-12) already has a matcher that doesn't backtrack.

## Decision

1. **A search box above everything else in the Files view.** While it holds text, the tree is replaced by a flat list of files, each with its folder beside the name. Clearing it (Escape, in the box or the results) brings the tree back as it was.
2. **Text or glob.** A term with `*`, `?`, `[` or `{` is a glob, any other a part of the path. Case is ignored. `*`, `?`, `**`, `[a-z]`, `[!a]`, `{a,b}` and `\` escapes are supported. A glob without `/` matches file names in any folder; one with `/` matches from any folder down. A leading `/` starts at the project root, for text and globs alike. Terms separated by spaces must all match, and `!` before a term excludes.
3. **Results are tree rows.** They keep the tree's keys, context menu and badges. In the box, Down moves to the results and Enter opens the first. A file whose whole name was typed comes first, the shallowest of them leading, then files matched by name, then files matched only by path.
4. **The search is kept** while results are opened, renamed, moved or deleted. Creating or adding files clears it so that they can be seen, and so does opening another project. Nothing is stored.
5. **One matcher.** The ignore list's matcher moves to `packages/lang-core/src/glob.ts`, which both `packages/sources` and `packages/engine` may import. Classes, braces and escapes are an option the ignore list doesn't turn on, so its syntax is unchanged.

## Consequences

- No new dependency, and matching time is bounded by pattern length times path length.
- `/` still searches components (UX-70); the file search has no shortcut of its own.
- A name with a space is found by its parts, not as one phrase, and braces can't hold spaces.
- Baselines that show the Files view change and come from CI (ADR 0021).
- Spec: UX-16 amended.

## Alternatives

- `picomatch` or `minimatch`: more syntax (extglobs), but backtracking, as above.
- Filter the tree in place: keeps the hierarchy, but the maintainer asked for a flat list.
- Search file contents too: not asked for; the worker holds the text, so it can be added later.
