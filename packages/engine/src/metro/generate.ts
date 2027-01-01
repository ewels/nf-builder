// The generated map for a project's current state (F-607, FI-50).
import type { Projection } from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";
import { installedPacks } from "../packs";
import { createProjector, type Projector } from "../projection/project";
import { ignoredBy } from "./differences";
import { formatMetroMap } from "./format";
import { metroGraph } from "./graph";
import { METRO_MMD_PATH } from "./paths";
import { type MetroFile, readMetroFile, readMetroText } from "./read";
import { manifestName } from "./title";

/** What the map needs of a project: its model and the pack's script catalogue. */
export type MetroSource = Pick<EditState, "model" | "catalogue"> &
  Partial<Pick<EditState, "palette">>;

export interface MetroMapOptions {
  /** Draws this title instead of `manifest.name` (Add metro map with a title typed in, F-712). */
  readonly title?: string;
}

/** The map text for the entry workflow and its station count, or null when the project has none. A given projector must be the service's (it knows the pack's legacy operators). */
export function metroMap(
  state: MetroSource,
  projector: Projector = defaultProjector(state),
  options: MetroMapOptions = {},
): { readonly text: string; readonly stations: number } | null {
  const entry = entryProjection(projector);
  if (entry === null) return null;
  const ignored = ownIgnored(state);
  const graph = metroGraph(
    entry,
    (r) => projector.project(r.path, r.workflow),
    options.title ?? manifestName(state),
    ignoredBy(ignored),
  );
  return {
    text: formatMetroMap(graph, ownSettings(state), ignored),
    stations: graph.stations.length,
  };
}

/** The map text for the entry workflow, or null when the project has none. */
export function metroMapText(
  state: MetroSource,
  projector?: Projector,
  options?: MetroMapOptions,
): string | null {
  return metroMap(state, projector, options)?.text ?? null;
}

/** The settings of the project's map, which building again keeps; a file without the marker gives none. */
function ownSettings(state: MetroSource): MetroFile | null {
  const text = state.model.file(METRO_MMD_PATH)?.source.text;
  return text === undefined ? null : readMetroFile(text);
}

/** The processes the project's map ignores, which building again keeps whoever made the map. */
function ownIgnored(state: MetroSource): string[] {
  const text = state.model.file(METRO_MMD_PATH)?.source.text ?? "";
  return readMetroText(text).directives.flatMap(([key, value]) =>
    key === "process_ignore" ? [value] : [],
  );
}

/** A projector as the service builds it: with the legacy operators of the pack the state came from. */
function defaultProjector(state: MetroSource): Projector {
  const pack = installedPacks.find((p) => p.palette === state.palette);
  return createProjector(state.model, state.catalogue, {
    legacyOperators: pack?.legacyOperators,
  });
}

export function entryProjection(projector: Projector): Projection | null {
  const ref = projector.workflows().find((w) => w.name === null && w.modelled);
  return ref ? projector.project(ref.path, null) : null;
}
