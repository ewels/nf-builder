// The map the Metro map page shows, from the file the builder keeps drawn or from the drawing held in memory (F-724).
import { METRO_MMD_PATH } from "@nf-builder/engine";
import { type MetroFileState, metroFileState } from "./metro-state";
import { type MetroStatus, useMetro } from "./metro-store";

export interface ShownMap {
  /** What the file is; null until it is read. Any map but the main one is imported: nf-builder never writes it. */
  readonly state: MetroFileState | null;
  /** The SVG at the metro path isn't the builder's own. */
  readonly foreign: boolean;
  /** Drawn for the page only, and saved nowhere. */
  readonly inMemory: boolean;
  readonly svg: string | null;
  readonly status: MetroStatus;
  readonly message: string | null;
  readonly logoLeftOut: boolean;
}

export function useShownMap(path: string): ShownMap {
  const files = useMetro((s) => s.files);
  const held = useMetro((s) => s.drawing);
  const stations = useMetro((s) => s.stations);
  const status = useMetro((s) => s.status);
  const message = useMetro((s) => s.message);
  const foreignSvg = useMetro((s) => s.foreignSvg);
  const main = path === METRO_MMD_PATH;
  const drawing = held?.path === path ? held : null;
  const mmd = files?.mmd ?? null;
  const state = !main ? "imported" : mmd === null ? null : metroFileState(mmd);
  const foreign = state !== "imported" && foreignSvg;
  const inMemory = state === "imported" || (foreign && stations > 0);
  if (inMemory)
    return {
      state,
      foreign,
      inMemory,
      svg: drawing?.svg ?? null,
      // until the file is read the drawing is on its way
      status: drawing?.status ?? "rendering",
      message: drawing?.message ?? null,
      logoLeftOut: drawing?.logoLeftOut === true,
    };
  return {
    state,
    foreign,
    inMemory,
    svg: files?.svg ?? null,
    status,
    message,
    logoLeftOut: false,
  };
}
