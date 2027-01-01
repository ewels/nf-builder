// What `assets/metro_map.mmd` is, for the Metro map page and the Regenerate dialog (F-716, F-720, FI-55, ADR 0142).
import { isBuiltMap } from "@nf-builder/engine";

export type MetroFileState = "drawn" | "imported";

/** Where the map comes from, by state. */
export const METRO_COPY: Record<Exclude<MetroFileState, "imported">, string> = {
  drawn:
    "Drawn from the entry workflow by nf-metro. Each line runs to a final step.",
};

/** Whether the builder made the map, by its marker line. */
export function metroFileState(mmd: string | null): MetroFileState {
  return mmd !== null && isBuiltMap(mmd) ? "drawn" : "imported";
}

/** The page bar's badge: only a map the builder didn't make has one. */
export function metroBadge(state: MetroFileState):
  | {
      readonly tone: "neutral";
      readonly text: string;
    }
  | undefined {
  return state === "imported"
    ? { tone: "neutral", text: "Imported" }
    : undefined;
}
