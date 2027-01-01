# 0142. Edit the metro map in nf-metro's own editor and list what differs from the workflow

- Status: Accepted (agent)
- Date: 2027-01-01

## Context

nf-builder drew the metro map from the entry workflow and redrew it after every change (ADR 0097). Anything done to the map by hand stopped that. The maintainer finds this the weakest part of nf-builder, and nf-metro's website now has a playground that edits a map directly: drag stations and sections, draw lines, change names, colours and layout. The maintainer wants that editor in nf-builder, and decided that the map must not follow the workflow by itself: nf-builder should build a map from the workflow, then show what is new or gone and let the user settle it.

nf-metro has a rule for what a map covers. `%%metro process: <station> | <regex>` ties a station to processes by their qualified name, and `nf-metro check-mapping` reports the processes no station shows and the patterns that match nothing.

## Decision

1. **The Metro map page shows nf-metro's playground in an iframe**, built as an embeddable page (`website/scripts/build-embed.mjs` in nf-metro) and vendored in `vendor/nf-metro-playground/`. nf-builder serves it from its own origin at `metro/playground/`, with the QA-30 policy unchanged: the editor's libraries are in the folder, and nothing is fetched from another host. It uses the Pyodide runtime of ADR 0097.
2. **The `.mmd` in the project is the only copy of the map.** Each change in the editor is a normal edit of that file and one undo step. Undo and redo in the editor are nf-builder's. A change counts once the editor has drawn it, so undo and leaving the page wait for one on its way, for 5 seconds at most. Edits made elsewhere, such as in Code, are loaded into the editor.
3. **Nothing changes the map but the user.** The automatic redraw, the "edited by hand" and "out of date" states, and the hash in the marker go. The marker stays as a comment that says where the map came from.
4. **Build from workflow** writes a map with a `process:` link for every station. Building again replaces the map, after a diff and a confirmation. It keeps the title, style, legend and ignored processes. A line keeps its name and colour when its last station is the same, as in ADR 0135.
5. **Differences are listed beside the map**, by `check-mapping`'s rules: processes no station shows, and links that match nothing. For a new process the user adds a station, links it to one, or ignores it. For a link that matches nothing the user deletes the station, links it to another process, or removes the link. nf-builder asks the editor to make the edit, so it is an ordinary change.
6. **Ignored processes are kept in the map** as `%%metro process_ignore: <regex>`, a directive added to nf-metro for this. Earlier versions warn about it and draw the map.
7. **Maps nf-builder didn't make can be edited too.** A map without links gets one action that links stations to processes with the same name. Its SVG is still not written (ADR 0136).
8. **Large pipelines get an overview.** The generator looks through workflows that only wrap others, such as nf-core's `NFCORE_RNASEQ:RNASEQ`. With more than 40 stations it draws each subworkflow as one station. It leaves out an edge that a longer way round already implies, and a section that would loop back to another.

This supersedes ADR 0135 and ADR 0097's points on following the workflow and hand edits. It amends ADRs 0110 and 0136.

## Consequences

- Differences cover processes, not connections: a changed connection between two processes isn't reported. Nor is a process that matches two stations, which `check-mapping` also reports.
- A map from before this change has no links, so all its processes show as new until they are linked by name or it is built again.
- The editor isn't given the project's logo files. A map that names a logo shows a placeholder, and its SVG isn't saved.
- The editor runs on nf-builder's origin without a `sandbox`, so its vendored code is trusted like our own.
- The vendored wheel is an unreleased nf-metro (the README in the folder names the commit). Move to a release once one has the embeddable page.
- nf-core/rnaseq, fetchngs and sarek gave 5, 3 and 12 stations, most of them wrappers. They now give 31, 9 and 21, and nf-metro draws all three. Fully expanded, rnaseq and sarek have over 100 stations, which nf-metro couldn't lay out.

## Alternatives

- Link to the live playground: needs the network, other origins in the policy, and its version would change under us.
- Rewrite the editor in React: about 8,000 lines to write and keep in step with nf-metro.
- Keep following the workflow until the first hand edit: what there was; the first edit made everything after it manual.
- Merge workflow changes into an edited map automatically: it would have to guess what the user meant.
