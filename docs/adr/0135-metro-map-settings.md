# 0135. Keep metro map settings in the map file and carry them over by last station

- Status: Superseded by 0142
- Date: 2026-12-23

## Context

nf-builder redraws `assets/metro_map.mmd` whenever the workflow changes (ADR 0097), so any title, style or line name typed into it either stopped the updates or was lost. The maintainer asked for settings on the page that survive (issue 132). Lines have no identity of their own: their ids are positions, `main` is the longest path, and both change with the workflow.

## Decision

1. **The settings are title, style, legend, and each line's name and colour.** `UpdateMetroMap` changes them as one undo step. The title is `manifest.name`, as before, so it can't be empty.
2. **They live in the `.mmd`, as nf-metro directives.** The generator reads them from the project's own map each time, so automatic updates, Regenerate, the preview and the out-of-date check agree. Defaults write nothing: a map without settings is byte for byte what it was.
3. **A line's settings follow its last station.** Old and new stations are matched by section, name and order. If a line's last station no longer ends a line, its path is walked back to the first station that a free new line touches. The id `main` stays on the longest path, so a name given to a branch goes with it when that branch becomes the longest. Following the id instead would give that name to another branch.
4. **A line that wasn't named keeps an automatic name**, which follows its last station. A new line gets the first unused colour. A line whose stations are all gone loses its settings; undo brings them back. When its last station is still there but nothing leads to it, as while a step is being rewired, the settings wait in a comment, `%% line settings: <station id> | <name> | <colour>`, which nf-metro ignores, and the line gets them back when the station ends a line again. Two cases lose them, and only undo brings them back: the station is wired into another line's branch, so that it no longer ends a line, and the station is renamed while its settings wait.
5. **The marker of a map with settings also has `workflow:<hash>`**, the hash of the map drawn without them. "Out of date" compares that hash, so a setting never looks like a workflow change. An older build takes such a map for a hand-edited one and leaves it alone.
6. **Settings are off for a map edited by hand**, as saving one would claim the edit as nf-builder's. Regenerate keeps what it can read of the edit's style, legend, names and hex colours; the title comes from `manifest.name`, so one typed into the map is lost. A forced light or dark mode, a legend offset and a dashed line are dropped, and its diff shows that.
7. **Colours come from the eight that ADR 0097 chose**, each with a name. They have 3:1 contrast on both styles' backgrounds, light and dark. A colour is never shown without its name.

This amends ADR 0097 (what the generator writes, and the marker) and ADR 0110 (the page).

## Consequences

- nf-metro moves a corner legend below a small map when it would cover it, so corners can look the same there.
- Golden maps with settings are checked by the oracle (`metro-f723-*`).

## Alternatives

- A settings file beside the map: a second file to keep in step, unknown to nf-metro.
- Stable line ids in the file: ids would have to be made up for every line, and every existing map would change.
- Settings by id: they would jump to another branch when the workflow changes.
