// The generated map for a project's current state (F-607, FI-50).
import type { Projection } from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";
import { installedPacks } from "../packs";
import { createProjector, type Projector } from "../projection/project";
import { formatMetroMap } from "./format";
import { metroGraph } from "./graph";
import { manifestName } from "./title";

/** What the map needs of a project: its model and the pack's script catalogue. */
export type MetroSource = Pick<EditState, "model" | "catalogue"> &
  Partial<Pick<EditState, "palette">>;

/** The map text for the entry workflow and its station count, or null when the project has none. A given projector must be the service's (it knows the pack's legacy operators). */
export function metroMap(
  state: MetroSource,
  projector: Projector = defaultProjector(state),
  /** Draws this title instead of `manifest.name` (Add metro map with a title typed in, F-712). */
  title?: string,
): { readonly text: string; readonly stations: number } | null {
  const entry = entryProjection(projector);
  if (entry === null) return null;
  const graph = metroGraph(
    entry,
    (r) => projector.project(r.path, r.workflow),
    title ?? manifestName(state),
  );
  return { text: formatMetroMap(graph), stations: graph.stations.length };
}

/** The map text for the entry workflow, or null when the project has none. */
export function metroMapText(
  state: MetroSource,
  projector?: Projector,
  title?: string,
): string | null {
  return metroMap(state, projector, title)?.text ?? null;
}

/** A projector as the service builds it: with the legacy operators of the pack the state came from. */
function defaultProjector(state: MetroSource): Projector {
  const pack = installedPacks.find((p) => p.palette === state.palette);
  return createProjector(state.model, state.catalogue, {
    legacyOperators: pack?.legacyOperators,
  });
}

function entryProjection(projector: Projector): Projection | null {
  const ref = projector.workflows().find((w) => w.name === null && w.modelled);
  return ref ? projector.project(ref.path, null) : null;
}
